import type { CipherEnvelope } from "./crypto";

const DATABASE_NAME = "letters-to-faraway-vault";
const DATABASE_VERSION = 1;
const META_STORE = "meta";
const KEYS_STORE = "keys";
const RECORDS_STORE = "records";

export type KeyMode = "device" | "passphrase";
export type StoredRecordKind = "recipient" | "draft" | "letter";

export interface VaultConfigRecord {
  id: "config";
  schemaVersion: 1;
  keyMode: KeyMode;
  wrappedDek: string;
  /** Added in v0.1; legacy configs fall back to wrappedDek until next mutation. */
  generation?: string;
  passphraseSalt?: string;
  kdfIterations?: number;
}

export interface StoredDeviceKeyRecord {
  id: "device-kek";
  key: CryptoKey;
}

export interface EncryptedVaultRecord {
  storageKey: string;
  kind: StoredRecordKind;
  revision: number;
  envelope: CipherEnvelope;
}

export interface VaultKeyMaterialSnapshot {
  config: VaultConfigRecord | null;
  deviceKey: CryptoKey | null;
}

export interface EncryptedRecordSnapshot {
  storageKey: string;
  revision: number;
}

export class VaultDatabaseError extends Error {
  readonly code:
    | "DATABASE_UNAVAILABLE"
    | "DATABASE_FAILED"
    | "REVISION_CONFLICT"
    | "RECORD_EXISTS"
    | "RECORD_NOT_FOUND"
    | "RESET_BLOCKED";

  constructor(
    code: VaultDatabaseError["code"],
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "VaultDatabaseError";
    this.code = code;
  }
}

function databaseFactory(): IDBFactory {
  if (!globalThis.indexedDB) {
    throw new VaultDatabaseError(
      "DATABASE_UNAVAILABLE",
      "当前浏览器无法在本地安全保存信件。",
    );
  }
  return globalThis.indexedDB;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = databaseFactory().open(DATABASE_NAME, DATABASE_VERSION);
    } catch (cause) {
      reject(
        new VaultDatabaseError(
          "DATABASE_FAILED",
          "无法打开此设备上的远方信箱。",
          { cause },
        ),
      );
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(KEYS_STORE)) {
        db.createObjectStore(KEYS_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(RECORDS_STORE)) {
        const store = db.createObjectStore(RECORDS_STORE, {
          keyPath: "storageKey",
        });
        store.createIndex("by-kind", "kind", { unique: false });
      }
    };
    request.onerror = () => {
      reject(
        new VaultDatabaseError(
          "DATABASE_FAILED",
          "无法打开此设备上的远方信箱。",
          { cause: request.error },
        ),
      );
    };
    // Like deleteDatabase(), an open/upgrade request is not cancelled by a
    // blocked event. Keep the promise pending and report only its final result;
    // rejecting here could later leak a successfully opened connection.
    request.onblocked = () => undefined;
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new VaultDatabaseError(
          "DATABASE_FAILED",
          "读取此设备上的远方信箱时遇到问题。",
          { cause: request.error },
        ),
      );
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(
        new VaultDatabaseError(
          "DATABASE_FAILED",
          "保存到此设备时遇到问题，请不要关闭页面并重试。",
          { cause: transaction.error },
        ),
      );
    transaction.onabort = () =>
      reject(
        new VaultDatabaseError(
          "DATABASE_FAILED",
          "保存到此设备的操作没有完成。",
          { cause: transaction.error },
        ),
      );
  });
}

/** Reads wrapping configuration and the device key from one IndexedDB snapshot. */
export async function readKeyMaterialSnapshot(): Promise<VaultKeyMaterialSnapshot> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction([META_STORE, KEYS_STORE], "readonly");
    const configRequest = transaction.objectStore(META_STORE).get(
      "config",
    ) as IDBRequest<VaultConfigRecord | undefined>;
    const deviceKeyRequest = transaction.objectStore(KEYS_STORE).get(
      "device-kek",
    ) as IDBRequest<StoredDeviceKeyRecord | undefined>;
    const [config, deviceKeyRecord] = await Promise.all([
      requestResult(configRequest),
      requestResult(deviceKeyRequest),
    ]);
    return {
      config: config ?? null,
      deviceKey: deviceKeyRecord?.key ?? null,
    };
  } finally {
    db.close();
  }
}

