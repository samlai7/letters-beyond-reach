import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { I18nProvider } from './i18n'
import { VaultError, type Letter, type Recipient, type VaultSession } from './lib/vault'

const vaultMocks = vi.hoisted(() => ({
  cancelInterruptedRestore: vi.fn(),
  getVaultStatus: vi.fn(),
  openVault: vi.fn(),
  recoverVaultFromBackup: vi.fn(),
  resetVault: vi.fn(),
}))

vi.mock('./lib/vault', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./lib/vault')>()
  return {
    ...actual,
    cancelInterruptedRestore: vaultMocks.cancelInterruptedRestore,
    getVaultStatus: vaultMocks.getVaultStatus,
    openVault: vaultMocks.openVault,
    recoverVaultFromBackup: vaultMocks.recoverVaultFromBackup,
    resetVault: vaultMocks.resetVault,
  }
})

function makeSession(options: {
  recipients?: Recipient[]
  letters?: Letter[]
  draft?: Letter | null
} = {}) {
  let locked = false
  const session = {
    get locked() { return locked },
    lock: vi.fn(() => { locked = true }),
    listRecipients: vi.fn(async () => options.recipients ?? []),
    listLetters: vi.fn(async () => options.letters ?? []),
    getDraft: vi.fn(async () => options.draft ?? null),
    saveDraft: vi.fn(),
    reassignEmptyDraft: vi.fn(),
    replaceDraftWithEmpty: vi.fn(),
    createRecipient: vi.fn(),
  }
  return session as unknown as VaultSession & typeof session
}

class TestBroadcastChannel {
  onmessage: ((event: MessageEvent) => void) | null = null
  postMessage() {}
  close() {}
}

function renderApp() {
  return render(<I18nProvider><App /></I18nProvider>)
}

