import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Modal } from './components/Modal'
import { RecipientDialog } from './components/RecipientDialog'
import { SupportDialog } from './components/SupportDialog'
import { CompletionScreen } from './screens/CompletionScreen'
import { EditorScreen, type Letterface, type SaveStatus } from './screens/EditorScreen'
import { HomeScreen } from './screens/HomeScreen'
import { MailboxScreen } from './screens/MailboxScreen'
import { ReaderScreen } from './screens/ReaderScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { SystemScreen } from './screens/SystemScreen'
import { UnlockScreen } from './screens/UnlockScreen'
import { useI18n } from './i18n'
import {
  cancelInterruptedRestore,
  getVaultStatus,
  hasLetterContent,
  inspectBackup,
  MAX_BACKUP_BYTES,
  openVault,
  recoverVaultFromBackup,
  resetVault,
  type Letter,
  type Recipient,
  VaultError,
  type VaultSession,
} from './lib/vault'

type Screen = 'home' | 'editor' | 'mailbox' | 'reader' | 'settings' | 'completion'
type BootState = 'loading' | 'locked' | 'ready' | 'unsupported' | 'storage' | 'corrupt' | 'restore'
type RecipientPurpose = 'write' | 'switch' | 'mailbox' | null
type WriteIntent = 'continue' | 'new' | 'switch'
type SettingsOrigin = 'home' | 'editor' | 'mailbox' | 'reader'

interface DraftConflictState {
  currentRecipientId: string
  currentName: string
  targetRecipientId: string
  targetName: string
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const SCREEN_VALUES = new Set<Screen>(['home', 'editor', 'mailbox', 'reader', 'settings', 'completion'])
const LAST_BACKUP_AT_KEY = 'jiyuan:lastBackupAt'
const EDITOR_RAIL_KEY = 'jiyuan:editorRail'
const LETTERFACE_KEY = 'jiyuan:letterface'
const SOUND_KEY = 'jiyuan:sound'

function readLocalPreference<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = window.localStorage.getItem(key) as T | null
    return value && allowed.includes(value) ? value : fallback
  } catch {
    return fallback
  }
}

function writeLocalPreference(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Display preferences are optional; letter content never uses localStorage.
  }
}

function readLocalTimestamp(key: string): string | null {
  try {
    const value = window.localStorage.getItem(key)
    return value && Number.isFinite(Date.parse(value)) ? value : null
  } catch {
    return null
  }
}

function makeDraftInput(letter: Letter) {
  return {
    id: letter.id,
    recipientId: letter.recipientId,
    mode: letter.mode,
    body: letter.body,
    strokes: letter.strokes,
    canvasAspect: letter.canvasAspect,
    title: letter.title,
  }
}

function playQuietPaperSound() {
  const AudioContextClass = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioContextClass) return
  const context = new AudioContextClass()
  const duration = 0.085
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let index = 0; index < data.length; index += 1) {
    const envelope = Math.exp(-index / (data.length * .23))
    data[index] = (Math.random() * 2 - 1) * envelope * .08
  }
  const source = context.createBufferSource()
  const filter = context.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 1350
  filter.Q.value = .7
  source.buffer = buffer
  source.connect(filter)
  filter.connect(context.destination)
  source.start()
  source.addEventListener('ended', () => void context.close(), { once: true })
}