export async function readVaultConfig(): Promise<VaultConfigRecord | null> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(META_STORE, "readonly");
    const record = await requestResult(
      transaction.objectStore(META_STORE).get("config") as IDBRequest<
        VaultConfigRecord | undefined
      >,
    );
    return record ?? null;
  } finally {
    db.close();
  }
}

export async function readDeviceKey(): Promise<CryptoKey | null> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(KEYS_STORE, "readonly");
    const record = await requestResult(
      transaction.objectStore(KEYS_STORE).get("device-kek") as IDBRequest<
        StoredDeviceKeyRecord | undefined
      >,
    );
    return record?.key ?? null;
  } finally {
    db.close();
  }
}

/** Atomically initializes key material. Returns false when another tab won the race. */
export async function initializeKeyMaterial(
  config: VaultConfigRecord,
  deviceKey: CryptoKey,
): Promise<boolean> {
  const db = await openDatabase();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const transaction = db.transaction(
        [META_STORE, KEYS_STORE],
        "readwrite",
      );
      const metaStore = transaction.objectStore(META_STORE);
      const keyStore = transaction.objectStore(KEYS_STORE);
      let initialized = false;
      let failure: VaultDatabaseError | null = null;

      const existingRequest = metaStore.get("config") as IDBRequest<
        VaultConfigRecord | undefined
      >;
      existingRequest.onsuccess = () => {
        if (existingRequest.result) return;
        initialized = true;
        metaStore.add(config);
        keyStore.put({ id: "device-kek", key: deviceKey });
      };
      existingRequest.onerror = () => {
        failure = new VaultDatabaseError(
          "DATABASE_FAILED",
          "无法创建此设备上的远方信箱。",
          { cause: existingRequest.error },
        );
        transaction.abort();
      };
      transaction.oncomplete = () => resolve(initialized);
      transaction.onabort = transaction.onerror = () =>
        reject(
          failure ??
            new VaultDatabaseError(
              "DATABASE_FAILED",
              "无法创建此设备上的远方信箱。",
              { cause: transaction.error },
            ),
        );
    });
  } finally {
    db.close();
  }
}

/** Changes wrapping material in one transaction; letter records are untouched. */
export async function replaceKeyMaterial(
  config: VaultConfigRecord,
  deviceKey: CryptoKey | null,
  expectedGeneration: string,
): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(
        [META_STORE, KEYS_STORE],
        "readwrite",
      );
      const metaStore = transaction.objectStore(META_STORE);
      const keyStore = transaction.objectStore(KEYS_STORE);
      let failure: VaultDatabaseError | null = null;
      const currentRequest = metaStore.get("config") as IDBRequest<
        VaultConfigRecord | undefined
      >;
      currentRequest.onsuccess = () => {
        const actualGeneration = currentRequest.result?.generation ?? currentRequest.result?.wrappedDek;
        if (actualGeneration !== expectedGeneration) {
          failure = new VaultDatabaseError(
            "REVISION_CONFLICT",
            "信箱的密码设置已在另一个页面中改变，请重新打开后再试。",
          );
          transaction.abort();
          return;
        }
        metaStore.put(config);
        if (deviceKey) {
          keyStore.put({ id: "device-kek", key: deviceKey });
        } else {
          keyStore.delete("device-kek");
        }
      };
      currentRequest.onerror = () => {
        failure = new VaultDatabaseError(
          "DATABASE_FAILED",
          "无法确认信箱最新的密码设置。",
          { cause: currentRequest.error },
        );
        transaction.abort();
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () =>
        reject(
          failure ??
            new VaultDatabaseError(
              "DATABASE_FAILED",
              "没有完成密码设置，请重试。",
              { cause: transaction.error },
            ),
        );
    });
  } finally {
    db.close();
  }
}

export async function readEncryptedRecord(
  storageKey: string,
): Promise<EncryptedVaultRecord | null> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(RECORDS_STORE, "readonly");
    const record = await requestResult(
      transaction.objectStore(RECORDS_STORE).get(storageKey) as IDBRequest<
        EncryptedVaultRecord | undefined
      >,
    );
    return record ?? null;
  } finally {
    db.close();
  }
}

