const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

export type WebCryptoBytes = Uint8Array<ArrayBuffer>;

export const PBKDF2_ITERATIONS = 600_000;
export const AES_KEY_LENGTH = 256;
export const GCM_IV_BYTES = 12;
export const KDF_SALT_BYTES = 16;

export interface CipherEnvelope {
  version: 1;
  algorithm: "AES-GCM";
  iv: string;
  ciphertext: string;
}

export class VaultCryptoError extends Error {
  readonly code:
    | "CRYPTO_UNAVAILABLE"
    | "ENCRYPT_FAILED"
    | "DECRYPT_FAILED"
    | "WRAP_FAILED"
    | "UNWRAP_FAILED"
    | "INVALID_ENCODING";

  constructor(
    code: VaultCryptoError["code"],
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "VaultCryptoError";
    this.code = code;
  }
}

function copyBufferSource(value: BufferSource): WebCryptoBytes {
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(
      value.buffer,
      value.byteOffset,
      value.byteLength,
    ).slice() as WebCryptoBytes;
  }
  return new Uint8Array(value).slice() as WebCryptoBytes;
}

function subtle(): SubtleCrypto {
  const api = globalThis.crypto?.subtle;
  if (!api) {
    throw new VaultCryptoError(
      "CRYPTO_UNAVAILABLE",
      "当前浏览器不支持安全加密，无法打开远方信箱。",
    );
  }
  return api;
}

export function utf8(value: string): WebCryptoBytes {
  return encoder.encode(value) as WebCryptoBytes;
}

export function decodeUtf8(value: BufferSource): string {
  try {
    return decoder.decode(copyBufferSource(value));
  } catch (cause) {
    throw new VaultCryptoError(
      "INVALID_ENCODING",
      "加密内容使用了无法识别的文字编码。",
      { cause },
    );
  }
}

export function randomBytes(length: number): WebCryptoBytes {
  if (!Number.isSafeInteger(length) || length < 1) {
    throw new TypeError("Random byte length must be a positive integer.");
  }
  const api = globalThis.crypto;
  if (!api) {
    throw new VaultCryptoError(
      "CRYPTO_UNAVAILABLE",
      "当前浏览器不支持安全随机数，无法创建远方信箱。",
    );
  }
  return api.getRandomValues(new Uint8Array(length));
}

export function bytesToBase64(value: BufferSource): string {
  const bytes = copyBufferSource(value);
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    for (let index = 0; index < chunk.length; index += 1) {
      binary += String.fromCharCode(chunk[index]);
    }
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): WebCryptoBytes {
  try {
    if (
      typeof value !== "string" ||
      value.length === 0 ||
      value.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)
    ) {
      throw new TypeError("Invalid canonical base64.");
    }
    const binary = atob(value);
    const bytes: WebCryptoBytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  } catch (cause) {
    throw new VaultCryptoError(
      "INVALID_ENCODING",
      "加密内容不是有效的数据格式。",
      { cause },
    );
  }
}

export async function generateDataEncryptionKey(
  extractable = false,
): Promise<CryptoKey> {
  return subtle().generateKey(
    { name: "AES-GCM", length: AES_KEY_LENGTH },
    extractable,
    ["encrypt", "decrypt"],
  );
}

export async function generateDeviceWrappingKey(): Promise<CryptoKey> {
  return subtle().generateKey(
    { name: "AES-KW", length: AES_KEY_LENGTH },
    false,
    ["wrapKey", "unwrapKey"],
  );
}

export async function deriveWrappingKey(
  password: string,
  salt: BufferSource,
  iterations = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  const material = await subtle().importKey(
    "raw",
    utf8(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return subtle().deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations,
    },
    material,
    { name: "AES-KW", length: AES_KEY_LENGTH },
    false,
    ["wrapKey", "unwrapKey"],
  );
}