export default function App() {
  const { locale, t } = useI18n()
  const [bootState, setBootState] = useState<BootState>('loading')
  const [screen, setScreen] = useState<Screen>('home')
  const [recipients, setRecipients] = useState<Recipient[]>([])
  const [letters, setLetters] = useState<Letter[]>([])
  const [draft, setDraft] = useState<Letter | null>(null)
  const [selectedRecipientId, setSelectedRecipientId] = useState<string | null>(null)
  const [selectedLetterId, setSelectedLetterId] = useState<string | null>(null)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')
  const [lockEnabled, setLockEnabled] = useState(false)
  const [recipientDialogOpen, setRecipientDialogOpen] = useState(false)
  const [recipientPurpose, setRecipientPurpose] = useState<RecipientPurpose>(null)
  const [supportOpen, setSupportOpen] = useState(false)
  const [forgotResetOpen, setForgotResetOpen] = useState(false)
  const [forgotResetPhrase, setForgotResetPhrase] = useState('')
  const [forgotResetBusy, setForgotResetBusy] = useState(false)
  const [editorRailCollapsed, setEditorRailCollapsed] = useState(() => readLocalPreference(EDITOR_RAIL_KEY, ['expanded', 'collapsed'] as const, 'expanded') === 'collapsed')
  const [letterface, setLetterface] = useState<Letterface>(() => readLocalPreference(LETTERFACE_KEY, ['hand', 'clear'] as const, 'clear'))
  const [soundEnabled, setSoundEnabled] = useState(() => readLocalPreference(SOUND_KEY, ['on', 'off'] as const, 'off') === 'on')
  const [backupNudgeDismissed, setBackupNudgeDismissed] = useState(false)
  const [lastBackupAt, setLastBackupAt] = useState(() => readLocalTimestamp(LAST_BACKUP_AT_KEY))
  const [storagePersistent, setStoragePersistent] = useState<boolean | null>(null)
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [settingsIntent, setSettingsIntent] = useState<'backup' | null>(null)
  const [otherTabOpen, setOtherTabOpen] = useState(false)
  const [sessionTick, setSessionTick] = useState(0)
  const [draftConflict, setDraftConflict] = useState<DraftConflictState | null>(null)
  const [draftConflictConfirmOpen, setDraftConflictConfirmOpen] = useState(false)
  const [draftConflictBusy, setDraftConflictBusy] = useState(false)
  const [draftConflictError, setDraftConflictError] = useState('')

  const sessionRef = useRef<VaultSession | null>(null)
  const draftRef = useRef<Letter | null>(null)
  const storedRevisionRef = useRef<number | null>(null)
  const dirtyVersionRef = useRef(0)
  const persistedVersionRef = useRef(0)
  const savePromiseRef = useRef<Promise<void> | null>(null)
  const saveEpochRef = useRef(0)
  const debounceTimerRef = useRef<number | null>(null)
  const maxDelayTimerRef = useRef<number | null>(null)
  const bootedRef = useRef(false)
  const presenceChannelRef = useRef<BroadcastChannel | null>(null)
  const tabIdRef = useRef<string | null>(null)
  const initializeRef = useRef<(preserveRestoreState?: boolean) => Promise<void>>(async () => undefined)
  const restoreRetryTimerRef = useRef<number | null>(null)
  const restoreRetryCountRef = useRef(0)
  const settingsOriginRef = useRef<SettingsOrigin>('home')
  const settingsScrollRef = useRef(0)
  const draftContinueButtonRef = useRef<HTMLButtonElement>(null)
  const draftKeepButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    setForgotResetPhrase('')
  }, [locale])

  useEffect(() => {
    try { window.localStorage.removeItem('jiyuan:backup-nudge-dismissed') } catch { /* Legacy display preference only. */ }
  }, [])

  useEffect(() => {
    if (!draftConflict) return
    window.requestAnimationFrame(() => {
      if (draftConflictConfirmOpen) draftKeepButtonRef.current?.focus()
      else draftContinueButtonRef.current?.focus()
    })
  }, [draftConflict, draftConflictConfirmOpen])

  const applyDraft = useCallback((value: Letter | null) => {
    draftRef.current = value
    storedRevisionRef.current = value?.revision ?? null
    dirtyVersionRef.current = 0
    persistedVersionRef.current = 0
    setDraft(value)
    setSaveStatus(value && hasLetterContent(value) ? 'saved' : 'idle')
  }, [])

  const lockSessionImmediately = useCallback(() => {
    // Lifecycle promises can be frozen indefinitely once a page is hidden.
    // Cross the privacy boundary synchronously: cancel queued saves, detach
    // any already-running save from current state, clear plaintext refs and
    // destroy this session's key before doing anything that could wait.
    clearSaveTimers()
    saveEpochRef.current += 1
    savePromiseRef.current = null
    const session = sessionRef.current
    sessionRef.current = null
    session?.lock()

    flushSync(() => {
      setRecipients([])
      setLetters([])
      applyDraft(null)
      setSelectedLetterId(null)
      setDraftConflict(null)
      setDraftConflictConfirmOpen(false)
      setScreen('home')
      setBootState('locked')
    })
    window.history.replaceState({ screen: 'home' }, '', window.location.pathname)
  }, [applyDraft])

  const hydrate = useCallback(async (session: VaultSession) => {
    const [nextRecipients, nextLetters, nextDraft] = await Promise.all([
      session.listRecipients(),
      session.listLetters(),
      session.getDraft(),
    ])
    if (sessionRef.current !== session || session.locked) return false
    setRecipients(nextRecipients)
    setLetters(nextLetters)
    applyDraft(nextDraft)
    setSelectedRecipientId((current) => {
      if (current && nextRecipients.some((item) => item.id === current)) return current
      return nextDraft?.recipientId ?? nextRecipients[0]?.id ?? null
    })
    setSelectedLetterId((current) => current && nextLetters.some((item) => item.id === current) ? current : null)
    return true
  }, [applyDraft])

  const openReadyVault = useCallback(async (passphrase?: string) => {
    const session = await openVault(passphrase ? { passphrase } : undefined)
    sessionRef.current = session
    if (passphrase !== undefined && document.hidden) {
      lockSessionImmediately()
      return false
    }
    const hydrated = await hydrate(session)
    if (!hydrated) return false
    const status = await getVaultStatus()
    if (
      sessionRef.current !== session ||
      session.locked ||
      (status.requiresPassphrase && document.hidden)
    ) {
      lockSessionImmediately()
      return false
    }
    setLockEnabled(status.requiresPassphrase)
    setBootState('ready')
    setSessionTick((value) => value + 1)
    return true
  }, [hydrate, lockSessionImmediately])

  const initialize = useCallback(async (preserveRestoreState = false) => {
    if (restoreRetryTimerRef.current !== null) {
      window.clearTimeout(restoreRetryTimerRef.current)
      restoreRetryTimerRef.current = null
    }
    if (!window.crypto?.subtle || !window.indexedDB) {
      setBootState('unsupported')
      return
    }
    if (!preserveRestoreState) setBootState('loading')
    try {
      const status = await getVaultStatus()
      setLockEnabled(status.requiresPassphrase)
      if (status.requiresPassphrase) {
        restoreRetryCountRef.current = 0
        setBootState('locked')
        return
      }
      await openReadyVault()
      restoreRetryCountRef.current = 0
    } catch (error) {
      sessionRef.current?.lock()
      sessionRef.current = null
      if (error instanceof VaultError && error.code === 'RESTORE_IN_PROGRESS') {
        restoreRetryCountRef.current += 1
        if (restoreRetryCountRef.current <= 300) {
          setBootState('loading')
          restoreRetryTimerRef.current = window.setTimeout(
            () => void initializeRef.current(),
            1000,
          )
          return
        }
        setBootState('restore')
        restoreRetryTimerRef.current = window.setTimeout(
          () => void initializeRef.current(true),
          5000,
        )
        return
      }
      restoreRetryCountRef.current = 0
      setBootState(error instanceof VaultError && error.code === 'CORRUPT_DATA' ? 'corrupt' : 'storage')
    }
  }, [openReadyVault])
  initializeRef.current = initialize

  useEffect(() => {
    if (bootedRef.current) return
    bootedRef.current = true
    void initialize()

    if (navigator.storage?.persisted) {
      void navigator.storage.persisted().then(setStoragePersistent).catch(() => setStoragePersistent(null))
    }
  }, [initialize])

  useEffect(() => () => {
    if (restoreRetryTimerRef.current !== null) {
      window.clearTimeout(restoreRetryTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const onInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onInstallPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onInstallPrompt)
  }, [])

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const next = event.state?.screen
      const target = typeof next === 'string' && SCREEN_VALUES.has(next as Screen)
        ? next as Screen
        : 'home'
      void (async () => {
        if (screen === 'editor') {
          try {
            await flushDraft()
          } catch {
            window.history.pushState({ screen: 'editor' }, '', window.location.pathname)
            setScreen('editor')
            return
          }
        }
        setScreen(target)
      })()
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  })

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [screen])

  const navigate = useCallback((next: Screen, replace = false) => {
    const method = replace ? 'replaceState' : 'pushState'
    window.history[method]({ screen: next }, '', window.location.pathname)
    setScreen(next)
  }, [])

  const openSettings = useCallback((origin: SettingsOrigin, intent: 'backup' | null = null) => {
    settingsOriginRef.current = origin
    settingsScrollRef.current = origin === 'editor' ? window.scrollY : 0
    setSettingsIntent(intent)
    navigate('settings')
  }, [navigate])

  const returnFromSettings = useCallback(() => {
    let target: SettingsOrigin = settingsOriginRef.current
    if (target === 'editor' && !draftRef.current) target = 'home'
    if (target === 'reader' && !selectedLetterId) target = 'mailbox'
    setSettingsIntent(null)
    navigate(target, true)
    if (target === 'editor') {
      window.requestAnimationFrame(() => window.scrollTo({ top: settingsScrollRef.current, behavior: 'instant' }))
    }
  }, [navigate, selectedLetterId])

  const clearSaveTimers = () => {
    if (debounceTimerRef.current !== null) window.clearTimeout(debounceTimerRef.current)
    if (maxDelayTimerRef.current !== null) window.clearTimeout(maxDelayTimerRef.current)
    debounceTimerRef.current = null
    maxDelayTimerRef.current = null
  }

  const persistLatest = useCallback(async () => {
    clearSaveTimers()
    if (savePromiseRef.current) return savePromiseRef.current
    const session = sessionRef.current
    if (!session || !draftRef.current) return
    const saveEpoch = saveEpochRef.current

    const task = (async () => {
      try {
        while (saveEpoch === saveEpochRef.current && persistedVersionRef.current < dirtyVersionRef.current) {
          const version = dirtyVersionRef.current
          const snapshot = draftRef.current
          if (!snapshot) return
          const saved = await session.saveDraft(makeDraftInput(snapshot), storedRevisionRef.current)
          if (saveEpoch !== saveEpochRef.current) return
          storedRevisionRef.current = saved.revision
          persistedVersionRef.current = version
          setDraft((current) => {
            if (!current || current.id !== saved.id) return current
            const merged = { ...current, revision: saved.revision, createdAt: saved.createdAt, updatedAt: saved.updatedAt }
            draftRef.current = merged
            return merged
          })
        }
        if (saveEpoch === saveEpochRef.current) setSaveStatus('saved')
      } catch (error) {
        // Locking/resetting invalidates the UI's relationship with this write.
        // A write already handed to IndexedDB may still settle best-effort, but
        // it must not resurrect or mutate the newly locked/empty UI state.
        if (saveEpoch !== saveEpochRef.current) return
        setSaveStatus('error')
        throw error
      } finally {
        if (saveEpoch === saveEpochRef.current) savePromiseRef.current = null
      }
    })()
    savePromiseRef.current = task
    return task
  }, [])

  const scheduleSave = useCallback(() => {
    if (debounceTimerRef.current !== null) window.clearTimeout(debounceTimerRef.current)
    debounceTimerRef.current = window.setTimeout(() => void persistLatest().catch(() => undefined), 800)
    if (maxDelayTimerRef.current === null) {
      maxDelayTimerRef.current = window.setTimeout(() => void persistLatest().catch(() => undefined), 2000)
    }
  }, [persistLatest])

  const handleDraftChange = useCallback((patch: Partial<Pick<Letter, 'body' | 'strokes' | 'mode' | 'canvasAspect'>>) => {
    const current = draftRef.current
    if (!current) return
    const next: Letter = { ...current, ...patch, updatedAt: new Date().toISOString() }
    draftRef.current = next
    dirtyVersionRef.current += 1
    setDraft(next)
    setSaveStatus('saving')
    scheduleSave()
  }, [scheduleSave])

  const flushDraft = useCallback(async () => {
    clearSaveTimers()
    if (savePromiseRef.current) await savePromiseRef.current
    if (dirtyVersionRef.current > persistedVersionRef.current) await persistLatest()
  }, [persistLatest])

  useEffect(() => {
    if (bootState !== 'ready' || screen !== 'editor') return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (
        saveStatus !== 'error' &&
        dirtyVersionRef.current <= persistedVersionRef.current
      ) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [bootState, saveStatus, screen])

  useEffect(() => {
    const onVisibilityChange = () => {
      if (lockEnabled && document.hidden) lockSessionImmediately()
    }
    const onPageHide = () => { if (lockEnabled) lockSessionImmediately() }
    const onPageShow = (event: PageTransitionEvent) => {
      if (lockEnabled && event.persisted) lockSessionImmediately()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', onPageShow)
    if (lockEnabled && document.hidden) lockSessionImmediately()
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
    }
  }, [lockEnabled, lockSessionImmediately, sessionTick])

  useEffect(() => {
    if (bootState !== 'ready' || !('BroadcastChannel' in window)) return
    const channel = new BroadcastChannel('jiyuan:vault-presence')
    const tabId = window.crypto.randomUUID()
    presenceChannelRef.current = channel
    tabIdRef.current = tabId
    channel.onmessage = (event: MessageEvent<{ type?: string; from?: string }>) => {
      if (!event.data || event.data.from === tabId) return
      if (event.data.type === 'probe') {
        setOtherTabOpen(true)
        channel.postMessage({ type: 'active', from: tabId })
      }
      if (event.data.type === 'active') setOtherTabOpen(true)
      if (event.data.type === 'invalidate' || event.data.type === 'restore-start') {
        sessionRef.current?.lock()
        sessionRef.current = null
        setRecipients([])
        setLetters([])
        applyDraft(null)
        setSelectedLetterId(null)
        setDraftConflict(null)
        setDraftConflictConfirmOpen(false)
        setOtherTabOpen(false)
        setScreen('home')
        window.history.replaceState({ screen: 'home' }, '', window.location.pathname)
        setBootState('loading')
        void initialize()
      }
    }
    channel.postMessage({ type: 'probe', from: tabId })
    return () => {
      if (presenceChannelRef.current === channel) presenceChannelRef.current = null
      channel.close()
    }
  }, [applyDraft, bootState, initialize, sessionTick])

  const notifyOtherTabs = useCallback((type: 'invalidate' | 'restore-start' = 'invalidate') => {
    try {
      const channel = presenceChannelRef.current
      const from = tabIdRef.current
      if (channel && from) {
        try {
          channel.postMessage({ type, from })
          return
        } catch {
          // A channel can be closed between reading the ref and posting. Fall
          // back to a short-lived channel; notification remains best-effort.
        }
      }
      if (!('BroadcastChannel' in window)) return
      const temporary = new BroadcastChannel('jiyuan:vault-presence')
      try {
        temporary.postMessage({ type, from: window.crypto.randomUUID() })
      } catch {
        try { temporary.close() } catch { /* Best-effort notification only. */ }
        return
      }
      window.setTimeout(() => {
        try { temporary.close() } catch { /* Best-effort notification only. */ }
      }, 0)
    } catch {
      // Persistence/key changes have already committed at every call site.
      // Cross-tab signalling must never turn that success into a UI failure.
    }
  }, [])

  const openDraftForTarget = useCallback(async (
    targetRecipientId: string,
    targetName: string,
    intent: WriteIntent,
  ) => {
    const session = sessionRef.current
    if (!session) return
    const currentDraft = draftRef.current
    if (currentDraft) {
      const isEmpty = !hasLetterContent(currentDraft) && !currentDraft.title?.trim()
      const sameRecipient = currentDraft.recipientId === targetRecipientId
      if (sameRecipient && (intent !== 'new' || isEmpty)) {
        setSelectedRecipientId(currentDraft.recipientId)
        navigate('editor')
        return
      }
      if (isEmpty) {
        await flushDraft()
        const expectedRevision = storedRevisionRef.current
        if (expectedRevision === null) throw new Error('Draft has not been saved')
        const reassigned = sameRecipient
          ? draftRef.current
          : await session.reassignEmptyDraft(targetRecipientId, expectedRevision)
        if (!reassigned) throw new Error('Draft unavailable')
        applyDraft(reassigned)
        setSelectedRecipientId(targetRecipientId)
        navigate('editor')
        return
      }

      const currentName = recipients.find((item) => item.id === currentDraft.recipientId)?.displayName ?? ''
      setDraftConflict({
        currentRecipientId: currentDraft.recipientId,
        currentName,
        targetRecipientId,
        targetName,
      })
      setDraftConflictConfirmOpen(false)
      setDraftConflictError('')
      return
    }

    const saved = await session.saveDraft({
      recipientId: targetRecipientId,
      mode: 'typed',
      body: '',
      strokes: [],
      canvasAspect: 1,
    }, null)
    applyDraft(saved)
    setSelectedRecipientId(targetRecipientId)
    navigate('editor')
  }, [applyDraft, flushDraft, navigate, recipients])

  const beginWrite = useCallback(async (recipientId?: string, intent: WriteIntent = 'continue') => {
    if (!sessionRef.current) return
    if (recipients.length === 0) {
      setRecipientPurpose('write')
      setRecipientDialogOpen(true)
      return
    }
    const currentDraft = draftRef.current
    const target = recipientId
      ? recipients.find((item) => item.id === recipientId)
      : intent === 'continue' && currentDraft
        ? recipients.find((item) => item.id === currentDraft.recipientId)
        : recipients.find((item) => item.id === selectedRecipientId) ?? recipients[0]
    if (!target) return
    await openDraftForTarget(target.id, target.displayName, intent)
  }, [openDraftForTarget, recipients, selectedRecipientId])

  const requestRecipient = (purpose: RecipientPurpose) => {
    setRecipientPurpose(purpose)
    setRecipientDialogOpen(true)
  }

  const handleRecipientCreated = async (displayName: string) => {
    const session = sessionRef.current
    if (!session) return
    const recipient = await session.createRecipient(displayName)
    setRecipients((current) => [...current, recipient])
    setSelectedRecipientId(recipient.id)
    if (recipientPurpose === 'switch') await openDraftForTarget(recipient.id, recipient.displayName, 'switch')
    else if (recipientPurpose === 'write') await openDraftForTarget(recipient.id, recipient.displayName, 'new')
    setRecipientPurpose(null)
  }

  const handleSeal = async (title?: string) => {
    const session = sessionRef.current
    if (!session || !draftRef.current) return
    await flushDraft()
    const revision = storedRevisionRef.current
    if (revision === null) throw new Error('Draft has not been saved')
    const sealed = await session.sealDraft(revision, title)
    setLetters((current) => [sealed, ...current])
    setBackupNudgeDismissed(false)
    applyDraft(null)
    setSelectedLetterId(sealed.id)
    setSelectedRecipientId(sealed.recipientId)
    if (soundEnabled) playQuietPaperSound()
    navigate('completion', true)
  }

  const closeDraftConflict = () => {
    if (draftConflictBusy) return
    setDraftConflict(null)
    setDraftConflictConfirmOpen(false)
    setDraftConflictError('')
  }

  const continueCurrentDraft = () => {
    if (!draftConflict) return
    setSelectedRecipientId(draftConflict.currentRecipientId)
    closeDraftConflict()
    navigate('editor')
  }

  const replaceCurrentDraft = async () => {
    const session = sessionRef.current
    if (!session || !draftConflict) return
    setDraftConflictBusy(true)
    setDraftConflictError('')
    try {
      await flushDraft()
      const expectedRevision = storedRevisionRef.current
      if (expectedRevision === null) throw new Error('Draft has not been saved')
      const replacement = await session.replaceDraftWithEmpty(
        draftConflict.targetRecipientId,
        expectedRevision,
      )
      applyDraft(replacement)
      setSelectedRecipientId(replacement.recipientId)
      setDraftConflict(null)
      setDraftConflictConfirmOpen(false)
      navigate('editor')
    } catch {
      setDraftConflictError(t('draftConflict.error'))
    } finally {
      setDraftConflictBusy(false)
    }
  }

  const reopenAuthoritativeVault = async () => {
    const current = sessionRef.current
    sessionRef.current = null
    current?.lock()
    await initialize()
  }

  const resetAndReopen = async () => {
    clearSaveTimers()
    const session = sessionRef.current
    if (session) await session.reset()
    else await resetVault()

    // Deletion is committed at this point. Clear the old mailbox and notify
    // peers before attempting the separate, fallible creation of a new one.
    saveEpochRef.current += 1
    savePromiseRef.current = null
    sessionRef.current = null
    setRecipients([])
    setLetters([])
    applyDraft(null)
    setLockEnabled(false)
    setSelectedRecipientId(null)
    setSelectedLetterId(null)
    setDraftConflict(null)
    setDraftConflictConfirmOpen(false)
    setLastBackupAt(null)
    setBackupNudgeDismissed(false)
    try { window.localStorage.removeItem(LAST_BACKUP_AT_KEY) } catch { /* Optional preference cleanup. */ }
    setForgotResetOpen(false)
    setForgotResetPhrase('')
    setOtherTabOpen(false)
    setBootState('loading')
    notifyOtherTabs()
    navigate('home', true)

    try {
      await openReadyVault()
    } catch {
      // The old mailbox is already gone, so this is an availability failure,
      // not a failed deletion. Do not reject into a misleading reset error.
      ;(sessionRef.current as VaultSession | null)?.lock()
      sessionRef.current = null
      setRecipients([])
      setLetters([])
      applyDraft(null)
      setSelectedRecipientId(null)
      setSelectedLetterId(null)
      setBootState('storage')
    }
  }

  const claimInterruptedRestore = async (): Promise<boolean> => {
    if (bootState !== 'restore') return true
    let cancelled = false
    try {
      cancelled = await cancelInterruptedRestore()
    } catch {
      // A settle racing the cancellation is safe: re-read the authoritative
      // vault and never continue a destructive action from stale screen copy.
      await initialize()
      return false
    }
    if (!cancelled) {
      await initialize()
      return false
    }
    if (restoreRetryTimerRef.current !== null) {
      window.clearTimeout(restoreRetryTimerRef.current)
      restoreRetryTimerRef.current = null
    }
    restoreRetryCountRef.current = 0
    notifyOtherTabs()
    return true
  }

  const activeRecipient = useMemo(() => {
    const wantedId = screen === 'editor' ? draft?.recipientId : selectedRecipientId
    return recipients.find((item) => item.id === wantedId) ?? recipients[0] ?? null
  }, [draft?.recipientId, recipients, screen, selectedRecipientId])

  const activeLetter = useMemo(
    () => letters.find((item) => item.id === selectedLetterId) ?? null,
    [letters, selectedLetterId],
  )

  const latestSealedAt = useMemo(
    () => letters.reduce<string | null>((latest, letter) => {
      const value = letter.sealedAt ?? letter.updatedAt
      return latest === null || value > latest ? value : latest
    }, null),
    [letters],
  )
  const showBackupNotice = Boolean(
    latestSealedAt &&
    !backupNudgeDismissed &&
    (!lastBackupAt || latestSealedAt > lastBackupAt),
  )

  if (bootState === 'loading') return <SystemScreen />
  if (bootState === 'unsupported') return <SystemScreen kind="unsupported" />
  if (bootState === 'storage') return <SystemScreen kind="storage" onRetry={() => void initialize()} />
  if (bootState === 'corrupt' || bootState === 'restore') return <SystemScreen
    kind={bootState}
    onRecover={async (file, password) => {
      if (!(await claimInterruptedRestore())) return
      if (file.size > MAX_BACKUP_BYTES) throw new Error('Backup too large')
      const recovered = await recoverVaultFromBackup(await file.text(), password)
      sessionRef.current = recovered.session
      notifyOtherTabs()
      try {
        const hydrated = await hydrate(recovered.session)
        if (!hydrated) {
          setLockEnabled(false)
          await initialize()
          return
        }
      } catch {
        recovered.session.lock()
        sessionRef.current = null
        setRecipients([])
        setLetters([])
        applyDraft(null)
        setLockEnabled(false)
        setBootState('storage')
        return
      }
      const timestamp = new Date().toISOString()
      setLastBackupAt(timestamp)
      setBackupNudgeDismissed(false)
      writeLocalPreference(LAST_BACKUP_AT_KEY, timestamp)
      setLockEnabled(false)
      setBootState('ready')
      setSessionTick((value) => value + 1)
      navigate('home', true)
    }}
    onCancelRestore={bootState === 'restore' ? async () => {
      let cancelled = false
      try {
        cancelled = await cancelInterruptedRestore()
      } catch (error) {
        if (!(error instanceof VaultError) || error.code !== 'CONFLICT') throw error
      }
      restoreRetryCountRef.current = 0
      if (cancelled) notifyOtherTabs()
      await initialize()
    } : undefined}
    onReset={async () => {
      if (!(await claimInterruptedRestore())) return
      await resetAndReopen()
    }}
  />
  if (bootState === 'locked') {
    return (
      <>
        <UnlockScreen
          onUnlock={async (passphrase) => {
            try {
              const opened = await openReadyVault(passphrase)
              if (opened) navigate('home', true)
              return opened
            } catch (error) {
              if (error instanceof VaultError && error.code === 'CORRUPT_DATA') {
                setBootState('corrupt')
                return false
              }
              if (error instanceof VaultError && error.code === 'STORAGE_FAILED') {
                setBootState('storage')
                return false
              }
              throw error
            }
          }}
          onReset={() => setForgotResetOpen(true)}
        />
        <Modal open={forgotResetOpen} onClose={() => setForgotResetOpen(false)} title={t('app.forgotTitle')} preventBackdropClose preventClose={forgotResetBusy}>
          <div className="seal-copy">
            <p>{t('app.forgotCopy1')}</p>
            <p>{t('app.forgotCopy2')}</p>
          </div>
          <label className="field"><span>{t('app.forgotConfirm', { phrase: t('app.forgotPhrase') })}</span><input value={forgotResetPhrase} disabled={forgotResetBusy} onChange={(event) => setForgotResetPhrase(event.target.value)} autoComplete="off" /></label>
          <button className="button button--secondary button--full" type="button" disabled={forgotResetBusy} onClick={() => {
            setForgotResetOpen(false)
            setForgotResetPhrase('')
            setBootState('corrupt')
          }}>{t('app.restoreBackup')}</button>
          <div className="modal-actions">
            <button className="button button--secondary" type="button" disabled={forgotResetBusy} onClick={() => setForgotResetOpen(false)}>{t('app.backToPassphrase')}</button>
            <button className="button button--danger" type="button" disabled={forgotResetPhrase !== t('app.forgotPhrase') || forgotResetBusy} onClick={async () => {
              setForgotResetBusy(true)
              try { await resetAndReopen() } finally { setForgotResetBusy(false) }
            }}>{forgotResetBusy ? t('common.deleteWorking') : t('app.resetAndStart')}</button>
          </div>
        </Modal>
      </>
    )
  }

  let content: React.ReactNode
  if (screen === 'editor' && draft && activeRecipient) {
    content = (
      <EditorScreen
        recipients={recipients}
        recipient={activeRecipient}
        draft={draft}
        saveStatus={saveStatus}
        letterface={letterface}
        railCollapsed={editorRailCollapsed}
        onBack={() => void flushDraft().then(() => navigate('home')).catch(() => undefined)}
        onSettings={() => void flushDraft().then(() => openSettings('editor')).catch(() => undefined)}
        onHelp={() => setSupportOpen(true)}
        onAddRecipient={() => requestRecipient('switch')}
        onRailCollapsedChange={(collapsed) => {
          setEditorRailCollapsed(collapsed)
          writeLocalPreference(EDITOR_RAIL_KEY, collapsed ? 'collapsed' : 'expanded')
        }}
        onRecipientChange={(recipientId) => {
          const target = recipients.find((item) => item.id === recipientId)
          if (target) void openDraftForTarget(target.id, target.displayName, 'switch')
        }}
        onDraftChange={handleDraftChange}
        onRetrySave={persistLatest}
        onCopyDraft={async () => {
          const body = draftRef.current?.body ?? ''
          if (!body || !navigator.clipboard?.writeText) return false
          try {
            await navigator.clipboard.writeText(body)
            return true
          } catch {
            return false
          }
        }}
        onSeal={handleSeal}
      />
    )
  } else if (screen === 'mailbox') {
    content = (
      <MailboxScreen
        recipients={recipients}
        recipient={activeRecipient}
        letters={letters}
        showBackupNotice={showBackupNotice}
        onBack={() => navigate('home')}
        onSettings={() => openSettings('mailbox')}
        onWrite={(recipientId) => void beginWrite(recipientId, 'new')}
        onAddRecipient={() => requestRecipient('mailbox')}
        onRecipientChange={setSelectedRecipientId}
        onOpenLetter={(letterId) => { setSelectedLetterId(letterId); navigate('reader') }}
        onBackup={() => openSettings('mailbox', 'backup')}
        onDismissBackup={() => setBackupNudgeDismissed(true)}
      />
    )
  } else if (screen === 'reader' && activeLetter) {
    const letterRecipient = recipients.find((item) => item.id === activeLetter.recipientId)
    content = letterRecipient ? (
      <ReaderScreen
        letter={activeLetter}
        recipient={letterRecipient}
        letterface={letterface}
        onBack={() => navigate('mailbox')}
        onHome={() => navigate('home')}
        onSettings={() => openSettings('reader')}
        onPostscript={() => void beginWrite(activeLetter.recipientId, 'new')}
        onDelete={async () => {
          const session = sessionRef.current
          if (!session) return
          await session.deleteLetter(activeLetter.id)
          setLetters((current) => current.filter((item) => item.id !== activeLetter.id))
          setSelectedLetterId(null)
          navigate('mailbox', true)
        }}
      />
    ) : <SystemScreen kind="storage" onRetry={() => navigate('mailbox', true)} />
  } else if (screen === 'settings') {
    content = (
      <SettingsScreen
        initialModal={settingsIntent}
        lockEnabled={lockEnabled}
        soundEnabled={soundEnabled}
        letterface={letterface}
        storagePersistent={storagePersistent}
        canInstall={Boolean(installPrompt)}
        currentMailboxSummary={{
          recipients: recipients.length,
          sealedLetters: letters.filter((letter) => letter.state === 'sealed').length,
          hasDraft: Boolean(draft),
        }}
        onBack={returnFromSettings}
        onEnableLock={async (passphrase) => {
          await sessionRef.current?.enablePassphrase(passphrase)
          setLockEnabled(true)
          notifyOtherTabs()
          if (document.hidden) lockSessionImmediately()
        }}
        onChangeLock={async (current, next) => { await sessionRef.current?.changePassphrase(current, next); notifyOtherTabs() }}
        onDisableLock={async (current) => {
          const session = sessionRef.current
          if (!session) throw new Error('Vault unavailable')
          await session.disablePassphrase(current)
          notifyOtherTabs()
          if (sessionRef.current !== session || session.locked) {
            await reopenAuthoritativeVault()
            return
          }
          setLockEnabled(false)
        }}
        onSoundChange={(enabled) => { setSoundEnabled(enabled); writeLocalPreference(SOUND_KEY, enabled ? 'on' : 'off') }}
        onLetterfaceChange={(value) => { setLetterface(value); writeLocalPreference(LETTERFACE_KEY, value) }}
        onExportBackup={async (password) => {
          const serialized = await sessionRef.current?.exportBackup(password)
          if (!serialized) throw new Error('Vault unavailable')
          const timestamp = new Date().toISOString()
          setLastBackupAt(timestamp)
          setBackupNudgeDismissed(false)
          writeLocalPreference(LAST_BACKUP_AT_KEY, timestamp)
          return new Blob([serialized], { type: 'application/json' })
        }}
        onInspectBackup={async (file, password) => {
          if (file.size > MAX_BACKUP_BYTES) throw new Error('Backup too large')
          return inspectBackup(await file.text(), password)
        }}
        onImportBackup={async (file, password) => {
          if (file.size > MAX_BACKUP_BYTES) throw new Error('Backup too large')
          const serialized = await file.text()
          const session = sessionRef.current
          if (!session) throw new Error('Vault unavailable')
          await session.importBackup(serialized, password, {
            onInvalidateOtherSessions: (phase) => {
              notifyOtherTabs(phase === 'reserved' ? 'restore-start' : 'invalidate')
            },
          })
          const timestamp = new Date().toISOString()
          setLastBackupAt(timestamp)
          setBackupNudgeDismissed(false)
          writeLocalPreference(LAST_BACKUP_AT_KEY, timestamp)
          try {
            if (sessionRef.current !== session || session.locked) {
              await reopenAuthoritativeVault()
              return
            }
            const refreshed = await hydrate(session)
            if (!refreshed) await reopenAuthoritativeVault()
          } catch {
            session.lock()
            await reopenAuthoritativeVault()
          }
        }}
        onRequestPersistence={async () => {
          if (!navigator.storage?.persist) return false
          const granted = await navigator.storage.persist()
          setStoragePersistent(granted)
          return granted
        }}
        onInstall={async () => {
          if (!installPrompt) return
          await installPrompt.prompt()
          await installPrompt.userChoice
          setInstallPrompt(null)
        }}
        onResetVault={resetAndReopen}
        onHelp={() => setSupportOpen(true)}
        onInitialModalConsumed={() => setSettingsIntent(null)}
      />
    )
  } else if (screen === 'completion') {
    content = <CompletionScreen onHome={() => navigate('home')} onMailbox={() => navigate('mailbox')} />
  } else {
    content = (
      <HomeScreen
        hasDraft={Boolean(draft && hasLetterContent(draft))}
        onWrite={() => void beginWrite(undefined, 'continue')}
        onStartAnother={() => void beginWrite(undefined, 'new')}
        onMailbox={() => navigate('mailbox')}
        onSettings={() => openSettings('home')}
        onHelp={() => setSupportOpen(true)}
      />
    )
  }

  return (
    <>
      {content}
      {otherTabOpen ? <div className="tab-warning" role="alert">{t('app.otherTab')}</div> : null}
      <RecipientDialog
        open={recipientDialogOpen}
        onClose={() => { setRecipientDialogOpen(false); setRecipientPurpose(null) }}
        onCreate={handleRecipientCreated}
        submitLabel={recipientPurpose === 'mailbox' ? t('recipient.save') : recipientPurpose === 'switch' ? t('recipient.writeToThis') : t('recipient.start')}
      />
      <Modal
        open={Boolean(draftConflict && !draftConflictConfirmOpen)}
        onClose={closeDraftConflict}
        title={t('draftConflict.title')}
      >
        {draftConflict ? <>
          <p className="modal-copy">{t('draftConflict.copy', { current: draftConflict.currentName })}</p>
          <div className="draft-conflict-actions">
            <button className="button button--secondary" type="button" onClick={closeDraftConflict}>{t('draftConflict.cancel')}</button>
            <button className="quiet-link quiet-link--danger" type="button" onClick={() => setDraftConflictConfirmOpen(true)}>
              {t('draftConflict.discard', { target: draftConflict.targetName })}
            </button>
            <button ref={draftContinueButtonRef} className="button button--primary" type="button" onClick={continueCurrentDraft}>
              {t('draftConflict.continue', { current: draftConflict.currentName })}
            </button>
          </div>
        </> : null}
      </Modal>
      <Modal
        open={Boolean(draftConflict && draftConflictConfirmOpen)}
        onClose={closeDraftConflict}
        title={t('draftConflict.confirmTitle')}
        preventBackdropClose
        preventClose={draftConflictBusy}
      >
        {draftConflict ? <>
          <div className="seal-copy">
            <p>{t('draftConflict.confirmCopy', { current: draftConflict.currentName, target: draftConflict.targetName })}</p>
            <p>{t('draftConflict.confirmWarning')}</p>
          </div>
          {draftConflictError ? <p className="form-error" role="alert">{draftConflictError}</p> : null}
          <div className="modal-actions">
            <button ref={draftKeepButtonRef} className="button button--secondary" type="button" disabled={draftConflictBusy} onClick={() => {
              setDraftConflictConfirmOpen(false)
              setDraftConflictError('')
            }}>{t('draftConflict.keep')}</button>
            <button className="button button--danger" type="button" disabled={draftConflictBusy} onClick={() => void replaceCurrentDraft()}>
              {draftConflictBusy ? t('draftConflict.working') : t('draftConflict.confirmAction')}
            </button>
          </div>
        </> : null}
      </Modal>
      <SupportDialog open={supportOpen} onClose={() => setSupportOpen(false)} />
    </>
  )
}