export async function readAllEncryptedRecords(
  kind?: StoredRecordKind,
): Promise<EncryptedVaultRecord[]> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(RECORDS_STORE, "readonly");
    const store = transaction.objectStore(RECORDS_STORE);
    const request = kind
      ? store.index("by-kind").getAll(kind)
      : store.getAll();
    return await requestResult(
      request as IDBRequest<EncryptedVaultRecord[]>,
    );
  } finally {
    db.close();
  }
}

/**
 * expectedRevision null means the record must not exist; a number is strict CAS;
 * undefined is an unconditional put and should be reserved for migrations.
 */
export async function compareAndSwapEncryptedRecord(
  record: EncryptedVaultRecord,
  expectedRevision: number | null | undefined,
  expectedGeneration: string,
): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([META_STORE, RECORDS_STORE], "readwrite");
      const metaStore = transaction.objectStore(META_STORE);
      const store = transaction.objectStore(RECORDS_STORE);
      let failure: VaultDatabaseError | null = null;
      const configRequest = metaStore.get("config") as IDBRequest<
        VaultConfigRecord | undefined
      >;

      configRequest.onsuccess = () => {
        const actualGeneration = configRequest.result?.generation ?? configRequest.result?.wrappedDek;
        if (actualGeneration !== expectedGeneration) {
          failure = new VaultDatabaseError(
            "REVISION_CONFLICT",
            "信箱已在另一个页面中重置或更改密码，请重新打开后再写。",
          );
          transaction.abort();
          return;
        }
        const getRequest = store.get(record.storageKey) as IDBRequest<
          EncryptedVaultRecord | undefined
        >;
        getRequest.onsuccess = () => {
          const existing = getRequest.result;
          const conflicts =
            expectedRevision === null
              ? Boolean(existing)
              : typeof expectedRevision === "number"
                ? !existing || existing.revision !== expectedRevision
                : false;
          if (conflicts) {
            failure = new VaultDatabaseError(
              "REVISION_CONFLICT",
              "这份内容已在另一个页面中改变，请重新打开后再写。",
            );
            transaction.abort();
            return;
          }
          store.put(record);
        };
        getRequest.onerror = () => {
          failure = new VaultDatabaseError(
            "DATABASE_FAILED",
            "保存前无法确认最新版本。",
            { cause: getRequest.error },
          );
          transaction.abort();
        };
      };
      configRequest.onerror = () => {
        failure = new VaultDatabaseError(
          "DATABASE_FAILED",
          "保存前无法确认信箱状态。",
          { cause: configRequest.error },
        );
        transaction.abort();
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () =>
        reject(
          failure ??
            new VaultDatabaseError(
              "DATABASE_FAILED",
              "内容没有保存成功，请重试。",
              { cause: transaction.error },
            ),
        );
    });
  } finally {
    db.close();
  }
}

