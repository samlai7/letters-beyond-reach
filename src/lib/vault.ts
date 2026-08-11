import {
  KDF_SALT_BYTES,
  PBKDF2_ITERATIONS,
  VaultCryptoError,
  base64ToBytes,
  bytesToBase64,
  decryptJson,
  deriveBackupKey,
  deriveWrappingKey,
  encryptJson,
  generateDataEncryptionKey,
  generateDeviceWrappingKey,
  randomBytes,
  unwrapDataEncryptionKey,
  wrapDataEncryptionKey,
} from "./crypto";
import type { CipherEnvelope } from "./crypto";
import {
  VaultDatabaseError,
  clearVaultForGeneration,
  compareAndSwapDraftForRecipient,
  compareAndSwapEncryptedRecord,
  deleteRecipientRecord,
  deleteEncryptedRecord,
  deleteVaultDatabase,
  initializeKeyMaterial,
  readAllEncryptedRecords,
  readEncryptedRecord,
  readKeyMaterialSnapshot,
  replaceAllEncryptedRecords,
  replaceEntireVault,
  replaceKeyMaterial,
  rotateVaultGeneration,
  sealDraftRecord,
} from "./db";
import type {
  EncryptedVaultRecord,
  KeyMode,
  StoredRecordKind,
  VaultConfigRecord,
} from "./db";

export interface Point {
  /** Horizontal position normalized to the writing surface, from 0 to 1. */
  x: number;
  /** Vertical position normalized to the writing surface, from 0 to 1. */
  y: number;
  /** Pointer pressure, from 0 to 1. */
  pressure: number;
  /** Timestamp in milliseconds; only relative ordering within a stroke matters. */
  t: number;
}

export interface Stroke {
  points: Point[];
}

export type LetterMode = "typed" | "handwritten";
export type LetterState = "draft" | "sealed";

export interface Recipient {
  id: string;
  displayName: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface Letter {
  id: string;
  recipientId: string;
  mode: LetterMode;
  /** Typed content, or optional accessible notes alongside handwriting. */
  body: string;
  /** Empty for a typed letter; normalized pen paths for a handwritten letter. */
  strokes: Stroke[];
  /** Width divided by height for faithfully replaying handwritten strokes. */
  canvasAspect: number;
  title?: string;
  state: LetterState;
  revision: number;
  createdAt: string;
  updatedAt: string;
  sealedAt?: string;
}

export interface SaveDraftInput {
  id?: string;
  recipientId: string;
  mode: LetterMode;
  body: string;
  strokes: Stroke[];
  canvasAspect: number;
  title?: string;
}

export interface OpenVaultOptions {
  passphrase?: string;
  /** Defaults to true. Set false to inspect an existing vault without creating one. */
  createIfMissing?: boolean;
}

export interface VaultStatus {
  initialized: boolean;
  keyMode: KeyMode | null;
  requiresPassphrase: boolean;
}

export interface BackupImportSummary {
  recipients: number;
  sealedLetters: number;
  hasDraft: boolean;
  exportedAt: string;
}

export interface BackupImportOptions {
  /** Called after old sessions have been revoked and again after commit. */
  onInvalidateOtherSessions?: (
    phase: "reserved" | "settled",
  ) => void | Promise<void>;
}

export interface RecoveredVault {
  session: VaultSession;
  summary: BackupImportSummary;
}

export type VaultErrorCode =
  | "NOT_INITIALIZED"
  | "LOCKED"
  | "INVALID_PASSPHRASE"
  | "VALIDATION_FAILED"
  | "NOT_FOUND"
  | "CONFLICT"
  | "CONSTRAINT_FAILED"
  | "RESTORE_IN_PROGRESS"
  | "CORRUPT_DATA"
  | "BACKUP_INVALID"
  | "STORAGE_FAILED";

export class VaultError extends Error {
  readonly code: VaultErrorCode;

  constructor(
    code: VaultErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "VaultError";
    this.code = code;
  }
}

export class VaultLockedError extends VaultError {
  constructor(message = "请输入信箱密码后再继续。", options?: { cause?: unknown }) {
    super("LOCKED", message, options);
    this.name = "VaultLockedError";
  }
}

export class VaultConflictError extends VaultError {
  constructor(
    message = "这份内容已经改变，请重新打开后再试。",
    options?: { cause?: unknown },
  ) {
    super("CONFLICT", message, options);
    this.name = "VaultConflictError";
  }
}

export class VaultValidationError extends VaultError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("VALIDATION_FAILED", message, options);
    this.name = "VaultValidationError";
  }
}

export class VaultNotFoundError extends VaultError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("NOT_FOUND", message, options);
    this.name = "VaultNotFoundError";
  }
}

export class VaultConstraintError extends VaultError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("CONSTRAINT_FAILED", message, options);
    this.name = "VaultConstraintError";
  }
}

interface BackupPayload {
  format: "letters-to-faraway-vault";
  version: 1;
  exportedAt: string;
  recipients: Recipient[];
  letters: Letter[];
  draft: Letter | null;
}

interface BackupFile {
  format: "letters-to-faraway-encrypted-backup";
  version: 1;
  kdf: {
    name: "PBKDF2";
    hash: "SHA-256";
    iterations: number;
    salt: string;
  };
  cipher: CipherEnvelope;
}

const BACKUP_AAD = "letters-to-faraway:encrypted-backup:v1";
const MIN_LEGACY_PASSPHRASE_LENGTH = 8;
export const MIN_NEW_PASSPHRASE_LENGTH = 12;
export const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const WRAPPED_DEK_BYTES = 40;
const MIN_SUPPORTED_PBKDF2_ITERATIONS = 100_000;
const MAX_SUPPORTED_PBKDF2_ITERATIONS = 2_000_000;
const MAX_RECIPIENTS = 1_000;
const MAX_LETTERS = 20_000;
const MAX_BODY_CHARACTERS = 1_000_000;
const MAX_STROKES = 100_000;
const MAX_POINTS = 2_000_000;

function now(): string {
  return new Date().toISOString();
}

function makeId(prefix: "recipient" | "letter"): string {
  const suffix = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : bytesToBase64(randomBytes(18))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replaceAll("=", "");
  return `${prefix}_${suffix}`;
}

function makeGeneration(): string {
  return globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : bytesToBase64(randomBytes(24)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

const RESTORE_GENERATION_PREFIX = "restore_";

function makeRestoreGeneration(): string {
  return `${RESTORE_GENERATION_PREFIX}${makeGeneration()}`;
}

function hasRestoreInProgress(config: VaultConfigRecord): boolean {
  return config.generation?.startsWith(RESTORE_GENERATION_PREFIX) === true;
}

function configGeneration(config: VaultConfigRecord): string {
  return config.generation ?? config.wrappedDek;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  const keys = new Set(allowed);
  return Object.keys(value).every((key) => keys.has(key));
}

function isSafeId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= 128 &&
    /^[A-Za-z0-9_-]+$/.test(value)
  );
}

function isIsoDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 40 &&
    Number.isFinite(Date.parse(value))
  );
}

function isPositiveRevision(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 1;
}

function cleanOptionalTitle(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") {
    throw new VaultValidationError("信件标题不是有效文字。");
  }
  const title = value.trim();
  if (!title) return undefined;
  if (title.length > 120) {
    throw new VaultValidationError("信件标题请控制在 120 个字以内。");
  }
  return title;
}

function assertPassphrase(
  passphrase: string,
  label = "密码",
  minimumLength = MIN_LEGACY_PASSPHRASE_LENGTH,
): void {
  if (typeof passphrase !== "string" || passphrase.length < minimumLength) {
    throw new VaultValidationError(`${label}至少需要 ${minimumLength} 个字符。`);
  }
  if (passphrase.length > 1_024) {
    throw new VaultValidationError(`${label}过长，请控制在 1024 个字符以内。`);
  }
}

function assertRecipient(value: unknown): asserts value is Recipient {
  if (!isObject(value) || !hasOnlyKeys(value, ["id", "displayName", "revision", "createdAt", "updatedAt"])) {
    throw new VaultValidationError("收信人资料不是有效格式。");
  }
  if (!isSafeId(value.id)) {
    throw new VaultValidationError("收信人编号不是有效格式。");
  }
  if (
    typeof value.displayName !== "string" ||
    !value.displayName.trim() ||
    value.displayName.length > 80
  ) {
    throw new VaultValidationError("称呼不能为空，且不能超过 80 个字。");
  }
  if (!isPositiveRevision(value.revision)) {
    throw new VaultValidationError("收信人资料的版本不是有效格式。");
  }
  if (!isIsoDate(value.createdAt) || !isIsoDate(value.updatedAt)) {
    throw new VaultValidationError("收信人资料的日期不是有效格式。");
  }
}

function assertPoint(value: unknown): asserts value is Point {
  if (!isObject(value) || !hasOnlyKeys(value, ["x", "y", "pressure", "t"])) {
    throw new VaultValidationError("手写笔迹中有无法识别的点。");
  }
  const { x, y, pressure, t } = value;
  if (
    typeof x !== "number" ||
    !Number.isFinite(x) ||
    x < 0 ||
    x > 1 ||
    typeof y !== "number" ||
    !Number.isFinite(y) ||
    y < 0 ||
    y > 1 ||
    typeof pressure !== "number" ||
    !Number.isFinite(pressure) ||
    pressure < 0 ||
    pressure > 1 ||
    typeof t !== "number" ||
    !Number.isFinite(t) ||
    t < 0
  ) {
    throw new VaultValidationError("手写笔迹的坐标或压力不是有效格式。");
  }
}

function assertLetter(value: unknown): asserts value is Letter {
  if (!isObject(value) || !hasOnlyKeys(value, [
    "id", "recipientId", "mode", "body", "strokes", "canvasAspect",
    "title", "state", "revision", "createdAt", "updatedAt", "sealedAt",
  ])) {
    throw new VaultValidationError("信件不是有效格式。");
  }
  if (!isSafeId(value.id) || !isSafeId(value.recipientId)) {
    throw new VaultValidationError("信件编号或收信人编号不是有效格式。");
  }
  if (value.mode !== "typed" && value.mode !== "handwritten") {
    throw new VaultValidationError("信件的书写方式不是有效格式。");
  }
  if (typeof value.body !== "string" || value.body.length > MAX_BODY_CHARACTERS) {
    throw new VaultValidationError("信件正文过长或不是有效文字。");
  }
  if (!Array.isArray(value.strokes) || value.strokes.length > MAX_STROKES) {
    throw new VaultValidationError("手写笔迹过多或不是有效格式。");
  }

  let pointCount = 0;
  for (const stroke of value.strokes) {
    if (!isObject(stroke) || !hasOnlyKeys(stroke, ["points"]) || !Array.isArray(stroke.points)) {
      throw new VaultValidationError("手写笔迹不是有效格式。");
    }
    pointCount += stroke.points.length;
    if (pointCount > MAX_POINTS) {
      throw new VaultValidationError("这封信包含的手写笔迹过多。");
    }
    for (const point of stroke.points) assertPoint(point);
  }

  if (
    typeof value.canvasAspect !== "number" ||
    !Number.isFinite(value.canvasAspect) ||
    value.canvasAspect <= 0 ||
    value.canvasAspect > 20
  ) {
    throw new VaultValidationError("手写画布比例不是有效格式。");
  }
  cleanOptionalTitle(value.title);
  if (value.state !== "draft" && value.state !== "sealed") {
    throw new VaultValidationError("信件状态不是有效格式。");
  }
  if (!isPositiveRevision(value.revision)) {
    throw new VaultValidationError("信件版本不是有效格式。");
  }
  if (!isIsoDate(value.createdAt) || !isIsoDate(value.updatedAt)) {
    throw new VaultValidationError("信件日期不是有效格式。");
  }
  if (value.state === "sealed" && !isIsoDate(value.sealedAt)) {
    throw new VaultValidationError("封存日期不是有效格式。");
  }
  if (
    value.state === "draft" &&
    value.sealedAt !== undefined &&
    value.sealedAt !== null
  ) {
    throw new VaultValidationError("草稿不能带有封存日期。");
  }
}

export function hasLetterContent(
  letter: Pick<Letter, "body" | "strokes">,
): boolean {
  return (
    letter.body.trim().length > 0 ||
    letter.strokes.some((stroke) => stroke.points.length > 0)
  );
}

function assertHasLetterContent(letter: Letter): void {
  if (!hasLetterContent(letter)) {
    throw new VaultValidationError("写下一点什么，再封好它。");
  }
}

function recipientStorageKey(id: string): string {
  return `recipient:${id}`;
}

function letterStorageKey(id: string): string {
  return `letter:${id}`;
}

function recordAad(record: Pick<EncryptedVaultRecord, "storageKey" | "kind" | "revision">): string {
  return `letters-to-faraway:v1:${record.kind}:${record.storageKey}:${record.revision}`;
}

async function encryptRecord(
  key: CryptoKey,
  kind: StoredRecordKind,
  storageKey: string,
  revision: number,
  value: Recipient | Letter,
): Promise<EncryptedVaultRecord> {
  const recordIdentity = { storageKey, kind, revision };
  return {
    ...recordIdentity,
    envelope: await encryptJson(value, key, recordAad(recordIdentity)),
  };
}

