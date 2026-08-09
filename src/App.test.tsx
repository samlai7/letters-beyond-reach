import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { I18nProvider } from './i18n'
import { VaultError, type VaultSession } from './lib/vault'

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

function makeSession() {
  let locked = false
  const session = {
    get locked() { return locked },
    lock: vi.fn(() => { locked = true }),
    listRecipients: vi.fn(async () => []),
    listLetters: vi.fn(async () => []),
    getDraft: vi.fn(async () => null),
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
})
