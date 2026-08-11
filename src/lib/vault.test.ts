import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { base64ToBytes, bytesToBase64 } from './crypto'
import { readAllEncryptedRecords, readKeyMaterialSnapshot } from './db'
import {
  cancelInterruptedRestore,
  getVaultStatus,
  hasLetterContent,
  inspectBackup,
  openVault,
  recoverVaultFromBackup,
  resetVault,
  type VaultSession,
} from './vault'

const TEST_PASSPHRASE = 'correct horse battery staple'
const NEW_TEST_PASSPHRASE = 'a different private passphrase'

async function clearVault() {
  try {
    await resetVault()
  } catch {
    // Deleting a database that has not been created is already a clean state.
  }
}

async function createLetter(session: VaultSession) {
  const recipient = await session.createRecipient('Aster')
  const draft = await session.saveDraft({
    recipientId: recipient.id,
    mode: 'typed',
    body: 'A sentence that must only appear after decryption.',
    strokes: [],
    canvasAspect: 1,
  }, null)
  const sealed = await session.sealDraft(draft.revision, 'Still with me')
  return { recipient, sealed }
}

async function readRawVaultSnapshot() {
  const [{ config }, records] = await Promise.all([
    readKeyMaterialSnapshot(),
    readAllEncryptedRecords(),
  ])
  return { config, records }
}

function readRawEncryptedRecords(): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('letters-to-faraway-vault', 1)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      const transaction = database.transaction('records', 'readonly')
      const records = transaction.objectStore('records').getAll()
      records.onerror = () => reject(records.error)
      records.onsuccess = () => resolve(records.result)
      transaction.oncomplete = () => database.close()
    }
  })
}

function corruptWrappedKey(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('letters-to-faraway-vault', 1)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      const transaction = database.transaction('meta', 'readwrite')
      const store = transaction.objectStore('meta')
      const get = store.get('config')
      get.onerror = () => reject(get.error)
      get.onsuccess = () => store.put({ ...get.result, wrappedDek: 'AAAA' })
      transaction.oncomplete = () => { database.close(); resolve() }
      transaction.onerror = () => { database.close(); reject(transaction.error) }
    }
  })
}