/** Saves the sole draft only while its recipient still exists in the same snapshot. */
export async function compareAndSwapDraftForRecipient(
  record: EncryptedVaultRecord,
  expectedRevision: number | null | undefined,
  expectedGeneration: string,
  recipientStorageKey: string,
): Promise<void> {
  if (record.kind !== "draft" || record.storageKey !== "draft") {
    throw new VaultDatabaseError(
      "DATABASE_FAILED",
      "草稿的存储标识无效，没有执行保存。",
    );
  }

  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([META_STORE, RECORDS_STORE], "readwrite");
      const metaStore = transaction.objectStore(META_STORE);
      const store = transaction.objectStore(RECORDS_STORE);
      let failure: VaultDatabaseError | null = null;
      const configRequest = metaStore.get("config") as IDBRequest<
        VaultConfigRecord | undefined
      >;

      configRequest.onsuccess = () => {
        const actualGeneration = configRequest.result?.generation ?? configRequest.result?.wrappedDek;
        if (actualGeneration !== expectedGeneration) {
          failure = new VaultDatabaseError(
            "REVISION_CONFLICT",
            "信箱已在另一个页面中重置或更改密码，请重新打开后再写。",
          );
          transaction.abort();
          return;
        }

        const recipientRequest = store.get(recipientStorageKey) as IDBRequest<
          EncryptedVaultRecord | undefined
        >;
        recipientRequest.onsuccess = () => {
          const recipient = recipientRequest.result;
          if (!recipient || recipient.kind !== "recipient") {
            failure = new VaultDatabaseError(
              "REVISION_CONFLICT",
              "草稿的收信人已在另一个页面中改变，请重新打开后再写。",
            );
            transaction.abort();
            return;
          }

          const getRequest = store.get(record.storageKey) as IDBRequest<
            EncryptedVaultRecord | undefined
          >;
          getRequest.onsuccess = () => {
            const existing = getRequest.result;
            const conflicts =
              expectedRevision === null
                ? Boolean(existing)
                : typeof expectedRevision === "number"
                  ? !existing || existing.revision !== expectedRevision
                  : false;
            if (conflicts) {
              failure = new VaultDatabaseError(
                "REVISION_CONFLICT",
                "这份草稿已在另一个页面中改变，请重新打开后再写。",
              );
              transaction.abort();
              return;
            }
            store.put(record);
          };
          getRequest.onerror = () => {
            failure = new VaultDatabaseError(
              "DATABASE_FAILED",
              "保存草稿前无法确认最新版本。",
              { cause: getRequest.error },
            );
            transaction.abort();
          };
        };
        recipientRequest.onerror = () => {
          failure = new VaultDatabaseError(
            "DATABASE_FAILED",
            "保存草稿前无法确认收信人。",
            { cause: recipientRequest.error },
          );
          transaction.abort();
        };
      };
      configRequest.onerror = () => {
        failure = new VaultDatabaseError(
          "DATABASE_FAILED",
          "保存草稿前无法确认信箱状态。",
          { cause: configRequest.error },
        );
        transaction.abort();
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () =>
        reject(
          failure ??
            new VaultDatabaseError(
              "DATABASE_FAILED",
              "草稿没有保存成功，请重试。",
              { cause: transaction.error },
            ),
        );
    });
  } finally {
    db.close();
  }
}

export async function deleteEncryptedRecord(
  storageKey: string,
  expectedGeneration: string,
  expectedRevision?: number,
): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([META_STORE, RECORDS_STORE], "readwrite");
      const metaStore = transaction.objectStore(META_STORE);
      const store = transaction.objectStore(RECORDS_STORE);
      let failure: VaultDatabaseError | null = null;
      const configRequest = metaStore.get("config") as IDBRequest<
        VaultConfigRecord | undefined
      >;
      configRequest.onsuccess = () => {
        const actualGeneration = configRequest.result?.generation ?? configRequest.result?.wrappedDek;
        if (actualGeneration !== expectedGeneration) {
          failure = new VaultDatabaseError(
            "REVISION_CONFLICT",
            "信箱已在另一个页面中重置或更改密码，请重新打开后再试。",
          );
          transaction.abort();
          return;
        }
        const getRequest = store.get(storageKey) as IDBRequest<
          EncryptedVaultRecord | undefined
        >;
        getRequest.onsuccess = () => {
          const existing = getRequest.result;
          if (!existing) {
            failure = new VaultDatabaseError(
              "RECORD_NOT_FOUND",
              "要删除的内容已经不存在。",
            );
            transaction.abort();
            return;
          }
          if (
            typeof expectedRevision === "number" &&
            existing.revision !== expectedRevision
          ) {
            failure = new VaultDatabaseError(
              "REVISION_CONFLICT",
              "内容已经改变，没有执行删除。",
            );
            transaction.abort();
            return;
          }
          store.delete(storageKey);
        };
        getRequest.onerror = () => {
          failure = new VaultDatabaseError(
            "DATABASE_FAILED",
            "删除前无法读取这份内容。",
            { cause: getRequest.error },
          );
          transaction.abort();
        };
      };
      configRequest.onerror = () => {
        failure = new VaultDatabaseError(
          "DATABASE_FAILED",
          "删除前无法确认信箱状态。",
          { cause: configRequest.error },
        );
        transaction.abort();
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () =>
        reject(
          failure ??
            new VaultDatabaseError(
              "DATABASE_FAILED",
              "没有完成删除，请重试。",
              { cause: transaction.error },
            ),
        );
    });
  } finally {
    db.close();
  }
}

