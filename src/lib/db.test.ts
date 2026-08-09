import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateDeviceWrappingKey } from "./crypto";
import {
  compareAndSwapDraftForRecipient,
  compareAndSwapEncryptedRecord,
  deleteEncryptedRecord,
  deleteRecipientRecord,
  deleteVaultDatabase,
  initializeKeyMaterial,
  readAllEncryptedRecords,
  readEncryptedRecord,
  readKeyMaterialSnapshot,
  replaceAllEncryptedRecords,
  replaceEntireVault,
  rotateVaultGeneration,
  sealDraftRecord,
} from "./db";
import type {
  EncryptedVaultRecord,
  StoredRecordKind,
  VaultConfigRecord,
} from "./db";

const DATABASE_NAME = "letters-to-faraway-vault";
const GENERATION_A = "generation-a";
const GENERATION_B = "generation-b";

function config(generation: string): VaultConfigRecord {
  return {
    id: "config",
    schemaVersion: 1,
    keyMode: "device",
    wrappedDek: `wrapped-${generation}`,
    generation,
  };
}

function record(
  storageKey: string,
  kind: StoredRecordKind,
  revision = 1,
): EncryptedVaultRecord {
  return {
    storageKey,
    kind,
    revision,
    envelope: {
      version: 1,
      algorithm: "AES-GCM",
      iv: "AAAAAAAAAAAAAAAA",
      ciphertext: "AAAAAAAAAAAAAAAAAAAAAA==",
    },
  };
}

async function seedVault(records: EncryptedVaultRecord[] = []) {
  const deviceKey = await generateDeviceWrappingKey();
  expect(await initializeKeyMaterial(config(GENERATION_A), deviceKey)).toBe(true);
  for (const encryptedRecord of records) {
    await compareAndSwapEncryptedRecord(
      encryptedRecord,
      null,
      GENERATION_A,
    );
  }
  return deviceKey;
}