describe('App lifecycle boundaries', () => {
  beforeEach(() => {
    vi.useRealTimers()
    window.localStorage.clear()
    window.history.replaceState({}, '', '/')
    Object.defineProperty(window.navigator, 'languages', { configurable: true, value: ['en-US'] })
    Object.defineProperty(window.navigator, 'language', { configurable: true, value: 'en-US' })
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    Object.defineProperty(window, 'scrollTo', { configurable: true, value: vi.fn() })
    Object.defineProperty(window, 'BroadcastChannel', {
      configurable: true,
      value: TestBroadcastChannel,
    })
    Object.defineProperty(globalThis, 'BroadcastChannel', {
      configurable: true,
      value: TestBroadcastChannel,
    })
    HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
    HTMLDialogElement.prototype.close = function close() { this.open = false }
    vaultMocks.cancelInterruptedRestore.mockResolvedValue(true)
    vaultMocks.recoverVaultFromBackup.mockReset()
    vaultMocks.resetVault.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('drops an unlock that finishes after the passphrase page became hidden', async () => {
    const session = makeSession()
    let resolveOpen!: (value: VaultSession) => void
    vaultMocks.getVaultStatus.mockResolvedValue({
      initialized: true,
      keyMode: 'passphrase',
      requiresPassphrase: true,
    })
    vaultMocks.openVault.mockReturnValue(new Promise<VaultSession>((resolve) => { resolveOpen = resolve }))

    renderApp()
    await screen.findByRole('heading', { name: 'Open your faraway mailbox' })
    fireEvent.change(screen.getByLabelText('Private passphrase'), {
      target: { value: 'synthetic private passphrase' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Open mailbox' }))

    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    fireEvent(document, new Event('visibilitychange'))
    await act(async () => { resolveOpen(session) })

    expect(session.lock).toHaveBeenCalledTimes(1)
    expect(session.listRecipients).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Open your faraway mailbox' })).toBeVisible()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open mailbox' })).toBeEnabled())
  })

  it('keeps revalidating after the restore grace period and leaves stale copy when settlement appears', async () => {
    vi.useFakeTimers()
    const session = makeSession()
    let restoring = true
    vaultMocks.getVaultStatus.mockImplementation(async () => {
      if (restoring) throw new VaultError('RESTORE_IN_PROGRESS', 'synthetic restore marker')
      return { initialized: true, keyMode: 'device', requiresPassphrase: false }
    })
    vaultMocks.openVault.mockResolvedValue(session)

    renderApp()
    await act(async () => { await Promise.resolve() })
    await act(async () => { await vi.advanceTimersByTimeAsync(300_000) })
    expect(screen.getByRole('heading', { name: 'A mailbox restore did not finish' })).toBeVisible()

    restoring = false
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
    expect(screen.getByRole('heading', {
      name: 'Some letters cannot arrive, but are still worth writing.',
    })).toBeVisible()
    expect(vaultMocks.getVaultStatus).toHaveBeenCalledTimes(303)
  })

  it('continues an unfinished letter without exposing its recipient or body on the home screen', async () => {
    const aster: Recipient = {
      id: 'recipient-aster-0001', displayName: 'Aster', revision: 1,
      createdAt: '2026-08-11T00:00:00.000Z', updatedAt: '2026-08-11T00:00:00.000Z',
    }
    const draft: Letter = {
      id: 'letter-draft-0001', recipientId: aster.id, mode: 'typed',
      body: '[Synthetic App Test] Unfinished content.', strokes: [], canvasAspect: 1,
      state: 'draft', revision: 1,
      createdAt: '2026-08-11T00:00:00.000Z', updatedAt: '2026-08-11T00:00:00.000Z',
    }
    const session = makeSession({ recipients: [aster], draft })
    vaultMocks.getVaultStatus.mockResolvedValue({ initialized: true, keyMode: 'device', requiresPassphrase: false })
    vaultMocks.openVault.mockResolvedValue(session)

    renderApp()
    const continueButton = await screen.findByRole('button', { name: 'Continue unfinished letter' })
    expect(screen.queryByText('Aster')).not.toBeInTheDocument()
    expect(screen.queryByText(draft.body)).not.toBeInTheDocument()

    fireEvent.click(continueButton)
    expect(await screen.findByRole('textbox', { name: 'Letter' })).toHaveValue(draft.body)
    expect(screen.getAllByRole('combobox', { name: 'Recipient' })[0]).toHaveValue(aster.id)

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 420 })
    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('textbox', { name: 'Letter' })).toHaveValue(draft.body)
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith({ top: 420, behavior: 'instant' }))
  })

  it('never readdresses a non-empty draft and requires a second confirmation before atomic replacement', async () => {
    const aster: Recipient = {
      id: 'recipient-aster-0002', displayName: 'Aster', revision: 1,
      createdAt: '2026-08-11T00:00:00.000Z', updatedAt: '2026-08-11T00:00:00.000Z',
    }
    const birch: Recipient = {
      id: 'recipient-birch-0002', displayName: 'Birch', revision: 1,
      createdAt: '2026-08-11T00:00:00.000Z', updatedAt: '2026-08-11T00:00:00.000Z',
    }
    const draft: Letter = {
      id: 'letter-draft-0002', recipientId: aster.id, mode: 'typed',
      body: '[Synthetic App Test] This remains addressed to Aster.', strokes: [], canvasAspect: 1,
      state: 'draft', revision: 4,
      createdAt: '2026-08-11T00:00:00.000Z', updatedAt: '2026-08-11T00:00:00.000Z',
    }
    const replacement: Letter = {
      ...draft,
      id: 'letter-draft-0003', recipientId: birch.id, body: '', revision: 5,
      createdAt: '2026-08-11T01:00:00.000Z', updatedAt: '2026-08-11T01:00:00.000Z',
    }
    const session = makeSession({ recipients: [aster, birch], draft })
    session.replaceDraftWithEmpty.mockResolvedValue(replacement)
    vaultMocks.getVaultStatus.mockResolvedValue({ initialized: true, keyMode: 'device', requiresPassphrase: false })
    vaultMocks.openVault.mockResolvedValue(session)

    renderApp()
    fireEvent.click(await screen.findByRole('button', { name: 'Open the faraway mailbox' }))
    fireEvent.click(screen.getByRole('button', { name: 'Birch' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Write a letter' })[0])

    const conflict = await screen.findByRole('dialog', { name: 'Another letter is unfinished' })
    expect(within(conflict).getByText(/You are writing to “Aster”/)).toBeVisible()
    expect(session.saveDraft).not.toHaveBeenCalled()
    expect(session.reassignEmptyDraft).not.toHaveBeenCalled()

    fireEvent.click(within(conflict).getByRole('button', { name: 'Discard old draft and write to Birch' }))
    const confirmation = await screen.findByRole('dialog', { name: 'Permanently discard the old draft?' })
    expect(session.replaceDraftWithEmpty).not.toHaveBeenCalled()
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Permanently discard and start new' }))

    await waitFor(() => expect(session.replaceDraftWithEmpty).toHaveBeenCalledWith(birch.id, draft.revision))
    expect(await screen.findByRole('textbox', { name: 'Letter' })).toHaveValue('')
    expect(screen.getAllByRole('combobox', { name: 'Recipient' })[0]).toHaveValue(birch.id)
  })

  it('keeps the editor open when browser history tries to leave after a failed save', async () => {
    const recipient: Recipient = {
      id: 'recipient-history-0001', displayName: 'Aster', revision: 1,
      createdAt: '2026-08-11T00:00:00.000Z', updatedAt: '2026-08-11T00:00:00.000Z',
    }
    const draft: Letter = {
      id: 'letter-history-0001', recipientId: recipient.id, mode: 'typed',
      body: '[Synthetic history] saved text', strokes: [], canvasAspect: 1,
      state: 'draft', revision: 1,
      createdAt: '2026-08-11T00:00:00.000Z', updatedAt: '2026-08-11T00:00:00.000Z',
    }
    const session = makeSession({ recipients: [recipient], draft })
    session.saveDraft.mockRejectedValue(new Error('synthetic write failure'))
    vaultMocks.getVaultStatus.mockResolvedValue({ initialized: true, keyMode: 'device', requiresPassphrase: false })
    vaultMocks.openVault.mockResolvedValue(session)

    renderApp()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue unfinished letter' }))
    const textbox = screen.getByRole('textbox', { name: 'Letter' })
    fireEvent.change(textbox, { target: { value: '[Synthetic history] unsaved text remains visible' } })
    fireEvent(window, new PopStateEvent('popstate', { state: { screen: 'home' } }))

    await waitFor(() => expect(screen.getByText(/This change has not been saved/)).toBeVisible())
    expect(screen.getByRole('textbox', { name: 'Letter' })).toHaveValue('[Synthetic history] unsaved text remains visible')
    expect(screen.queryByRole('button', { name: 'Continue unfinished letter' })).not.toBeInTheDocument()

    const blockedUnload = new Event('beforeunload', { cancelable: true })
    expect(window.dispatchEvent(blockedUnload)).toBe(false)
    expect(blockedUnload.defaultPrevented).toBe(true)

    session.saveDraft.mockResolvedValue({
      ...draft,
      body: '[Synthetic history] unsaved text remains visible',
      revision: 2,
      updatedAt: '2026-08-11T01:00:00.000Z',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Try saving again' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Draft saved'))

    const allowedUnload = new Event('beforeunload', { cancelable: true })
    expect(window.dispatchEvent(allowedUnload)).toBe(true)
    expect(allowedUnload.defaultPrevented).toBe(false)
  })
})