/**
 * Deletes a recipient only if the complete encrypted-record snapshot observed by
 * the caller is still current. The caller can decrypt that snapshot to check
 * references; this transaction makes the subsequent deletion race-safe.
 */
export async function deleteRecipientRecord(
  storageKey: string,
  expectedGeneration: string,
  expectedRevision: number,
  expectedSnapshot: EncryptedRecordSnapshot[],
): Promise<void> {
  const expectedRecords = new Map<string, number>();
  let snapshotHasDuplicates = false;
  for (const record of expectedSnapshot) {
    if (expectedRecords.has(record.storageKey)) snapshotHasDuplicates = true;
    expectedRecords.set(record.storageKey, record.revision);
  }

  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([META_STORE, RECORDS_STORE], "readwrite");
      const metaStore = transaction.objectStore(META_STORE);
      const store = transaction.objectStore(RECORDS_STORE);
      let failure: VaultDatabaseError | null = null;
      const configRequest = metaStore.get("config") as IDBRequest<
        VaultConfigRecord | undefined
      >;

      configRequest.onsuccess = () => {
        const actualGeneration = configRequest.result?.generation ?? configRequest.result?.wrappedDek;
        if (actualGeneration !== expectedGeneration) {
          failure = new VaultDatabaseError(
            "REVISION_CONFLICT",
            "信箱已在另一个页面中重置或更改密码，请重新打开后再试。",
          );
          transaction.abort();
          return;
        }

        const recordsRequest = store.getAll() as IDBRequest<EncryptedVaultRecord[]>;
        recordsRequest.onsuccess = () => {
          const currentRecords = recordsRequest.result;
          const snapshotMatches =
            !snapshotHasDuplicates &&
            currentRecords.length === expectedRecords.size &&
            currentRecords.every(
              (record) => expectedRecords.get(record.storageKey) === record.revision,
            );
          const target = currentRecords.find((record) => record.storageKey === storageKey);
          if (
            !snapshotMatches ||
            !target ||
            target.kind !== "recipient" ||
            target.revision !== expectedRevision
          ) {
            failure = new VaultDatabaseError(
              "REVISION_CONFLICT",
              "信箱内容已在另一个页面中改变，没有删除这个称呼。",
            );
            transaction.abort();
            return;
          }
          store.delete(storageKey);
        };
        recordsRequest.onerror = () => {
          failure = new VaultDatabaseError(
            "DATABASE_FAILED",
            "删除称呼前无法确认信箱内容。",
            { cause: recordsRequest.error },
          );
          transaction.abort();
        };
      };
      configRequest.onerror = () => {
        failure = new VaultDatabaseError(
          "DATABASE_FAILED",
          "删除称呼前无法确认信箱状态。",
          { cause: configRequest.error },
        );
        transaction.abort();
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () =>
        reject(
          failure ??
            new VaultDatabaseError(
              "DATABASE_FAILED",
              "没有完成称呼删除，请重试。",
              { cause: transaction.error },
            ),
        );
    });
  } finally {
    db.close();
  }
}