export async function deriveBackupKey(
  password: string,
  salt: BufferSource,
  iterations = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  const material = await subtle().importKey(
    "raw",
    utf8(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return subtle().deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations,
    },
    material,
    { name: "AES-GCM", length: AES_KEY_LENGTH },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function wrapDataEncryptionKey(
  dataKey: CryptoKey,
  wrappingKey: CryptoKey,
): Promise<string> {
  try {
    const wrapped = await subtle().wrapKey(
      "raw",
      dataKey,
      wrappingKey,
      "AES-KW",
    );
    return bytesToBase64(wrapped);
  } catch (cause) {
    throw new VaultCryptoError(
      "WRAP_FAILED",
      "无法安全保存信箱密钥。",
      { cause },
    );
  }
}

export async function unwrapDataEncryptionKey(
  wrappedKey: string,
  wrappingKey: CryptoKey,
  extractable = false,
): Promise<CryptoKey> {
  try {
    return await subtle().unwrapKey(
      "raw",
      base64ToBytes(wrappedKey),
      wrappingKey,
      "AES-KW",
      { name: "AES-GCM", length: AES_KEY_LENGTH },
      extractable,
      ["encrypt", "decrypt"],
    );
  } catch (cause) {
    throw new VaultCryptoError(
      "UNWRAP_FAILED",
      "密码不正确，或信箱密钥已经损坏。",
      { cause },
    );
  }
}

export async function encryptBytes(
  plaintext: BufferSource,
  key: CryptoKey,
  additionalData?: BufferSource,
): Promise<CipherEnvelope> {
  const iv = randomBytes(GCM_IV_BYTES);
  try {
    const ciphertext = await subtle().encrypt(
      {
        name: "AES-GCM",
        iv,
        ...(additionalData ? { additionalData } : {}),
      },
      key,
      plaintext,
    );
    return {
      version: 1,
      algorithm: "AES-GCM",
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(ciphertext),
    };
  } catch (cause) {
    throw new VaultCryptoError(
      "ENCRYPT_FAILED",
      "无法加密这份内容，请稍后再试。",
      { cause },
    );
  }
}

export async function decryptBytes(
  envelope: CipherEnvelope,
  key: CryptoKey,
  additionalData?: BufferSource,
): Promise<WebCryptoBytes> {
  if (
    envelope.version !== 1 ||
    envelope.algorithm !== "AES-GCM" ||
    typeof envelope.iv !== "string" ||
    typeof envelope.ciphertext !== "string"
  ) {
    throw new VaultCryptoError(
      "INVALID_ENCODING",
      "这份加密内容来自无法识别的版本。",
    );
  }
  try {
    const iv = base64ToBytes(envelope.iv);
    const ciphertext = base64ToBytes(envelope.ciphertext);
    if (iv.byteLength !== GCM_IV_BYTES || ciphertext.byteLength < 16) {
      throw new VaultCryptoError(
        "INVALID_ENCODING",
        "这份加密内容的长度不是有效格式。",
      );
    }
    const plaintext = await subtle().decrypt(
      {
        name: "AES-GCM",
        iv,
        ...(additionalData ? { additionalData } : {}),
      },
      key,
      ciphertext,
    );
    return new Uint8Array(plaintext);
  } catch (cause) {
    if (cause instanceof VaultCryptoError) throw cause;
    throw new VaultCryptoError(
      "DECRYPT_FAILED",
      "无法解密这份内容。密码可能不正确，或内容已经损坏。",
      { cause },
    );
  }
}

export async function encryptJson(
  value: unknown,
  key: CryptoKey,
  additionalData?: string,
): Promise<CipherEnvelope> {
  return encryptBytes(
    utf8(JSON.stringify(value)),
    key,
    additionalData ? utf8(additionalData) : undefined,
  );
}

export async function decryptJson<T>(
  envelope: CipherEnvelope,
  key: CryptoKey,
  additionalData?: string,
): Promise<T> {
  const bytes = await decryptBytes(
    envelope,
    key,
    additionalData ? utf8(additionalData) : undefined,
  );
  try {
    return JSON.parse(decodeUtf8(bytes)) as T;
  } catch (cause) {
    if (cause instanceof VaultCryptoError) throw cause;
    throw new VaultCryptoError(
      "INVALID_ENCODING",
      "解密后的内容不是有效的数据格式。",
      { cause },
    );
  }
}
