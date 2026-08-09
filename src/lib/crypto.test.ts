import { describe, expect, it } from "vitest";
import {
  PBKDF2_ITERATIONS,
  VaultCryptoError,
  base64ToBytes,
  bytesToBase64,
  decryptBytes,
  decryptJson,
  deriveWrappingKey,
  encryptJson,
  generateDataEncryptionKey,
  generateDeviceWrappingKey,
  randomBytes,
  unwrapDataEncryptionKey,
  wrapDataEncryptionKey,
} from "./crypto";

describe("vault crypto primitives", () => {
  it("encrypts JSON and authenticates its record identity", async () => {
    const key = await generateDataEncryptionKey();
    const envelope = await encryptJson(
      { body: "一直想说的话", strokes: [] },
      key,
      "letter:one:revision:1",
    );

    await expect(
      decryptJson(envelope, key, "letter:one:revision:1"),
    ).resolves.toEqual({ body: "一直想说的话", strokes: [] });
    await expect(
      decryptJson(envelope, key, "letter:one:revision:2"),
    ).rejects.toMatchObject({ code: "DECRYPT_FAILED" });
  });

  it("wraps the DEK with a non-extractable device key", async () => {
    const dataKey = await generateDataEncryptionKey(true);
    const deviceKey = await generateDeviceWrappingKey();
    expect(deviceKey.extractable).toBe(false);

    const wrapped = await wrapDataEncryptionKey(dataKey, deviceKey);
    const unwrapped = await unwrapDataEncryptionKey(wrapped, deviceKey);
    expect(unwrapped.extractable).toBe(false);

    const envelope = await encryptJson({ private: true }, unwrapped);
    await expect(decryptJson(envelope, unwrapped)).resolves.toEqual({
      private: true,
    });
  });

  it("rejects the wrong passphrase-derived wrapping key", async () => {
    const salt = randomBytes(16);
    // Low iteration count keeps this primitive-focused test fast. Production
    // key derivation is fixed at PBKDF2_ITERATIONS below.
    const correctKey = await deriveWrappingKey("correct horse", salt, 1_000);
    const wrongKey = await deriveWrappingKey("wrong battery", salt, 1_000);
    const dataKey = await generateDataEncryptionKey(true);
    const wrapped = await wrapDataEncryptionKey(dataKey, correctKey);

    await expect(unwrapDataEncryptionKey(wrapped, wrongKey)).rejects.toBeInstanceOf(
      VaultCryptoError,
    );
    expect(PBKDF2_ITERATIONS).toBe(600_000);
  });

  it("rejects non-canonical base64 and invalid AES-GCM envelope lengths", async () => {
    expect(() => base64ToBytes("not base64")) .toThrow(VaultCryptoError);
    expect(() => base64ToBytes("YQ")) .toThrow(VaultCryptoError);
    expect(bytesToBase64(base64ToBytes("YQ=="))).toBe("YQ==");

    const key = await generateDataEncryptionKey();
    await expect(decryptBytes({
      version: 1,
      algorithm: "AES-GCM",
      iv: bytesToBase64(new Uint8Array(11)),
      ciphertext: bytesToBase64(new Uint8Array(16)),
    }, key)).rejects.toMatchObject({ code: "INVALID_ENCODING" });
  });
});