/** Atomically turns the sole draft into a new immutable sealed-letter record. */
export async function sealDraftRecord(
  expectedDraftRevision: number,
  sealedRecord: EncryptedVaultRecord,
  expectedGeneration: string,
  recipientStorageKey: string,
): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([META_STORE, RECORDS_STORE], "readwrite");
      const metaStore = transaction.objectStore(META_STORE);
      const store = transaction.objectStore(RECORDS_STORE);
      let failure: VaultDatabaseError | null = null;
      const configRequest = metaStore.get("config") as IDBRequest<
        VaultConfigRecord | undefined
      >;
      configRequest.onsuccess = () => {
        const actualGeneration = configRequest.result?.generation ?? configRequest.result?.wrappedDek;
        if (actualGeneration !== expectedGeneration) {
          failure = new VaultDatabaseError(
            "REVISION_CONFLICT",
            "信箱已在另一个页面中重置或更改密码，请重新打开后再试。",
          );
          transaction.abort();
          return;
        }
        const recipientRequest = store.get(recipientStorageKey) as IDBRequest<
          EncryptedVaultRecord | undefined
        >;
        recipientRequest.onsuccess = () => {
          const recipient = recipientRequest.result;
          if (!recipient || recipient.kind !== "recipient") {
            failure = new VaultDatabaseError(
              "REVISION_CONFLICT",
              "这封信的收信人已在另一个页面中改变，请重新打开后再封好。",
            );
            transaction.abort();
            return;
          }

          const draftRequest = store.get("draft") as IDBRequest<
            EncryptedVaultRecord | undefined
          >;
          draftRequest.onsuccess = () => {
            const draft = draftRequest.result;
            if (!draft || draft.kind !== "draft" || draft.revision !== expectedDraftRevision) {
              failure = new VaultDatabaseError(
                "REVISION_CONFLICT",
                "草稿已经改变，请确认最新内容后再封好。",
              );
              transaction.abort();
              return;
            }

            const existingLetterRequest = store.get(
              sealedRecord.storageKey,
            ) as IDBRequest<EncryptedVaultRecord | undefined>;
            existingLetterRequest.onsuccess = () => {
              if (existingLetterRequest.result) {
                failure = new VaultDatabaseError(
                  "RECORD_EXISTS",
                  "信箱中已经有同一封信，草稿没有改变。",
                );
                transaction.abort();
                return;
              }
              store.add(sealedRecord);
              store.delete("draft");
            };
            existingLetterRequest.onerror = () => {
              failure = new VaultDatabaseError(
                "DATABASE_FAILED",
                "封存前无法检查信箱内容。",
                { cause: existingLetterRequest.error },
              );
              transaction.abort();
            };
          };
          draftRequest.onerror = () => {
            failure = new VaultDatabaseError(
              "DATABASE_FAILED",
              "封存前无法读取草稿。",
              { cause: draftRequest.error },
            );
            transaction.abort();
          };
        };
        recipientRequest.onerror = () => {
          failure = new VaultDatabaseError(
            "DATABASE_FAILED",
            "封存前无法确认收信人。",
            { cause: recipientRequest.error },
          );
          transaction.abort();
        };
      };
      configRequest.onerror = () => {
        failure = new VaultDatabaseError(
          "DATABASE_FAILED",
          "封存前无法确认信箱状态。",
          { cause: configRequest.error },
        );
        transaction.abort();
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () =>
        reject(
          failure ??
            new VaultDatabaseError(
              "DATABASE_FAILED",
              "这封信没有封存成功，请重试。",
              { cause: transaction.error },
            ),
        );
    });
  } finally {
    db.close();
  }
}

/** Replaces only encrypted content. Key material is deliberately left intact. */
export async function replaceAllEncryptedRecords(
  records: EncryptedVaultRecord[],
  expectedGeneration: string,
  nextGeneration: string,
): Promise<void> {
  const keys = new Set<string>();
  for (const record of records) {
    if (keys.has(record.storageKey)) {
      throw new VaultDatabaseError(
        "RECORD_EXISTS",
        "备份中包含重复内容，没有替换当前信箱。",
      );
    }
    keys.add(record.storageKey);
  }

  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([META_STORE, RECORDS_STORE], "readwrite");
      const metaStore = transaction.objectStore(META_STORE);
      const store = transaction.objectStore(RECORDS_STORE);
      let failure: VaultDatabaseError | null = null;
      const configRequest = metaStore.get("config") as IDBRequest<
        VaultConfigRecord | undefined
      >;
      configRequest.onsuccess = () => {
        const current = configRequest.result;
        const actualGeneration = current?.generation ?? current?.wrappedDek;
        if (!current || actualGeneration !== expectedGeneration) {
          failure = new VaultDatabaseError(
            "REVISION_CONFLICT",
            "信箱已在另一个页面中改变，没有替换当前内容。",
          );
          transaction.abort();
          return;
        }
        metaStore.put({ ...current, generation: nextGeneration });
        store.clear();
        for (const record of records) store.add(record);
      };
      configRequest.onerror = () => {
        failure = new VaultDatabaseError(
          "DATABASE_FAILED",
          "恢复前无法确认信箱状态。",
          { cause: configRequest.error },
        );
        transaction.abort();
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () =>
        reject(
          failure ??
            new VaultDatabaseError(
              "DATABASE_FAILED",
              "没有完成信箱恢复，请重试。",
              { cause: transaction.error },
            ),
        );
    });
  } finally {
    db.close();
  }
}