async function decryptRecord<T>(
  key: CryptoKey,
  record: EncryptedVaultRecord,
): Promise<T> {
  try {
    return await decryptJson<T>(record.envelope, key, recordAad(record));
  } catch (cause) {
    throw new VaultError(
      "CORRUPT_DATA",
      "有一份本地内容无法解密。它可能已经损坏，请先保留现状并尝试恢复备份。",
      { cause },
    );
  }
}

function translateDatabaseError(error: unknown): never {
  if (error instanceof VaultError) throw error;
  if (error instanceof VaultDatabaseError) {
    if (error.code === "REVISION_CONFLICT" || error.code === "RECORD_EXISTS") {
      throw new VaultConflictError(error.message, { cause: error });
    }
    if (error.code === "RECORD_NOT_FOUND") {
      throw new VaultNotFoundError(error.message, { cause: error });
    }
    throw new VaultError("STORAGE_FAILED", error.message, { cause: error });
  }
  throw error;
}

function assertConfig(config: VaultConfigRecord): void {
  if (
    config.schemaVersion !== 1 ||
    (config.keyMode !== "device" && config.keyMode !== "passphrase") ||
    typeof config.wrappedDek !== "string"
  ) {
    throw new VaultError(
      "CORRUPT_DATA",
      "此设备上的信箱设置来自无法识别的版本。",
    );
  }
  if (config.generation !== undefined && !isSafeId(config.generation)) {
    throw new VaultError("CORRUPT_DATA", "此设备上的信箱代际标记已经损坏。");
  }
  try {
    if (base64ToBytes(config.wrappedDek).byteLength !== WRAPPED_DEK_BYTES) {
      throw new Error("invalid wrapped key length");
    }
  } catch (cause) {
    throw new VaultError("CORRUPT_DATA", "此设备上的信箱密钥已经损坏。", { cause });
  }
  if (
    config.keyMode === "passphrase" &&
    (typeof config.passphraseSalt !== "string" ||
      !Number.isSafeInteger(config.kdfIterations) ||
      Number(config.kdfIterations) < MIN_SUPPORTED_PBKDF2_ITERATIONS ||
      Number(config.kdfIterations) > MAX_SUPPORTED_PBKDF2_ITERATIONS)
  ) {
    throw new VaultError("CORRUPT_DATA", "此设备上的密码设置已经损坏。");
  }
  if (config.keyMode === "passphrase") {
    try {
      if (base64ToBytes(config.passphraseSalt!).byteLength !== KDF_SALT_BYTES) {
        throw new Error("invalid salt length");
      }
    } catch (cause) {
      throw new VaultError("CORRUPT_DATA", "此设备上的密码设置已经损坏。", { cause });
    }
  }
}

async function createVault(): Promise<{
  config: VaultConfigRecord;
  deviceKey: CryptoKey | null;
}> {
  const dataKey = await generateDataEncryptionKey(true);
  const deviceKey = await generateDeviceWrappingKey();
  const config: VaultConfigRecord = {
    id: "config",
    schemaVersion: 1,
    keyMode: "device",
    wrappedDek: await wrapDataEncryptionKey(dataKey, deviceKey),
    generation: makeGeneration(),
  };
  const initialized = await initializeKeyMaterial(config, deviceKey);
  if (initialized) return { config, deviceKey };
  const winner = await readKeyMaterialSnapshot();
  if (!winner.config) {
    throw new VaultError(
      "STORAGE_FAILED",
      "远方信箱没有创建成功，请刷新页面后重试。",
    );
  }
  return { config: winner.config, deviceKey: winner.deviceKey };
}

async function unwrapConfiguredKey(
  config: VaultConfigRecord,
  deviceKey: CryptoKey | null,
  passphrase: string | undefined,
  extractable: boolean,
): Promise<CryptoKey> {
  assertConfig(config);
  try {
    if (config.keyMode === "device") {
      if (!deviceKey) {
        throw new VaultError(
          "CORRUPT_DATA",
          "此设备上的本地密钥已经丢失，无法打开已有信件。",
        );
      }
      return await unwrapDataEncryptionKey(
        config.wrappedDek,
        deviceKey,
        extractable,
      );
    }

    if (!passphrase) throw new VaultLockedError();
    if (passphrase.length > 1_024) {
      throw new VaultError("INVALID_PASSPHRASE", "密码过长，无法打开远方信箱。");
    }
    const salt = base64ToBytes(config.passphraseSalt!);
    const wrappingKey = await deriveWrappingKey(
      passphrase,
      salt,
      config.kdfIterations,
    );
    return await unwrapDataEncryptionKey(
      config.wrappedDek,
      wrappingKey,
      extractable,
    );
  } catch (cause) {
    if (cause instanceof VaultError) throw cause;
    if (
      config.keyMode === "passphrase" &&
      cause instanceof VaultCryptoError &&
      cause.code === "UNWRAP_FAILED"
    ) {
      throw new VaultError(
        "INVALID_PASSPHRASE",
        "密码不正确，无法打开远方信箱。",
        { cause },
      );
    }
    if (
      config.keyMode === "device" &&
      cause instanceof VaultCryptoError &&
      cause.code === "UNWRAP_FAILED"
    ) {
      throw new VaultError(
        "CORRUPT_DATA",
        "此设备上的本地密钥已经损坏，无法打开已有信件。",
        { cause },
      );
    }
    throw cause;
  }
}

async function rewrapWithPassphrase(
  currentConfig: VaultConfigRecord,
  dataKey: CryptoKey,
  newPassphrase: string,
  expectedGeneration: string,
): Promise<VaultConfigRecord> {
  assertPassphrase(newPassphrase, "新密码", MIN_NEW_PASSPHRASE_LENGTH);
  const salt = randomBytes(KDF_SALT_BYTES);
  const wrappingKey = await deriveWrappingKey(newPassphrase, salt);
  const nextConfig: VaultConfigRecord = {
    id: "config",
    schemaVersion: 1,
    keyMode: "passphrase",
    wrappedDek: await wrapDataEncryptionKey(dataKey, wrappingKey),
    generation: makeGeneration(),
    passphraseSalt: bytesToBase64(salt),
    kdfIterations: PBKDF2_ITERATIONS,
  };
  assertConfig(currentConfig);
  try {
    await replaceKeyMaterial(nextConfig, null, expectedGeneration);
    return nextConfig;
  } catch (error) {
    translateDatabaseError(error);
  }
}