function openAdditionalConnection(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

describe("vault database atomic operations", () => {
  beforeEach(async () => {
    await deleteVaultDatabase();
  });

  afterEach(async () => {
    await deleteVaultDatabase();
  });

  it("reads config and the device key from one key-material snapshot", async () => {
    const deviceKey = await seedVault();

    const snapshot = await readKeyMaterialSnapshot();

    expect(snapshot.config).toEqual(config(GENERATION_A));
    expect(snapshot.deviceKey).not.toBeNull();
    expect(snapshot.deviceKey?.algorithm).toEqual(deviceKey.algorithm);
    expect(snapshot.deviceKey?.usages).toEqual(deviceKey.usages);
  });

  it("does not save a draft after its recipient disappears", async () => {
    const recipient = record("recipient:aster", "recipient");
    await seedVault([recipient]);
    await compareAndSwapDraftForRecipient(
      record("draft", "draft"),
      null,
      GENERATION_A,
      recipient.storageKey,
    );
    await deleteEncryptedRecord(
      recipient.storageKey,
      GENERATION_A,
      recipient.revision,
    );

    await expect(
      compareAndSwapDraftForRecipient(
        record("draft", "draft", 2),
        1,
        GENERATION_A,
        recipient.storageKey,
      ),
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    expect(await readEncryptedRecord("draft")).toMatchObject({ revision: 1 });
  });

  it("rejects recipient deletion when the encrypted snapshot changed", async () => {
    const recipient = record("recipient:aster", "recipient");
    await seedVault([recipient]);
    const observed = await readAllEncryptedRecords();
    await compareAndSwapEncryptedRecord(
      record("recipient:new", "recipient"),
      null,
      GENERATION_A,
    );

    await expect(
      deleteRecipientRecord(
        recipient.storageKey,
        GENERATION_A,
        recipient.revision,
        observed.map(({ storageKey, revision }) => ({ storageKey, revision })),
      ),
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    expect(await readEncryptedRecord(recipient.storageKey)).not.toBeNull();

    const current = await readAllEncryptedRecords();
    await deleteRecipientRecord(
      recipient.storageKey,
      GENERATION_A,
      recipient.revision,
      current.map(({ storageKey, revision }) => ({ storageKey, revision })),
    );
    expect(await readEncryptedRecord(recipient.storageKey)).toBeNull();
  });

  it("does not seal a draft after its recipient disappears", async () => {
    const recipient = record("recipient:aster", "recipient");
    const draft = record("draft", "draft");
    await seedVault([recipient, draft]);
    await deleteEncryptedRecord(
      recipient.storageKey,
      GENERATION_A,
      recipient.revision,
    );

    await expect(
      sealDraftRecord(
        draft.revision,
        record("letter:one", "letter", 2),
        GENERATION_A,
        recipient.storageKey,
      ),
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    expect(await readEncryptedRecord("draft")).not.toBeNull();
    expect(await readEncryptedRecord("letter:one")).toBeNull();
  });

  it("rotates the generation with compare-and-swap semantics", async () => {
    await seedVault();

    await rotateVaultGeneration(GENERATION_A, GENERATION_B);
    expect((await readKeyMaterialSnapshot()).config?.generation).toBe(
      GENERATION_B,
    );
    await expect(
      rotateVaultGeneration(GENERATION_A, "generation-c"),
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
  });

  it("reports a stale full replacement as a revision conflict", async () => {
    await seedVault([record("recipient:old", "recipient")]);
    await rotateVaultGeneration(GENERATION_A, GENERATION_B);

    await expect(
      replaceAllEncryptedRecords([], GENERATION_A, "generation-c"),
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    expect(await readEncryptedRecord("recipient:old")).not.toBeNull();
  });

  it("replaces config, device key and records as one recovery unit", async () => {
    await seedVault([record("recipient:old", "recipient")]);
    const observedRecords = await readAllEncryptedRecords();
    const recoveredDeviceKey = await generateDeviceWrappingKey();
    const recoveredRecords = [
      record("recipient:recovered", "recipient"),
      record("letter:recovered", "letter", 4),
    ];

    await replaceEntireVault(
      config(GENERATION_B),
      recoveredDeviceKey,
      recoveredRecords,
      config(GENERATION_A),
      observedRecords.map(({ storageKey, revision }) => ({ storageKey, revision })),
    );

    const snapshot = await readKeyMaterialSnapshot();
    expect(snapshot.config).toEqual(config(GENERATION_B));
    expect(snapshot.deviceKey?.algorithm).toEqual(recoveredDeviceKey.algorithm);
    expect(await readEncryptedRecord("recipient:old")).toBeNull();
    expect(
      (await readAllEncryptedRecords()).sort((left, right) =>
        left.storageKey.localeCompare(right.storageKey),
      ),
    ).toEqual(
      [...recoveredRecords].sort((left, right) =>
        left.storageKey.localeCompare(right.storageKey),
      ),
    );
  });

  it("does not let stale recovery overwrite a newer vault generation", async () => {
    await seedVault([record("recipient:current", "recipient")]);
    await rotateVaultGeneration(GENERATION_A, GENERATION_B);
    const recoveredDeviceKey = await generateDeviceWrappingKey();

    await expect(
      replaceEntireVault(
        config("generation-c"),
        recoveredDeviceKey,
        [record("recipient:stale-recovery", "recipient")],
        config(GENERATION_A),
        [{ storageKey: "recipient:current", revision: 1 }],
      ),
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    expect(await readEncryptedRecord("recipient:current")).not.toBeNull();
    expect(await readEncryptedRecord("recipient:stale-recovery")).toBeNull();
  });

  it("does not let recovery clear a record written during preparation", async () => {
    await seedVault([record("recipient:current", "recipient")]);
    const observedRecords = await readAllEncryptedRecords();
    await compareAndSwapEncryptedRecord(
      record("recipient:concurrent", "recipient"),
      null,
      GENERATION_A,
    );
    const recoveredDeviceKey = await generateDeviceWrappingKey();

    await expect(
      replaceEntireVault(
        config(GENERATION_B),
        recoveredDeviceKey,
        [record("recipient:recovered", "recipient")],
        config(GENERATION_A),
        observedRecords.map(({ storageKey, revision }) => ({ storageKey, revision })),
      ),
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    expect(await readEncryptedRecord("recipient:concurrent")).not.toBeNull();
    expect(await readEncryptedRecord("recipient:recovered")).toBeNull();
  });

  it("keeps a blocked database deletion pending until its final success", async () => {
    await seedVault();
    const blockingConnection = await openAdditionalConnection();
    blockingConnection.onversionchange = () => undefined;
    const originalDeleteDatabase = indexedDB.deleteDatabase.bind(indexedDB);
    let markBlocked!: () => void;
    const blocked = new Promise<void>((resolve) => {
      markBlocked = resolve;
    });
    const deleteSpy = vi
      .spyOn(indexedDB, "deleteDatabase")
      .mockImplementation((name: string) => {
        const request = originalDeleteDatabase(name);
        request.addEventListener("blocked", () => markBlocked(), { once: true });
        return request;
      });
    let outcome: "pending" | "resolved" | "rejected" = "pending";
    const observedDeletion = deleteVaultDatabase().then(
      () => {
        outcome = "resolved";
      },
      () => {
        outcome = "rejected";
      },
    );

    try {
      await blocked;
      expect(outcome).toBe("pending");
      blockingConnection.close();
      await observedDeletion;
      expect(outcome).toBe("resolved");
    } finally {
      blockingConnection.close();
      deleteSpy.mockRestore();
      await observedDeletion;
    }
  });
});