/** Advances only the vault generation, rejecting sessions with a stale view. */
export async function rotateVaultGeneration(
  expectedGeneration: string,
  nextGeneration: string,
): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(META_STORE, "readwrite");
      const store = transaction.objectStore(META_STORE);
      let failure: VaultDatabaseError | null = null;
      const configRequest = store.get("config") as IDBRequest<
        VaultConfigRecord | undefined
      >;
      configRequest.onsuccess = () => {
        const current = configRequest.result;
        const actualGeneration = current?.generation ?? current?.wrappedDek;
        if (!current || actualGeneration !== expectedGeneration) {
          failure = new VaultDatabaseError(
            "REVISION_CONFLICT",
            "信箱已在另一个页面中改变，请重新打开后再试。",
          );
          transaction.abort();
          return;
        }
        store.put({ ...current, generation: nextGeneration });
      };
      configRequest.onerror = () => {
        failure = new VaultDatabaseError(
          "DATABASE_FAILED",
          "无法确认信箱当前的代际标记。",
          { cause: configRequest.error },
        );
        transaction.abort();
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () =>
        reject(
          failure ??
            new VaultDatabaseError(
              "DATABASE_FAILED",
              "没有完成信箱代际更新，请重试。",
              { cause: transaction.error },
            ),
        );
    });
  } finally {
    db.close();
  }
}

/**
 * Atomically clears an unlocked vault only if it is still the generation the
 * caller opened. Unlike deleteVaultDatabase(), this is safe for a live session:
 * a stale tab cannot delete key material or records belonging to a newer vault.
 */
export async function clearVaultForGeneration(
  expectedGeneration: string,
): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(
        [META_STORE, KEYS_STORE, RECORDS_STORE],
        "readwrite",
      );
      const metaStore = transaction.objectStore(META_STORE);
      const keyStore = transaction.objectStore(KEYS_STORE);
      const recordsStore = transaction.objectStore(RECORDS_STORE);
      let failure: VaultDatabaseError | null = null;
      const configRequest = metaStore.get("config") as IDBRequest<
        VaultConfigRecord | undefined
      >;

      configRequest.onsuccess = () => {
        const current = configRequest.result;
        const actualGeneration = current?.generation ?? current?.wrappedDek;
        if (!current || actualGeneration !== expectedGeneration) {
          failure = new VaultDatabaseError(
            "REVISION_CONFLICT",
            "信箱已在另一个页面中改变，没有删除当前内容。",
          );
          transaction.abort();
          return;
        }

        metaStore.clear();
        keyStore.clear();
        recordsStore.clear();
      };
      configRequest.onerror = () => {
        failure = new VaultDatabaseError(
          "DATABASE_FAILED",
          "删除前无法确认信箱当前状态。",
          { cause: configRequest.error },
        );
        transaction.abort();
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () =>
        reject(
          failure ??
            new VaultDatabaseError(
              "DATABASE_FAILED",
              "没有完成信箱删除，请重试。",
              { cause: transaction.error },
            ),
        );
    });
  } finally {
    db.close();
  }
}

/**
 * Atomically replaces an entire vault, including unreadable key material.
 * This is reserved for authenticated recovery where no old generation can be
 * trusted enough to use as a compare-and-swap token.
 */