async function rewrapForDevice(
  currentConfig: VaultConfigRecord,
  dataKey: CryptoKey,
  expectedGeneration: string,
): Promise<VaultConfigRecord> {
  const deviceKey = await generateDeviceWrappingKey();
  const nextConfig: VaultConfigRecord = {
    id: "config",
    schemaVersion: 1,
    keyMode: "device",
    wrappedDek: await wrapDataEncryptionKey(dataKey, deviceKey),
    generation: makeGeneration(),
  };
  assertConfig(currentConfig);
  try {
    await replaceKeyMaterial(nextConfig, deviceKey, expectedGeneration);
    return nextConfig;
  } catch (error) {
    translateDatabaseError(error);
  }
}

function parseBackupFile(serialized: string): BackupFile {
  if (typeof serialized !== "string" || serialized.length === 0) {
    throw new VaultError("BACKUP_INVALID", "请选择有效的加密备份文件。");
  }
  if (new Blob([serialized]).size > MAX_BACKUP_BYTES) {
    throw new VaultError("BACKUP_INVALID", "这份备份过大，无法安全导入。");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch (cause) {
    throw new VaultError("BACKUP_INVALID", "这不是有效的远方信箱备份。", {
      cause,
    });
  }
  if (!isObject(parsed) || !hasOnlyKeys(parsed, ["format", "version", "kdf", "cipher"])) {
    throw new VaultError("BACKUP_INVALID", "这不是有效的远方信箱备份。");
  }
  if (
    parsed.format !== "letters-to-faraway-encrypted-backup" ||
    parsed.version !== 1 ||
    !isObject(parsed.kdf) ||
    !hasOnlyKeys(parsed.kdf, ["name", "hash", "iterations", "salt"]) ||
    parsed.kdf.name !== "PBKDF2" ||
    parsed.kdf.hash !== "SHA-256" ||
    !Number.isSafeInteger(parsed.kdf.iterations) ||
    Number(parsed.kdf.iterations) < MIN_SUPPORTED_PBKDF2_ITERATIONS ||
    Number(parsed.kdf.iterations) > MAX_SUPPORTED_PBKDF2_ITERATIONS ||
    typeof parsed.kdf.salt !== "string" ||
    !isObject(parsed.cipher) ||
    !hasOnlyKeys(parsed.cipher, ["version", "algorithm", "iv", "ciphertext"]) ||
    parsed.cipher.version !== 1 ||
    parsed.cipher.algorithm !== "AES-GCM" ||
    typeof parsed.cipher.iv !== "string" ||
    typeof parsed.cipher.ciphertext !== "string"
  ) {
    throw new VaultError(
      "BACKUP_INVALID",
      "这份备份的版本或加密方式无法识别。",
    );
  }
  try {
    const salt = base64ToBytes(parsed.kdf.salt as string);
    const iv = base64ToBytes(parsed.cipher.iv as string);
    const ciphertext = base64ToBytes(parsed.cipher.ciphertext as string);
    if (
      salt.byteLength !== KDF_SALT_BYTES ||
      iv.byteLength !== 12 ||
      ciphertext.byteLength < 16
    ) {
      throw new Error("invalid encrypted backup length");
    }
  } catch (cause) {
    throw new VaultError("BACKUP_INVALID", "这份备份的加密参数不是有效格式。", { cause });
  }
  return parsed as unknown as BackupFile;
}

function validateBackupPayload(value: unknown): BackupPayload {
  if (
    !isObject(value) ||
    !hasOnlyKeys(value, ["format", "version", "exportedAt", "recipients", "letters", "draft"]) ||
    value.format !== "letters-to-faraway-vault" ||
    value.version !== 1 ||
    !isIsoDate(value.exportedAt) ||
    !Array.isArray(value.recipients) ||
    !Array.isArray(value.letters) ||
    !(value.draft === null || isObject(value.draft))
  ) {
    throw new VaultError("BACKUP_INVALID", "备份里的信箱结构不完整。");
  }
  if (value.recipients.length > MAX_RECIPIENTS || value.letters.length > MAX_LETTERS) {
    throw new VaultError("BACKUP_INVALID", "备份包含的内容数量超过安全上限。");
  }

  const recipientIds = new Set<string>();
  for (const recipient of value.recipients) {
    try {
      assertRecipient(recipient);
    } catch (cause) {
      throw new VaultError("BACKUP_INVALID", "备份中有无效的收信人资料。", {
        cause,
      });
    }
    if (recipientIds.has(recipient.id)) {
      throw new VaultError("BACKUP_INVALID", "备份中有重复的收信人资料。");
    }
    recipientIds.add(recipient.id);
  }

  const letterIds = new Set<string>();
  for (const letter of value.letters) {
    try {
      assertLetter(letter);
    } catch (cause) {
      throw new VaultError("BACKUP_INVALID", "备份中有一封信的格式无效。", {
        cause,
      });
    }
    if (letter.state !== "sealed") {
      throw new VaultError("BACKUP_INVALID", "备份的信箱中混入了未封存的草稿。");
    }
    if (!recipientIds.has(letter.recipientId)) {
      throw new VaultError("BACKUP_INVALID", "备份中有信件找不到对应的收信人。");
    }
    if (letterIds.has(letter.id)) {
      throw new VaultError("BACKUP_INVALID", "备份中有重复的信件。");
    }
    letterIds.add(letter.id);
  }

  if (value.draft) {
    try {
      assertLetter(value.draft);
    } catch (cause) {
      throw new VaultError("BACKUP_INVALID", "备份中的草稿格式无效。", {
        cause,
      });
    }
    if (value.draft.state !== "draft") {
      throw new VaultError("BACKUP_INVALID", "备份中的草稿状态无效。");
    }
    if (!recipientIds.has(value.draft.recipientId)) {
      throw new VaultError("BACKUP_INVALID", "备份中的草稿找不到对应的收信人。");
    }
    if (letterIds.has(value.draft.id)) {
      throw new VaultError("BACKUP_INVALID", "备份中的草稿与已封存信件重复。");
    }
  }

  return value as unknown as BackupPayload;
}

async function decryptBackup(
  serialized: string,
  backupPassword: string,
): Promise<BackupPayload> {
  assertPassphrase(backupPassword, "备份密码");
  const backup = parseBackupFile(serialized);
  try {
    const key = await deriveBackupKey(
      backupPassword,
      base64ToBytes(backup.kdf.salt),
      backup.kdf.iterations,
    );
    const payload = await decryptJson<unknown>(backup.cipher, key, BACKUP_AAD);
    return validateBackupPayload(payload);
  } catch (cause) {
    if (cause instanceof VaultError) throw cause;
    throw new VaultError(
      "BACKUP_INVALID",
      "无法打开这份备份。备份密码可能不正确，或文件已经损坏。",
      { cause },
    );
  }
}

/**
 * Authenticates and validates an encrypted backup without changing the open
 * vault, its generation, or any encrypted records.
 */
export async function inspectBackup(
  serialized: string,
  backupPassword: string,
): Promise<BackupImportSummary> {
  const payload = await decryptBackup(serialized, backupPassword);
  return summarizeBackup(payload);
}

async function encryptBackupPayloadRecords(
  payload: BackupPayload,
  key: CryptoKey,
): Promise<EncryptedVaultRecord[]> {
  const records: EncryptedVaultRecord[] = [];
  for (const recipient of payload.recipients) {
    records.push(
      await encryptRecord(
        key,
        "recipient",
        recipientStorageKey(recipient.id),
        recipient.revision,
        recipient,
      ),
    );
  }
  for (const letter of payload.letters) {
    records.push(
      await encryptRecord(
        key,
        "letter",
        letterStorageKey(letter.id),
        letter.revision,
        letter,
      ),
    );
  }
  if (payload.draft) {
    records.push(
      await encryptRecord(
        key,
        "draft",
        "draft",
        payload.draft.revision,
        payload.draft,
      ),
    );
  }
  return records;
}

function summarizeBackup(payload: BackupPayload): BackupImportSummary {
  return {
    recipients: payload.recipients.length,
    sealedLetters: payload.letters.length,
    hasDraft: Boolean(payload.draft),
    exportedAt: payload.exportedAt,
  };
}

async function notifyInvalidation(
  options: BackupImportOptions | undefined,
  phase: "reserved" | "settled",
): Promise<void> {
  try {
    await options?.onInvalidateOtherSessions?.(phase);
  } catch {
    // Persistence is authoritative. Cooperative signalling is best-effort and
    // must never turn a committed generation change into an apparent failure.
  }
}

export async function getVaultStatus(): Promise<VaultStatus> {
  const { config, deviceKey } = await readKeyMaterialSnapshot();
  if (!config) {
    return { initialized: false, keyMode: null, requiresPassphrase: false };
  }
  assertConfig(config);
  if (hasRestoreInProgress(config)) {
    throw new VaultError(
      "RESTORE_IN_PROGRESS",
      "另一页面正在恢复信箱，请稍候。",
    );
  }
  if (config.keyMode === "device" && !deviceKey) {
    throw new VaultError(
      "CORRUPT_DATA",
      "此设备上的本地密钥已经丢失，无法打开已有信件。",
    );
  }
  return {
    initialized: true,
    keyMode: config.keyMode,
    requiresPassphrase: config.keyMode === "passphrase",
  };
}

export async function openVault(
  options: OpenVaultOptions = {},
): Promise<VaultSession> {
  const snapshot = await readKeyMaterialSnapshot();
  let keyMaterial: { config: VaultConfigRecord; deviceKey: CryptoKey | null };
  if (!snapshot.config) {
    if (options.createIfMissing === false) {
      throw new VaultError("NOT_INITIALIZED", "此设备上还没有远方信箱。");
    }
    keyMaterial = await createVault();
  } else {
    keyMaterial = { config: snapshot.config, deviceKey: snapshot.deviceKey };
  }
  assertConfig(keyMaterial.config);
  if (hasRestoreInProgress(keyMaterial.config)) {
    throw new VaultError(
      "RESTORE_IN_PROGRESS",
      "另一页面正在恢复信箱，请稍候。",
    );
  }
  const dataKey = await unwrapConfiguredKey(
    keyMaterial.config,
    keyMaterial.deviceKey,
    options.passphrase,
    false,
  );
  return new VaultSession(dataKey, configGeneration(keyMaterial.config));
}

/**
 * Deletes config, keys, recipients, drafts and sealed letters from this browser.
 * A replacement vault receives a new generation, so older sessions cannot
 * write into it. This cannot erase plaintext already rendered in another tab;
 * the UI also broadcasts an immediate lock request to cooperative tabs.
 */
export async function resetVault(): Promise<void> {
  try {
    await deleteVaultDatabase();
  } catch (error) {
    translateDatabaseError(error);
  }
}

/**
 * Cancels an interrupted normal import without touching encrypted records.
 * The compare-and-swap means an import that already settled wins safely.
 */
export async function cancelInterruptedRestore(): Promise<boolean> {
  const { config } = await readKeyMaterialSnapshot();
  if (!config) throw new VaultError("NOT_INITIALIZED", "此设备上还没有远方信箱。");
  assertConfig(config);
  if (!hasRestoreInProgress(config)) return false;
  try {
    await rotateVaultGeneration(configGeneration(config), makeGeneration());
    return true;
  } catch (error) {
    translateDatabaseError(error);
  }
}

/**
 * Verifies a standalone encrypted backup, prepares a fresh device-mode key,
 * then atomically replaces config, keys and encrypted records. A failure before
 * the final transaction leaves the unreadable vault unchanged.
 */
export async function recoverVaultFromBackup(
  serialized: string,
  backupPassword: string,
): Promise<RecoveredVault> {
  const previousKeyMaterial = await readKeyMaterialSnapshot();
  const previousRecords = await readAllEncryptedRecords();
  const payload = await decryptBackup(serialized, backupPassword);
  const extractableDataKey = await generateDataEncryptionKey(true);
  const deviceKey = await generateDeviceWrappingKey();
  const config: VaultConfigRecord = {
    id: "config",
    schemaVersion: 1,
    keyMode: "device",
    wrappedDek: await wrapDataEncryptionKey(extractableDataKey, deviceKey),
    generation: makeGeneration(),
  };
  const records = await encryptBackupPayloadRecords(payload, extractableDataKey);
  const sessionKey = await unwrapDataEncryptionKey(
    config.wrappedDek,
    deviceKey,
    false,
  );
  try {
    await replaceEntireVault(
      config,
      deviceKey,
      records,
      previousKeyMaterial.config,
      previousRecords.map(({ storageKey, revision }) => ({ storageKey, revision })),
    );
  } catch (error) {
    translateDatabaseError(error);
  }
  return {
    session: new VaultSession(sessionKey, configGeneration(config)),
    summary: summarizeBackup(payload),
  };
}

export class VaultSession {
  #dataKey: CryptoKey | null;
  #expectedGeneration: string;

  constructor(dataKey: CryptoKey, expectedGeneration: string) {
    this.#dataKey = dataKey;
    this.#expectedGeneration = expectedGeneration;
  }

  get locked(): boolean {
    return this.#dataKey === null;
  }

  lock(): void {
    this.#dataKey = null;
  }

  #key(): CryptoKey {
    if (!this.#dataKey) throw new VaultLockedError();
    return this.#dataKey;
  }

  async listRecipients(): Promise<Recipient[]> {
    const key = this.#key();
    const records = await readAllEncryptedRecords("recipient");
    const recipients = await Promise.all(
      records.map(async (record) => {
        const recipient = await decryptRecord<unknown>(key, record);
        assertRecipient(recipient);
        if (
          record.revision !== recipient.revision ||
          record.storageKey !== recipientStorageKey(recipient.id)
        ) {
          throw new VaultError("CORRUPT_DATA", "有一份收信人资料的版本不一致。");
        }
        return recipient;
      }),
    );
    return recipients.sort((left, right) =>
      left.createdAt.localeCompare(right.createdAt),
    );
  }

  async getRecipient(id: string): Promise<Recipient | null> {
    if (!isSafeId(id)) throw new VaultValidationError("收信人编号无效。");
    const record = await readEncryptedRecord(recipientStorageKey(id));
    if (!record) return null;
    const recipient = await decryptRecord<unknown>(this.#key(), record);
    assertRecipient(recipient);
    if (recipient.id !== id || recipient.revision !== record.revision) {
      throw new VaultError("CORRUPT_DATA", "收信人资料的版本不一致。");
    }
    return recipient;
  }

  async createRecipient(displayName: string): Promise<Recipient> {
    const cleanName =
      typeof displayName === "string" ? displayName.trim() : "";
    if (!cleanName || cleanName.length > 80) {
      throw new VaultValidationError("请写下称呼，最多 80 个字。");
    }
    const timestamp = now();
    const recipient: Recipient = {
      id: makeId("recipient"),
      displayName: cleanName,
      revision: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const record = await encryptRecord(
      this.#key(),
      "recipient",
      recipientStorageKey(recipient.id),
      recipient.revision,
      recipient,
    );
    try {
      await compareAndSwapEncryptedRecord(record, null, this.#expectedGeneration);
      return recipient;
    } catch (error) {
      translateDatabaseError(error);
    }
  }

  async renameRecipient(
    id: string,
    displayName: string,
    expectedRevision?: number,
  ): Promise<Recipient> {
    const current = await this.getRecipient(id);
    if (!current) throw new VaultNotFoundError("这位收信人已经不存在。");
    const cleanName =
      typeof displayName === "string" ? displayName.trim() : "";
    if (!cleanName || cleanName.length > 80) {
      throw new VaultValidationError("请写下称呼，最多 80 个字。");
    }
    const next: Recipient = {
      ...current,
      displayName: cleanName,
      revision: current.revision + 1,
      updatedAt: now(),
    };
    const record = await encryptRecord(
      this.#key(),
      "recipient",
      recipientStorageKey(id),
      next.revision,
      next,
    );
    try {
      await compareAndSwapEncryptedRecord(
        record,
        expectedRevision ?? current.revision,
        this.#expectedGeneration,
      );
      return next;
    } catch (error) {
      translateDatabaseError(error);
    }
  }

  async deleteRecipient(id: string, expectedRevision?: number): Promise<void> {
    if (!isSafeId(id)) throw new VaultValidationError("收信人编号无效。");
    const key = this.#key();
    const records = await readAllEncryptedRecords();
    const recipientKey = recipientStorageKey(id);
    const recipientRecord = records.find(
      (record) => record.storageKey === recipientKey && record.kind === "recipient",
    );
    if (!recipientRecord) throw new VaultNotFoundError("这位收信人已经不存在。");

    const recipient = await decryptRecord<unknown>(key, recipientRecord);
    assertRecipient(recipient);
    if (
      recipient.id !== id ||
      recipient.revision !== recipientRecord.revision
    ) {
      throw new VaultError("CORRUPT_DATA", "收信人资料的版本不一致。");
    }

    for (const record of records) {
      if (record.kind !== "draft" && record.kind !== "letter") continue;
      const letter = await decryptRecord<unknown>(key, record);
      assertLetter(letter);
      const validDraft =
        record.kind === "draft" &&
        record.storageKey === "draft" &&
        letter.state === "draft";
      const validLetter =
        record.kind === "letter" &&
        record.storageKey === letterStorageKey(letter.id) &&
        letter.state === "sealed";
      if (
        (!validDraft && !validLetter) ||
        letter.revision !== record.revision
      ) {
        throw new VaultError("CORRUPT_DATA", "信箱中有一份信件记录不一致。");
      }
      if (letter.recipientId === id) {
        throw new VaultConstraintError(
          record.kind === "draft"
            ? "请先处理写给 TA 的未封存草稿。"
            : "请先永久删除写给 TA 的信，才能删除这个称呼。",
        );
      }
    }

    try {
      await deleteRecipientRecord(
        recipientKey,
        this.#expectedGeneration,
        expectedRevision ?? recipient.revision,
        records.map(({ storageKey, revision }) => ({ storageKey, revision })),
      );
    } catch (error) {
      translateDatabaseError(error);
    }
  }

  async getDraft(): Promise<Letter | null> {
    const record = await readEncryptedRecord("draft");
    if (!record) return null;
    const draft = await decryptRecord<unknown>(this.#key(), record);
    assertLetter(draft);
    if (draft.state !== "draft" || draft.revision !== record.revision) {
      throw new VaultError("CORRUPT_DATA", "未封存草稿的状态或版本不一致。");
    }
    return draft;
  }

  /**
   * Saves the sole draft. Pass the last observed revision for cross-tab CAS;
   * pass null to assert that no draft exists. Omitting it uses the latest read.
   */
  async saveDraft(
    input: SaveDraftInput,
    expectedRevision?: number | null,
  ): Promise<Letter> {
    if (!isObject(input)) throw new VaultValidationError("草稿不是有效格式。");
    const current = await this.getDraft();
    if (current && input.id && input.id !== current.id) {
      throw new VaultConflictError("信箱里已经有另一封未完成的草稿。");
    }
    if (current && input.recipientId !== current.recipientId) {
      throw new VaultConstraintError(
        "已开始的草稿不能改寄给另一位收信人。",
      );
    }
    if (input.id && !isSafeId(input.id)) {
      throw new VaultValidationError("草稿编号不是有效格式。");
    }
    const recipient = await this.getRecipient(input.recipientId);
    if (!recipient) throw new VaultNotFoundError("请选择一位仍在信箱里的收信人。");
    const timestamp = now();
    const next: Letter = {
      id: current?.id ?? input.id ?? makeId("letter"),
      recipientId: input.recipientId,
      mode: input.mode,
      body: input.body,
      strokes: input.strokes,
      canvasAspect: input.canvasAspect,
      ...(cleanOptionalTitle(input.title)
        ? { title: cleanOptionalTitle(input.title) }
        : {}),
      state: "draft",
      revision: (current?.revision ?? 0) + 1,
      createdAt: current?.createdAt ?? timestamp,
      updatedAt: timestamp,
    };
    assertLetter(next);

    const record = await encryptRecord(
      this.#key(),
      "draft",
      "draft",
      next.revision,
      next,
    );
    const expected =
      expectedRevision === undefined
        ? (current?.revision ?? null)
        : expectedRevision;
    try {
      await compareAndSwapDraftForRecipient(
        record,
        expected,
        this.#expectedGeneration,
        recipientStorageKey(input.recipientId),
      );
      return next;
    } catch (error) {
      translateDatabaseError(error);
    }
  }

  /**
   * Explicitly moves the sole draft to another recipient, but only while the
   * draft contains no typed text, pen strokes, or title. The revision check and
   * recipient-existence check are repeated by the atomic database write.
   */
  async reassignEmptyDraft(
    targetRecipientId: string,
    expectedRevision: number,
  ): Promise<Letter> {
    if (!isSafeId(targetRecipientId)) {
      throw new VaultValidationError("收信人编号无效。");
    }
    const current = await this.getDraft();
    if (!current) throw new VaultNotFoundError("还没有可以更换收信人的草稿。");
    if (current.revision !== expectedRevision) {
      throw new VaultConflictError("草稿已经改变，请确认最新内容后再试。");
    }
    if (hasLetterContent(current) || Boolean(current.title?.trim())) {
      throw new VaultConstraintError(
        "这封草稿已经有内容，不能改寄给另一位收信人。",
      );
    }
    if (current.recipientId === targetRecipientId) return current;

    const recipient = await this.getRecipient(targetRecipientId);
    if (!recipient) throw new VaultNotFoundError("请选择一位仍在信箱里的收信人。");
    const next: Letter = {
      ...current,
      recipientId: targetRecipientId,
      revision: current.revision + 1,
      updatedAt: now(),
    };
    assertLetter(next);
    const record = await encryptRecord(
      this.#key(),
      "draft",
      "draft",
      next.revision,
      next,
    );
    try {
      await compareAndSwapDraftForRecipient(
        record,
        expectedRevision,
        this.#expectedGeneration,
        recipientStorageKey(targetRecipientId),
      );
      return next;
    } catch (error) {
      translateDatabaseError(error);
    }
  }

  /**
   * Atomically replaces the sole draft after the user has explicitly chosen
   * to discard it and start a new letter. This is deliberately separate from
   * ordinary autosave so a recipient change can never happen accidentally.
   */
  async replaceDraftWithEmpty(
    targetRecipientId: string,
    expectedRevision: number,
  ): Promise<Letter> {
    if (!isSafeId(targetRecipientId)) {
      throw new VaultValidationError("收信人编号无效。");
    }
    const current = await this.getDraft();
    if (!current) throw new VaultNotFoundError("还没有可以放弃的草稿。");
    if (current.revision !== expectedRevision) {
      throw new VaultConflictError("草稿已经改变，请确认最新内容后再试。");
    }
    const recipient = await this.getRecipient(targetRecipientId);
    if (!recipient) throw new VaultNotFoundError("请选择一位仍在信箱里的收信人。");

    const timestamp = now();
    const next: Letter = {
      id: makeId("letter"),
      recipientId: targetRecipientId,
      mode: "typed",
      body: "",
      strokes: [],
      canvasAspect: 1,
      state: "draft",
      revision: current.revision + 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    assertLetter(next);
    const record = await encryptRecord(
      this.#key(),
      "draft",
      "draft",
      next.revision,
      next,
    );
    try {
      await compareAndSwapDraftForRecipient(
        record,
        expectedRevision,
        this.#expectedGeneration,
        recipientStorageKey(targetRecipientId),
      );
      return next;
    } catch (error) {
      translateDatabaseError(error);
    }
  }

  async discardDraft(expectedRevision?: number): Promise<void> {
    const draft = await this.getDraft();
    if (!draft) return;
    try {
      await deleteEncryptedRecord("draft", this.#expectedGeneration, expectedRevision ?? draft.revision);
    } catch (error) {
      translateDatabaseError(error);
    }
  }

  async sealDraft(expectedRevision: number, title?: string): Promise<Letter> {
    const draft = await this.getDraft();
    if (!draft) throw new VaultNotFoundError("还没有可以封存的草稿。");
    if (draft.revision !== expectedRevision) {
      throw new VaultConflictError("草稿已经改变，请确认最新内容后再封好。");
    }
    if (!(await this.getRecipient(draft.recipientId))) {
      throw new VaultConstraintError("这封信的收信人已经不存在。");
    }
    assertHasLetterContent(draft);
    const timestamp = now();
    const cleanTitle = cleanOptionalTitle(title ?? draft.title);
    const sealed: Letter = {
      ...draft,
      ...(cleanTitle ? { title: cleanTitle } : {}),
      state: "sealed",
      revision: draft.revision + 1,
      updatedAt: timestamp,
      sealedAt: timestamp,
    };
    if (!cleanTitle) delete sealed.title;
    assertLetter(sealed);
    const record = await encryptRecord(
      this.#key(),
      "letter",
      letterStorageKey(sealed.id),
      sealed.revision,
      sealed,
    );
    try {
      await sealDraftRecord(
        expectedRevision,
        record,
        this.#expectedGeneration,
        recipientStorageKey(draft.recipientId),
      );
      return sealed;
    } catch (error) {
      translateDatabaseError(error);
    }
  }

  async listLetters(recipientId?: string): Promise<Letter[]> {
    if (recipientId !== undefined && !isSafeId(recipientId)) {
      throw new VaultValidationError("收信人编号无效。");
    }
    const key = this.#key();
    const records = await readAllEncryptedRecords("letter");
    const letters = await Promise.all(
      records.map(async (record) => {
        const letter = await decryptRecord<unknown>(key, record);
        assertLetter(letter);
        if (
          letter.state !== "sealed" ||
          letter.revision !== record.revision ||
          record.storageKey !== letterStorageKey(letter.id)
        ) {
          throw new VaultError("CORRUPT_DATA", "有一封信的状态或版本不一致。");
        }
        return letter;
      }),
    );
    return letters
      .filter((letter) => !recipientId || letter.recipientId === recipientId)
      .sort((left, right) =>
        (right.sealedAt ?? "").localeCompare(left.sealedAt ?? ""),
      );
  }

  async getLetter(id: string): Promise<Letter | null> {
    if (!isSafeId(id)) throw new VaultValidationError("信件编号无效。");
    const record = await readEncryptedRecord(letterStorageKey(id));
    if (!record) return null;
    const letter = await decryptRecord<unknown>(this.#key(), record);
    assertLetter(letter);
    if (
      letter.id !== id ||
      letter.state !== "sealed" ||
      letter.revision !== record.revision
    ) {
      throw new VaultError("CORRUPT_DATA", "这封信的状态或版本不一致。");
    }
    return letter;
  }

  /** Sealed letters have no update API; permanent deletion is the only mutation. */
  async deleteLetter(id: string): Promise<void> {
    const letter = await this.getLetter(id);
    if (!letter) throw new VaultNotFoundError("这封信已经不存在。");
    try {
      await deleteEncryptedRecord(letterStorageKey(id), this.#expectedGeneration, letter.revision);
    } catch (error) {
      translateDatabaseError(error);
    }
  }

  async enablePassphrase(newPassphrase: string): Promise<void> {
    this.#key();
    const { config, deviceKey } = await readKeyMaterialSnapshot();
    if (!config) throw new VaultError("NOT_INITIALIZED", "此设备上还没有远方信箱。");
    if (config.keyMode !== "device") {
      throw new VaultConstraintError("远方信箱已经设置了密码。");
    }
    const extractableKey = await unwrapConfiguredKey(
      config,
      deviceKey,
      undefined,
      true,
    );
    const nextConfig = await rewrapWithPassphrase(config, extractableKey, newPassphrase, this.#expectedGeneration);
    this.#expectedGeneration = configGeneration(nextConfig);
  }

  async changePassphrase(
    currentPassphrase: string,
    newPassphrase: string,
  ): Promise<void> {
    this.#key();
    const { config, deviceKey } = await readKeyMaterialSnapshot();
    if (!config) throw new VaultError("NOT_INITIALIZED", "此设备上还没有远方信箱。");
    if (config.keyMode !== "passphrase") {
      throw new VaultConstraintError("远方信箱目前没有设置密码。");
    }
    const extractableKey = await unwrapConfiguredKey(
      config,
      deviceKey,
      currentPassphrase,
      true,
    );
    const nextConfig = await rewrapWithPassphrase(config, extractableKey, newPassphrase, this.#expectedGeneration);
    this.#expectedGeneration = configGeneration(nextConfig);
  }

  async disablePassphrase(currentPassphrase: string): Promise<void> {
    this.#key();
    const { config, deviceKey } = await readKeyMaterialSnapshot();
    if (!config) throw new VaultError("NOT_INITIALIZED", "此设备上还没有远方信箱。");
    if (config.keyMode !== "passphrase") {
      throw new VaultConstraintError("远方信箱目前没有设置密码。");
    }
    const extractableKey = await unwrapConfiguredKey(
      config,
      deviceKey,
      currentPassphrase,
      true,
    );
    const nextConfig = await rewrapForDevice(config, extractableKey, this.#expectedGeneration);
    this.#expectedGeneration = configGeneration(nextConfig);
  }

  async exportBackup(backupPassword: string): Promise<string> {
    assertPassphrase(backupPassword, "备份密码", MIN_NEW_PASSPHRASE_LENGTH);
    const key = this.#key();
    const records = await readAllEncryptedRecords();
    const recipients: Recipient[] = [];
    const letters: Letter[] = [];
    let draft: Letter | null = null;

    for (const record of records) {
      const value = await decryptRecord<unknown>(key, record);
      if (record.kind === "recipient") {
        assertRecipient(value);
        recipients.push(value);
      } else {
        assertLetter(value);
        if (record.kind === "draft") {
          if (draft) throw new VaultError("CORRUPT_DATA", "信箱中出现了多份草稿。");
          if (value.state !== "draft") {
            throw new VaultError("CORRUPT_DATA", "草稿的状态不一致。");
          }
          draft = value;
        } else {
          if (value.state !== "sealed") {
            throw new VaultError("CORRUPT_DATA", "已封存信件的状态不一致。");
          }
          letters.push(value);
        }
      }
    }

    const payload: BackupPayload = {
      format: "letters-to-faraway-vault",
      version: 1,
      exportedAt: now(),
      recipients,
      letters,
      draft,
    };
    // Run the same referential checks used by import before producing a backup.
    validateBackupPayload(payload);
    const salt = randomBytes(KDF_SALT_BYTES);
    const backupKey = await deriveBackupKey(backupPassword, salt);
    const file: BackupFile = {
      format: "letters-to-faraway-encrypted-backup",
      version: 1,
      kdf: {
        name: "PBKDF2",
        hash: "SHA-256",
        iterations: PBKDF2_ITERATIONS,
        salt: bytesToBase64(salt),
      },
      cipher: await encryptJson(payload, backupKey, BACKUP_AAD),
    };
    return JSON.stringify(file);
  }

  /**
   * Decrypts and validates the entire backup before touching current content,
   * then replaces all encrypted records in one IndexedDB transaction.
   */
  async importBackup(
    serialized: string,
    backupPassword: string,
    options?: BackupImportOptions,
  ): Promise<BackupImportSummary> {
    const key = this.#key();
    const payload = await decryptBackup(serialized, backupPassword);
    const previousGeneration = this.#expectedGeneration;
    const reservedGeneration = makeRestoreGeneration();
    try {
      await rotateVaultGeneration(previousGeneration, reservedGeneration);
      this.#expectedGeneration = reservedGeneration;
    } catch (error) {
      translateDatabaseError(error);
    }
    await notifyInvalidation(options, "reserved");

    try {
      const records = await encryptBackupPayloadRecords(payload, key);
      const nextGeneration = makeGeneration();
      await replaceAllEncryptedRecords(
        records,
        reservedGeneration,
        nextGeneration,
      );
      this.#expectedGeneration = nextGeneration;
      await notifyInvalidation(options, "settled");
      return summarizeBackup(payload);
    } catch (error) {
      // The generation reservation changed no content. Roll it forward to a
      // normal generation so the current mailbox remains usable after any
      // preparation/commit failure. If rollback itself fails, this session is
      // no longer authoritative and must be closed.
      const rollbackGeneration = makeGeneration();
      try {
        await rotateVaultGeneration(reservedGeneration, rollbackGeneration);
        this.#expectedGeneration = rollbackGeneration;
        await notifyInvalidation(options, "settled");
      } catch (rollbackError) {
        this.lock();
        translateDatabaseError(rollbackError);
      }
      translateDatabaseError(error);
    }
  }

  async reset(): Promise<void> {
    this.#key();
    try {
      await clearVaultForGeneration(this.#expectedGeneration);
    } catch (error) {
      translateDatabaseError(error);
    }
    this.lock();
  }
}