describe('encrypted vault integration', () => {
  beforeEach(clearVault)
  afterEach(clearVault)

  it('creates, seals and deletes letters while storing no plaintext records', async () => {
    const session = await openVault()
    const { recipient, sealed } = await createLetter(session)

    expect(await getVaultStatus()).toEqual({
      initialized: true,
      keyMode: 'device',
      requiresPassphrase: false,
    })
    expect(await session.getDraft()).toBeNull()
    expect(await session.listRecipients()).toEqual([recipient])
    expect(await session.listLetters()).toEqual([sealed])

    const rawRecords = JSON.stringify(await readRawEncryptedRecords())
    expect(rawRecords).not.toContain('Aster')
    expect(rawRecords).not.toContain('Still with me')
    expect(rawRecords).not.toContain('must only appear after decryption')

    await session.deleteLetter(sealed.id)
    expect(await session.listLetters()).toEqual([])
    await session.deleteRecipient(recipient.id, recipient.revision)
    expect(await session.listRecipients()).toEqual([])
  })

  it('rejects stale draft writes from another session', async () => {
    const first = await openVault()
    const recipient = await first.createRecipient('Aster')
    const initial = await first.saveDraft({
      recipientId: recipient.id,
      mode: 'typed',
      body: 'first revision',
      strokes: [],
      canvasAspect: 1,
    }, null)
    const second = await openVault()

    await first.saveDraft({
      id: initial.id,
      recipientId: recipient.id,
      mode: 'typed',
      body: 'newer revision',
      strokes: [],
      canvasAspect: 1,
    }, initial.revision)

    await expect(second.saveDraft({
      id: initial.id,
      recipientId: recipient.id,
      mode: 'typed',
      body: 'stale revision',
      strokes: [],
      canvasAspect: 1,
    }, initial.revision)).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('never lets ordinary draft saving change the bound recipient', async () => {
    const session = await openVault()
    const firstRecipient = await session.createRecipient('Aster')
    const secondRecipient = await session.createRecipient('Birch')
    const draft = await session.saveDraft({
      recipientId: firstRecipient.id,
      mode: 'typed',
      body: 'This fictional sentence must stay addressed to Aster.',
      strokes: [],
      canvasAspect: 1,
    }, null)

    await expect(session.saveDraft({
      id: draft.id,
      recipientId: secondRecipient.id,
      mode: draft.mode,
      body: draft.body,
      strokes: draft.strokes,
      canvasAspect: draft.canvasAspect,
    }, draft.revision)).rejects.toMatchObject({ code: 'CONSTRAINT_FAILED' })

    await expect(session.reassignEmptyDraft(secondRecipient.id, draft.revision))
      .rejects.toMatchObject({ code: 'CONSTRAINT_FAILED' })
    expect(await session.getDraft()).toEqual(draft)
  })

  it('reassigns only an explicitly selected empty draft with strict revision checks', async () => {
    const session = await openVault()
    const firstRecipient = await session.createRecipient('Aster')
    const secondRecipient = await session.createRecipient('Birch')
    const empty = await session.saveDraft({
      recipientId: firstRecipient.id,
      mode: 'handwritten',
      body: '   ',
      strokes: [{ points: [] }],
      canvasAspect: 1.4,
    }, null)

    await expect(session.saveDraft({
      id: empty.id,
      recipientId: secondRecipient.id,
      mode: empty.mode,
      body: empty.body,
      strokes: empty.strokes,
      canvasAspect: empty.canvasAspect,
    }, empty.revision)).rejects.toMatchObject({ code: 'CONSTRAINT_FAILED' })

    const moved = await session.reassignEmptyDraft(secondRecipient.id, empty.revision)
    expect(moved).toMatchObject({
      id: empty.id,
      recipientId: secondRecipient.id,
      revision: empty.revision + 1,
      createdAt: empty.createdAt,
      body: empty.body,
      strokes: empty.strokes,
      canvasAspect: empty.canvasAspect,
    })
    await expect(session.reassignEmptyDraft(firstRecipient.id, empty.revision))
      .rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await session.getDraft()).toEqual(moved)
  })

  it('atomically replaces a confirmed draft with a new empty draft', async () => {
    const session = await openVault()
    const firstRecipient = await session.createRecipient('Aster')
    const secondRecipient = await session.createRecipient('Birch')
    const original = await session.saveDraft({
      recipientId: firstRecipient.id,
      mode: 'typed',
      body: 'This synthetic draft will be explicitly discarded.',
      strokes: [],
      canvasAspect: 1,
    }, null)

    const replacement = await session.replaceDraftWithEmpty(secondRecipient.id, original.revision)
    expect(replacement).toMatchObject({
      recipientId: secondRecipient.id,
      mode: 'typed',
      body: '',
      strokes: [],
      canvasAspect: 1,
      revision: original.revision + 1,
      state: 'draft',
    })
    expect(replacement.id).not.toBe(original.id)
    expect(replacement.createdAt >= original.createdAt).toBe(true)
    expect(await session.getDraft()).toEqual(replacement)
  })

  it('keeps the original draft when confirmed replacement is stale or invalid', async () => {
    const session = await openVault()
    const recipient = await session.createRecipient('Aster')
    const original = await session.saveDraft({
      recipientId: recipient.id,
      mode: 'typed',
      body: 'This synthetic draft must remain intact.',
      strokes: [],
      canvasAspect: 1,
    }, null)

    await expect(session.replaceDraftWithEmpty(recipient.id, original.revision - 1))
      .rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(session.replaceDraftWithEmpty('recipient-missing', original.revision))
      .rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await session.getDraft()).toEqual(original)
  })

  it('rejects every write from sessions opened before a key change or reset', async () => {
    const current = await openVault()
    const staleBeforeKeyChange = await openVault()
    await current.enablePassphrase(TEST_PASSPHRASE)

    await expect(staleBeforeKeyChange.createRecipient('Must not be written'))
      .rejects.toMatchObject({ code: 'CONFLICT' })

    const staleBeforeReset = await openVault({ passphrase: TEST_PASSPHRASE })
    await resetVault()
    await openVault()

    await expect(staleBeforeReset.createRecipient('Must not survive reset'))
      .rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('rejects a stale session reset and preserves the newer vault generation', async () => {
    const current = await openVault()
    const { recipient, sealed } = await createLetter(current)
    const stale = await openVault()

    await current.enablePassphrase(TEST_PASSPHRASE)

    await expect(stale.reset()).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(stale.locked).toBe(false)
    expect(await getVaultStatus()).toMatchObject({
      initialized: true,
      keyMode: 'passphrase',
      requiresPassphrase: true,
    })

    const reopened = await openVault({ passphrase: TEST_PASSPHRASE })
    expect((await reopened.getRecipient(recipient.id))?.displayName).toBe(recipient.displayName)
    expect((await reopened.getLetter(sealed.id))?.body).toBe(sealed.body)
  })

  it('atomically clears the current generation and locks the resetting session', async () => {
    const session = await openVault()
    await createLetter(session)

    await session.reset()

    expect(session.locked).toBe(true)
    expect(await getVaultStatus()).toEqual({
      initialized: false,
      keyMode: null,
      requiresPassphrase: false,
    })
    const replacement = await openVault()
    expect(await replacement.listRecipients()).toEqual([])
    expect(await replacement.listLetters()).toEqual([])
  })

  it('treats typed text and handwriting as one letter regardless of the active tab', async () => {
    const session = await openVault()
    const recipient = await session.createRecipient('Aster')
    const handwrittenDraft = await session.saveDraft({
      recipientId: recipient.id,
      mode: 'typed',
      body: '',
      strokes: [{ points: [{ x: 0.2, y: 0.3, pressure: 0.5, t: 1 }] }],
      canvasAspect: 1,
    }, null)
    expect(hasLetterContent(handwrittenDraft)).toBe(true)
    await expect(session.sealDraft(handwrittenDraft.revision)).resolves.toMatchObject({ state: 'sealed' })

    const typedDraft = await session.saveDraft({
      recipientId: recipient.id,
      mode: 'handwritten',
      body: 'The typed page still belongs to this letter.',
      strokes: [],
      canvasAspect: 1,
    }, null)
    expect(hasLetterContent(typedDraft)).toBe(true)
    await expect(session.sealDraft(typedDraft.revision)).resolves.toMatchObject({ state: 'sealed' })
  })

  it('locks, changes and removes a passphrase without re-encrypting letters', async () => {
    const session = await openVault()
    const { sealed } = await createLetter(session)
    const recordsBefore = JSON.stringify(await readRawEncryptedRecords())

    await session.enablePassphrase(TEST_PASSPHRASE)
    expect(await getVaultStatus()).toMatchObject({
      keyMode: 'passphrase',
      requiresPassphrase: true,
    })
    session.lock()

    await expect(openVault({ createIfMissing: false })).rejects.toMatchObject({ code: 'LOCKED' })
    await expect(openVault({ passphrase: 'definitely incorrect' })).rejects.toMatchObject({ code: 'INVALID_PASSPHRASE' })

    const unlocked = await openVault({ passphrase: TEST_PASSPHRASE })
    expect((await unlocked.getLetter(sealed.id))?.body).toContain('only appear after decryption')

    await unlocked.changePassphrase(TEST_PASSPHRASE, NEW_TEST_PASSPHRASE)
    unlocked.lock()
    await expect(openVault({ passphrase: TEST_PASSPHRASE })).rejects.toMatchObject({ code: 'INVALID_PASSPHRASE' })

    const changed = await openVault({ passphrase: NEW_TEST_PASSPHRASE })
    await changed.disablePassphrase(NEW_TEST_PASSPHRASE)
    expect(JSON.stringify(await readRawEncryptedRecords())).toBe(recordsBefore)
    changed.lock()
    expect(await getVaultStatus()).toMatchObject({ keyMode: 'device', requiresPassphrase: false })
    expect((await (await openVault()).getLetter(sealed.id))?.title).toBe('Still with me')
  })

  it('exports an opaque backup and restores it only after full authentication', async () => {
    const source = await openVault()
    const { recipient, sealed } = await createLetter(source)
    const serialized = await source.exportBackup(TEST_PASSPHRASE)
    const backup = JSON.parse(serialized) as {
      kdf: { salt: string }
      cipher: { iv: string; ciphertext: string }
    }

    expect(serialized).not.toContain(recipient.displayName)
    expect(serialized).not.toContain(sealed.body)
    expect(base64ToBytes(backup.kdf.salt)).toHaveLength(16)
    expect(base64ToBytes(backup.cipher.iv)).toHaveLength(12)
    await expect(source.importBackup(serialized, 'incorrect backup password')).rejects.toMatchObject({ code: 'BACKUP_INVALID' })

    const staleBeforeRestore = await openVault()
    const existing = await source.createRecipient('Keep this if import fails')
    const tampered = structuredClone(backup)
    const tamperedBytes = base64ToBytes(tampered.cipher.ciphertext)
    tamperedBytes[0] ^= 1
    tampered.cipher.ciphertext = bytesToBase64(tamperedBytes)
    await expect(source.importBackup(JSON.stringify(tampered), TEST_PASSPHRASE)).rejects.toMatchObject({ code: 'BACKUP_INVALID' })
    expect((await source.getRecipient(existing.id))?.displayName).toBe('Keep this if import fails')

    let invalidations = 0
    let staleWriteCode: unknown
    let pendingOpenCode: unknown
    await source.importBackup(serialized, TEST_PASSPHRASE, {
      onInvalidateOtherSessions: async () => {
        invalidations += 1
        if (invalidations !== 1) return
        try {
          await getVaultStatus()
        } catch (error) {
          pendingOpenCode = (error as { code?: unknown }).code
        }
        try {
          await staleBeforeRestore.createRecipient('Must be blocked during restore')
        } catch (error) {
          staleWriteCode = (error as { code?: unknown }).code
        }
      },
    })
    expect(pendingOpenCode).toBe('RESTORE_IN_PROGRESS')
    expect(staleWriteCode).toBe('CONFLICT')
    expect(invalidations).toBe(2)
    await expect(staleBeforeRestore.createRecipient('Must not overwrite restored data'))
      .rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await source.getRecipient(existing.id)).toBeNull()
    expect((await source.getLetter(sealed.id))?.body).toBe(sealed.body)
  })

  it('inspects a version-one backup without changing the current vault', async () => {
    const fixture = readFileSync(
      resolve(process.cwd(), 'tests/fixtures/v1-synthetic.jiyuan'),
      'utf8',
    ).trim()
    const session = await openVault()
    const localRecipient = await session.createRecipient('Keep this local recipient')
    const localDraft = await session.saveDraft({
      recipientId: localRecipient.id,
      mode: 'typed',
      body: 'This local fictional draft must not be replaced by inspection.',
      strokes: [],
      canvasAspect: 1,
    }, null)
    const before = await readRawVaultSnapshot()

    await expect(inspectBackup(fixture, 'synthetic-fixture-password-v1'))
      .resolves.toMatchObject({
        recipients: 1,
        sealedLetters: 1,
        hasDraft: false,
        exportedAt: '2026-08-09T00:00:00.000Z',
      })
    expect(await readRawVaultSnapshot()).toEqual(before)
    expect(await session.getDraft()).toEqual(localDraft)
  })

  it('leaves the current vault unchanged when backup inspection authentication fails', async () => {
    const fixture = readFileSync(
      resolve(process.cwd(), 'tests/fixtures/v1-synthetic.jiyuan'),
      'utf8',
    ).trim()
    const session = await openVault()
    const localRecipient = await session.createRecipient('Keep this local recipient')
    await session.saveDraft({
      recipientId: localRecipient.id,
      mode: 'typed',
      body: 'This local fictional draft must survive a wrong backup password.',
      strokes: [],
      canvasAspect: 1,
    }, null)
    const before = await readRawVaultSnapshot()

    await expect(inspectBackup(fixture, 'incorrect backup password'))
      .rejects.toMatchObject({ code: 'BACKUP_INVALID' })
    expect(await readRawVaultSnapshot()).toEqual(before)
  })

  it('strictly validates encrypted backup metadata before key derivation', async () => {
    const session = await openVault()
    await createLetter(session)
    const serialized = await session.exportBackup(TEST_PASSPHRASE)
    const backup = JSON.parse(serialized)

    await expect(session.importBackup(JSON.stringify({ ...backup, unexpected: true }), TEST_PASSPHRASE))
      .rejects.toMatchObject({ code: 'BACKUP_INVALID' })

    const shortSalt = structuredClone(backup)
    shortSalt.kdf.salt = bytesToBase64(new Uint8Array(15))
    await expect(session.importBackup(JSON.stringify(shortSalt), TEST_PASSPHRASE))
      .rejects.toMatchObject({ code: 'BACKUP_INVALID' })

    const shortIv = structuredClone(backup)
    shortIv.cipher.iv = bytesToBase64(new Uint8Array(11))
    await expect(session.importBackup(JSON.stringify(shortIv), TEST_PASSPHRASE))
      .rejects.toMatchObject({ code: 'BACKUP_INVALID' })
  })

  it('cancels an interrupted restore without replacing existing records', async () => {
    const session = await openVault()
    const { sealed } = await createLetter(session)
    const serialized = await session.exportBackup(TEST_PASSPHRASE)
    const existing = await session.createRecipient('Keep the current mailbox')
    let markerWasCancelled = false

    await expect(session.importBackup(serialized, TEST_PASSPHRASE, {
      onInvalidateOtherSessions: async (phase) => {
        if (phase === 'reserved') markerWasCancelled = await cancelInterruptedRestore()
      },
    })).rejects.toMatchObject({ code: 'CONFLICT' })

    expect(markerWasCancelled).toBe(true)
    await expect(cancelInterruptedRestore()).resolves.toBe(false)
    const reopened = await openVault()
    expect((await reopened.getRecipient(existing.id))?.displayName).toBe(existing.displayName)
    expect((await reopened.getLetter(sealed.id))?.body).toBe(sealed.body)
  })

  it('verifies a backup before replacing an unreadable local vault', async () => {
    const session = await openVault()
    const { sealed } = await createLetter(session)
    const serialized = await session.exportBackup(TEST_PASSPHRASE)
    await corruptWrappedKey()

    await expect(getVaultStatus()).rejects.toMatchObject({ code: 'CORRUPT_DATA' })
    await expect(recoverVaultFromBackup(serialized, 'wrong password'))
      .rejects.toMatchObject({ code: 'BACKUP_INVALID' })
    await expect(getVaultStatus()).rejects.toMatchObject({ code: 'CORRUPT_DATA' })

    const recovered = await recoverVaultFromBackup(serialized, TEST_PASSPHRASE)
    expect(recovered.summary.sealedLetters).toBe(1)
    expect((await recovered.session.getLetter(sealed.id))?.body).toBe(sealed.body)
    await expect(session.createRecipient('Must not write through the recovered vault'))
      .rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('keeps the published version-one backup fixture readable', async () => {
    const fixture = readFileSync(
      resolve(process.cwd(), 'tests/fixtures/v1-synthetic.jiyuan'),
      'utf8',
    ).trim()
    const session = await openVault()
    const summary = await session.importBackup(fixture, 'synthetic-fixture-password-v1')

    expect(summary).toMatchObject({ recipients: 1, sealedLetters: 1, hasDraft: false })
    expect((await session.listLetters())[0]).toMatchObject({
      title: '[Synthetic] v1 fixture',
      body: '[Synthetic fixture] Version one compatibility letter.',
    })
  })
})