export async function replaceEntireVault(
  config: VaultConfigRecord,
  deviceKey: CryptoKey,
  records: EncryptedVaultRecord[],
  expectedConfig: VaultConfigRecord | null,
  expectedRecords: EncryptedRecordSnapshot[],
): Promise<void> {
  if (config.id !== "config") {
    throw new VaultDatabaseError(
      "DATABASE_FAILED",
      "恢复用信箱设置的存储标识无效。",
    );
  }
  const keys = new Set<string>();
  for (const record of records) {
    if (
      !record.storageKey ||
      !Number.isSafeInteger(record.revision) ||
      record.revision < 1 ||
      (record.kind !== "recipient" && record.kind !== "draft" && record.kind !== "letter")
    ) {
      throw new VaultDatabaseError(
        "DATABASE_FAILED",
        "恢复内容中有无效的存储标识或版本。",
      );
    }
    if (keys.has(record.storageKey)) {
      throw new VaultDatabaseError(
        "RECORD_EXISTS",
        "恢复内容中包含重复的存储标识。",
      );
    }
    keys.add(record.storageKey);
  }
  const expectedRecordVersions = new Map<string, number>();
  for (const record of expectedRecords) {
    if (expectedRecordVersions.has(record.storageKey)) {
      throw new VaultDatabaseError(
        "DATABASE_FAILED",
        "恢复前读取到重复的现有存储标识。",
      );
    }
    expectedRecordVersions.set(record.storageKey, record.revision);
  }

  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(
        [META_STORE, KEYS_STORE, RECORDS_STORE],
        "readwrite",
      );
      const metaStore = transaction.objectStore(META_STORE);
      const keyStore = transaction.objectStore(KEYS_STORE);
      const recordsStore = transaction.objectStore(RECORDS_STORE);
      let failure: VaultDatabaseError | null = null;
      const currentRequest = metaStore.get("config") as IDBRequest<
        VaultConfigRecord | undefined
      >;
      currentRequest.onsuccess = () => {
        const current = currentRequest.result ?? null;
        const configMatches =
          current === null || expectedConfig === null
            ? current === expectedConfig
            : current.id === expectedConfig.id &&
              current.schemaVersion === expectedConfig.schemaVersion &&
              current.keyMode === expectedConfig.keyMode &&
              current.wrappedDek === expectedConfig.wrappedDek &&
              current.generation === expectedConfig.generation &&
              current.passphraseSalt === expectedConfig.passphraseSalt &&
              current.kdfIterations === expectedConfig.kdfIterations;
        if (!configMatches) {
          failure = new VaultDatabaseError(
            "REVISION_CONFLICT",
            "信箱已在另一个页面中改变，没有覆盖当前内容。",
          );
          transaction.abort();
          return;
        }
        const recordsRequest = recordsStore.getAll() as IDBRequest<
          EncryptedVaultRecord[]
        >;
        recordsRequest.onsuccess = () => {
          const currentRecords = recordsRequest.result;
          const recordsMatch =
            currentRecords.length === expectedRecordVersions.size &&
            currentRecords.every(
              (record) =>
                expectedRecordVersions.get(record.storageKey) === record.revision,
            );
          if (!recordsMatch) {
            failure = new VaultDatabaseError(
              "REVISION_CONFLICT",
              "信箱内容已在另一个页面中改变，没有覆盖当前内容。",
            );
            transaction.abort();
            return;
          }
          metaStore.clear();
          keyStore.clear();
          recordsStore.clear();
          metaStore.add(config);
          keyStore.add({ id: "device-kek", key: deviceKey } satisfies StoredDeviceKeyRecord);
          for (const record of records) recordsStore.add(record);
        };
        recordsRequest.onerror = () => {
          failure = new VaultDatabaseError(
            "DATABASE_FAILED",
            "恢复前无法确认当前信箱内容。",
            { cause: recordsRequest.error },
          );
          transaction.abort();
        };
      };
      currentRequest.onerror = () => {
        failure = new VaultDatabaseError(
          "DATABASE_FAILED",
          "恢复前无法确认当前信箱。",
          { cause: currentRequest.error },
        );
        transaction.abort();
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () =>
        reject(
          failure ??
            new VaultDatabaseError(
              "DATABASE_FAILED",
              "没有完成整个信箱的恢复。",
              { cause: transaction.error },
            ),
        );
    });
  } finally {
    db.close();
  }
}

export async function deleteVaultDatabase(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = databaseFactory().deleteDatabase(DATABASE_NAME);
    } catch (cause) {
      reject(
        new VaultDatabaseError(
          "DATABASE_FAILED",
          "无法清除此设备上的远方信箱。",
          { cause },
        ),
      );
      return;
    }
    request.onsuccess = () => resolve();
    request.onerror = () =>
      reject(
        new VaultDatabaseError(
          "DATABASE_FAILED",
          "无法清除此设备上的远方信箱。",
          { cause: request.error },
        ),
      );
    // `blocked` is a progress notification, not a terminal outcome. Once other
    // connections close, this same request may still succeed; only the final
    // success/error event is authoritative.
    request.onblocked = () => undefined;
  });
}
