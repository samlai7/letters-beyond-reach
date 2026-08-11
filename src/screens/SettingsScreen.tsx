import { useEffect, useRef, useState } from 'react'
import { AppHeader } from '../components/AppHeader'
import { Icon } from '../components/Icon'
import { Modal } from '../components/Modal'
import { useI18n } from '../i18n'
import { MIN_NEW_PASSPHRASE_LENGTH } from '../lib/vault'
import type { BackupImportSummary } from '../lib/vault'
import type { Letterface } from './EditorScreen'

interface SettingsScreenProps {
  initialModal?: 'backup' | null
  lockEnabled: boolean
  soundEnabled: boolean
  letterface: Letterface
  storagePersistent: boolean | null
  canInstall: boolean
  currentMailboxSummary: Pick<BackupImportSummary, 'recipients' | 'sealedLetters' | 'hasDraft'>
  onBack: () => void
  onEnableLock: (passphrase: string) => Promise<void>
  onChangeLock: (currentPassphrase: string, newPassphrase: string) => Promise<void>
  onDisableLock: (currentPassphrase: string) => Promise<void>
  onSoundChange: (enabled: boolean) => void
  onLetterfaceChange: (letterface: Letterface) => void
  onExportBackup: (password: string) => Promise<Blob>
  onInspectBackup: (file: File, password: string) => Promise<BackupImportSummary>
  onImportBackup: (file: File, password: string) => Promise<void>
  onRequestPersistence: () => Promise<boolean>
  onInstall: () => Promise<void>
  onResetVault: () => Promise<void>
  onHelp: () => void
  onInitialModalConsumed?: () => void
}

type SettingsModal = 'lock' | 'backup' | 'restore' | 'reset' | 'privacy' | null

export function SettingsScreen({
  initialModal = null,
  lockEnabled,
  soundEnabled,
  letterface,
  storagePersistent,
  canInstall,
  currentMailboxSummary,
  onBack,
  onEnableLock,
  onChangeLock,
  onDisableLock,
  onSoundChange,
  onLetterfaceChange,
  onExportBackup,
  onInspectBackup,
  onImportBackup,
  onRequestPersistence,
  onInstall,
  onResetVault,
  onHelp,
  onInitialModalConsumed,
}: SettingsScreenProps) {
  const { formatDate, locale, t } = useI18n()
  const sourceURL = import.meta.env.VITE_SOURCE_URL?.trim()
  const sourceRevision = import.meta.env.VITE_SOURCE_REVISION?.trim()
  const [modal, setModal] = useState<SettingsModal>(null)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [repeatPassword, setRepeatPassword] = useState('')
  const [backupPassword, setBackupPassword] = useState('')
  const [resetPhrase, setResetPhrase] = useState('')
  const [restoreFile, setRestoreFile] = useState<File | null>(null)
  const [restorePreview, setRestorePreview] = useState<BackupImportSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const restorePreviewHeadingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (!initialModal) return
    setModal(initialModal)
    onInitialModalConsumed?.()
  }, [initialModal, onInitialModalConsumed])

  useEffect(() => {
    setResetPhrase('')
    setError('')
  }, [locale])

  useEffect(() => {
    if (modal !== null) return
    setCurrentPassword('')
    setNewPassword('')
    setRepeatPassword('')
    setBackupPassword('')
    setResetPhrase('')
    setRestoreFile(null)
    setRestorePreview(null)
    if (fileRef.current) fileRef.current.value = ''
  }, [modal])

  useEffect(() => {
    if (restorePreview) restorePreviewHeadingRef.current?.focus()
  }, [restorePreview])

  const openModal = (value: SettingsModal) => {
    setError('')
    setNotice('')
    setCurrentPassword('')
    setNewPassword('')
    setRepeatPassword('')
    setBackupPassword('')
    setResetPhrase('')
    setRestoreFile(null)
    setRestorePreview(null)
    setModal(value)
  }

  const validateNewPassword = () => {
    if (newPassword.length < MIN_NEW_PASSPHRASE_LENGTH) return t('settings.passphraseMin')
    if (newPassword !== repeatPassword) return t('settings.passphraseMismatch')
    return ''
  }

  return (
    <div className="page page--settings">
      <AppHeader onBack={onBack} backLabel={t('common.back')} title={t('common.settings')} compactTitle />
      <main className="settings-main">
        <header className="settings-heading">
          <p className="eyebrow">{t('settings.headingEyebrow')}</p>
          <h1>{t('common.settings')}</h1>
          <p>{t('settings.headingCopy')}</p>
        </header>

        {notice ? <p className="settings-notice" role="status"><Icon name="check" />{notice}</p> : null}

        <section className="settings-section" aria-labelledby="privacy-settings-title">
          <div className="settings-section__title">
            <Icon name="lock" />
            <div><h2 id="privacy-settings-title">{t('settings.privacyTitle')}</h2><p>{t('settings.privacyCopy')}</p></div>
          </div>
          <div className="settings-list">
            <button type="button" onClick={() => openModal('lock')}>
              <span><strong>{t('settings.lock')}</strong><small>{lockEnabled ? t('settings.lockOn') : t('settings.lockOff')}</small></span>
              <span className="settings-value">{lockEnabled ? t('settings.managePassphrase') : t('settings.setPassphrase')}<Icon name="chevron-right" /></span>
            </button>
            <button type="button" onClick={async () => {
              const granted = await onRequestPersistence()
              setNotice(granted ? t('settings.storageGrantedNotice') : t('settings.storageDeniedNotice'))
            }}>
              <span><strong>{t('settings.storage')}</strong><small>{t('settings.storageCopy')}</small></span>
              <span className="settings-value">{storagePersistent === true ? t('settings.storageGranted') : t('settings.storageRequest')}<Icon name="chevron-right" /></span>
            </button>
            <button type="button" onClick={() => openModal('backup')}>
              <span><strong>{t('settings.backup')}</strong><small>{t('settings.backupCopy')}</small></span>
              <span className="settings-value"><Icon name="download" /></span>
            </button>
            <button type="button" onClick={() => openModal('restore')}>
              <span><strong>{t('settings.restore')}</strong><small>{t('settings.restoreCopy')}</small></span>
              <span className="settings-value"><Icon name="upload" /></span>
            </button>
          </div>
        </section>

        <section className="settings-section" aria-labelledby="writing-settings-title">
          <div className="settings-section__title">
            <Icon name="pen" />
            <div><h2 id="writing-settings-title">{t('settings.writingTitle')}</h2><p>{t('settings.writingCopy')}</p></div>
          </div>
          <div className="settings-list">
            <div className="settings-row">
              <span><strong>{t('settings.typeface')}</strong><small>{t('settings.typefaceCopy')}</small></span>
              <div className="segmented" role="group" aria-label={t('settings.typefaceLabel')}>
                <button type="button" aria-pressed={letterface === 'clear'} className={letterface === 'clear' ? 'is-active' : ''} onClick={() => onLetterfaceChange('clear')}>{t('settings.serif')}</button>
                <button type="button" aria-pressed={letterface === 'hand'} className={letterface === 'hand' ? 'is-active' : ''} onClick={() => onLetterfaceChange('hand')}>{t('settings.kaiti')}</button>
              </div>
            </div>
            <div className="settings-row">
              <span><strong>{t('settings.sound')}</strong><small>{t('settings.soundCopy')}</small></span>
              <button
                className={`switch${soundEnabled ? ' is-on' : ''}`}
                type="button"
                role="switch"
                aria-checked={soundEnabled}
                onClick={() => onSoundChange(!soundEnabled)}
              >
                <span className="sr-only">{soundEnabled ? t('settings.soundOff') : t('settings.soundOn')} {t('settings.sound')}</span>
                <span aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        <section className="settings-section" aria-labelledby="app-settings-title">
          <div className="settings-section__title">
            <Icon name="settings" />
            <div><h2 id="app-settings-title">{t('settings.aboutTitle')}</h2><p>{t('settings.aboutCopy')}</p></div>
          </div>
          <div className="settings-list">
            <button type="button" onClick={onInstall} disabled={!canInstall}>
              <span><strong>{t('settings.install')}</strong><small>{canInstall ? t('settings.installReady') : t('settings.installMenu')}</small></span>
              <span className="settings-value"><Icon name="download" /></span>
            </button>
            <button type="button" onClick={() => openModal('privacy')}>
              <span><strong>{t('settings.privacyBoundary')}</strong><small>{t('settings.privacyBoundaryCopy')}</small></span>
              <span className="settings-value"><Icon name="chevron-right" /></span>
            </button>
            <div className="settings-row">
              <span><strong>{t('settings.version')}</strong><small>{t('settings.versionCopy')}</small></span>
              <span className="settings-value">v{__APP_VERSION__}</span>
            </div>
            {sourceURL ? <a href={sourceURL} target="_blank" rel="noreferrer">
              <span><strong>{t('settings.source')}</strong><small>{t('settings.sourceCopy')}</small></span>
              <span className="settings-value">{sourceRevision || `v${__APP_VERSION__}`}<Icon name="chevron-right" /></span>
            </a> : null}
            <button type="button" onClick={onHelp}>
              <span><strong>{t('home.support')}</strong><small>{t('settings.supportCopy')}</small></span>
              <span className="settings-value"><Icon name="help" /></span>
            </button>
          </div>
        </section>

        <section className="settings-danger">
          <button type="button" onClick={() => openModal('reset')}>{t('settings.deleteVault')}</button>
          <p>{t('settings.deleteVaultCopy')}</p>
        </section>
      </main>

      <Modal open={modal === 'lock'} onClose={() => setModal(null)} title={lockEnabled ? t('settings.lockManageTitle') : t('settings.lockSetTitle')} preventClose={busy}>
        <form
          className="form-stack"
          onSubmit={async (event) => {
            event.preventDefault()
            const validation = validateNewPassword()
            if (validation) { setError(validation); return }
            setBusy(true); setError('')
            try {
              if (lockEnabled) await onChangeLock(currentPassword, newPassword)
              else await onEnableLock(newPassword)
              setModal(null)
              setNotice(t('settings.lockSaved'))
            } catch {
              setError(t('settings.lockError'))
            } finally { setBusy(false) }
          }}
        >
          {lockEnabled ? (
            <label className="field"><span>{t('settings.currentPassphrase')}</span><input type="password" value={currentPassword} disabled={busy} maxLength={1024} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" /></label>
          ) : null}
          <label className="field"><span>{t('settings.newPassphrase')}</span><input type="password" value={newPassword} disabled={busy} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" minLength={MIN_NEW_PASSPHRASE_LENGTH} maxLength={1024} /></label>
          <label className="field"><span>{t('settings.repeatPassphrase')}</span><input type="password" value={repeatPassword} disabled={busy} onChange={(event) => setRepeatPassword(event.target.value)} autoComplete="new-password" minLength={MIN_NEW_PASSPHRASE_LENGTH} maxLength={1024} /></label>
          <p className="form-note"><Icon name="key" />{t('settings.passphraseWarning')}</p>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <div className="modal-actions modal-actions--spread">
            {lockEnabled ? <button className="quiet-link quiet-link--danger" type="button" disabled={busy} onClick={async () => {
              if (!currentPassword) { setError(t('settings.currentFirst')); return }
              setBusy(true); setError('')
              try {
                await onDisableLock(currentPassword)
                setModal(null)
                setNotice(t('settings.lockDisabled'))
              } catch { setError(t('settings.currentWrong')) } finally { setBusy(false) }
            }}>{t('settings.lockDisable')}</button> : <span />}
            <button className="button button--primary" type="submit" disabled={busy}>{busy ? t('settings.lockSaving') : t('settings.lockSave')}</button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === 'backup'} onClose={() => setModal(null)} title={t('settings.backup')} eyebrow={t('settings.backupEyebrow')} preventClose={busy}>
        <form className="form-stack" onSubmit={async (event) => {
          event.preventDefault()
          if (backupPassword.length < MIN_NEW_PASSPHRASE_LENGTH) { setError(t('settings.backupPasswordMin')); return }
          if (backupPassword !== repeatPassword) { setError(t('settings.backupPasswordMismatch')); return }
          setBusy(true); setError('')
          try {
            const blob = await onExportBackup(backupPassword)
            const url = URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = url
            link.download = `${t('settings.backupFilename')}-${new Date().toISOString().slice(0, 10)}.jiyuan`
            link.click()
            setTimeout(() => URL.revokeObjectURL(url), 1000)
            setModal(null)
            setNotice(t('settings.backupSuccess'))
          } catch { setError(t('settings.backupError')) } finally { setBusy(false) }
        }}>
          <p className="modal-copy">{t('settings.backupIntro')}</p>
          <label className="field"><span>{t('settings.backupPassword')}</span><input type="password" value={backupPassword} disabled={busy} onChange={(event) => setBackupPassword(event.target.value)} autoComplete="new-password" minLength={MIN_NEW_PASSPHRASE_LENGTH} maxLength={1024} /></label>
          <label className="field"><span>{t('settings.repeatBackupPassword')}</span><input type="password" value={repeatPassword} disabled={busy} onChange={(event) => setRepeatPassword(event.target.value)} autoComplete="new-password" minLength={MIN_NEW_PASSPHRASE_LENGTH} maxLength={1024} /></label>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <div className="modal-actions"><button className="button button--secondary" type="button" disabled={busy} onClick={() => setModal(null)}>{t('common.cancel')}</button><button className="button button--primary" type="submit" disabled={busy}>{busy ? t('settings.backupEncrypting') : t('settings.backupGenerate')}</button></div>
        </form>
      </Modal>

      <Modal open={modal === 'restore'} onClose={() => setModal(null)} title={t('settings.restore')} eyebrow={t('settings.restoreEyebrow')} preventBackdropClose preventClose={busy}>
        <form className="form-stack" onSubmit={async (event) => {
          event.preventDefault()
          if (!restoreFile) { setError(t('settings.restoreChooseError')); return }
          if (!backupPassword) { setError(t('settings.restorePasswordError')); return }
          setBusy(true); setError('')
          try {
            if (!restorePreview) {
              setRestorePreview(await onInspectBackup(restoreFile, backupPassword))
              return
            }
            await onImportBackup(restoreFile, backupPassword)
            setModal(null)
            setNotice(t('settings.restoreSuccess'))
          } catch { setError(t('settings.restoreError')) } finally { setBusy(false) }
        }}>
          {restorePreview ? (
            <section className="restore-preview" aria-labelledby="restore-preview-title">
              <h3 id="restore-preview-title" ref={restorePreviewHeadingRef} tabIndex={-1}>{t('settings.restorePreviewTitle')}</h3>
              <div className="restore-preview__columns">
                <section>
                  <h4>{t('settings.restoreCurrentSummary')}</h4>
                  <dl>
                    <div><dt>{t('settings.restorePreviewRecipients')}</dt><dd>{currentMailboxSummary.recipients}</dd></div>
                    <div><dt>{t('settings.restorePreviewLetters')}</dt><dd>{currentMailboxSummary.sealedLetters}</dd></div>
                    <div><dt>{t('settings.restorePreviewDraft')}</dt><dd>{t(currentMailboxSummary.hasDraft ? 'settings.restorePreviewDraftYes' : 'settings.restorePreviewDraftNo')}</dd></div>
                  </dl>
                </section>
                <section>
                  <h4>{t('settings.restoreBackupSummary')}</h4>
                  <dl>
                    <div><dt>{t('settings.restorePreviewCreated')}</dt><dd><time dateTime={restorePreview.exportedAt}>{formatDate(restorePreview.exportedAt, { dateStyle: 'medium', timeStyle: 'short' })}</time></dd></div>
                    <div><dt>{t('settings.restorePreviewRecipients')}</dt><dd>{restorePreview.recipients}</dd></div>
                    <div><dt>{t('settings.restorePreviewLetters')}</dt><dd>{restorePreview.sealedLetters}</dd></div>
                    <div><dt>{t('settings.restorePreviewDraft')}</dt><dd>{t(restorePreview.hasDraft ? 'settings.restorePreviewDraftYes' : 'settings.restorePreviewDraftNo')}</dd></div>
                  </dl>
                </section>
              </div>
              <p className="form-note"><Icon name="lock" />{t('settings.restorePreviewNotice')}</p>
              <button className="quiet-link" type="button" onClick={() => openModal('backup')}>{t('settings.restoreBackupCurrent')}</button>
            </section>
          ) : <p className="modal-copy">{t('settings.restoreIntro')}</p>}
          <input ref={fileRef} className="sr-only" type="file" accept=".jiyuan,application/json" aria-label={t('settings.restoreChoose')} tabIndex={-1} disabled={busy} onChange={(event) => {
            setRestoreFile(event.target.files?.[0] ?? null)
            setRestorePreview(null)
            setError('')
          }} />
          <button className="file-picker" type="button" disabled={busy} onClick={() => fileRef.current?.click()}><Icon name="upload" /><span>{restoreFile ? restoreFile.name : t('settings.restoreChoose')}</span></button>
          <label className="field"><span>{t('settings.backupPassword')}</span><input type="password" value={backupPassword} disabled={busy} maxLength={1024} onChange={(event) => {
            setBackupPassword(event.target.value)
            setRestorePreview(null)
            setError('')
          }} autoComplete="current-password" /></label>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <div className="modal-actions"><button className="button button--secondary" type="button" disabled={busy} onClick={() => setModal(null)}>{t('common.cancel')}</button><button className={`button ${restorePreview ? 'button--danger' : 'button--primary'}`} type="submit" disabled={busy}>{busy ? t(restorePreview ? 'settings.restoreConfirming' : 'settings.restoreInspecting') : t(restorePreview ? 'settings.restoreConfirm' : 'settings.restoreInspect')}</button></div>
        </form>
      </Modal>

      <Modal open={modal === 'privacy'} onClose={() => setModal(null)} title={t('settings.privacyBoundary')} eyebrow={t('settings.privacyEyebrow')}>
        <div className="privacy-copy">
          <h3>{t('settings.privacyWeDo')}</h3>
          <p>{t('settings.privacyDo1')}</p>
          <p>{t('settings.privacyDo2')}</p>
          <h3>{t('settings.privacyKnow')}</h3>
          <p>{t('settings.privacyKnow1')}</p>
          <p>{t('settings.privacyKnow2')}</p>
        </div>
        <div className="modal-actions"><button className="button button--primary" type="button" onClick={() => setModal(null)}>{t('common.understood')}</button></div>
      </Modal>

      <Modal open={modal === 'reset'} onClose={() => setModal(null)} title={t('settings.resetTitle')} preventBackdropClose preventClose={busy}>
        <div className="seal-copy"><p>{t('settings.resetCopy1')}</p><p>{t('settings.resetCopy2')}</p></div>
        <label className="field"><span>{t('settings.resetConfirm', { phrase: t('settings.resetPhrase') })}</span><input value={resetPhrase} disabled={busy} onChange={(event) => setResetPhrase(event.target.value)} autoComplete="off" /></label>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="modal-actions"><button className="button button--secondary" type="button" disabled={busy} onClick={() => setModal(null)}>{t('common.cancel')}</button><button className="button button--danger" type="button" disabled={busy || resetPhrase !== t('settings.resetPhrase')} onClick={async () => {
          setBusy(true); setError('')
          try { await onResetVault() } catch { setError(t('settings.resetError')); setBusy(false) }
        }}>{busy ? t('common.deleteWorking') : t('settings.resetAction')}</button></div>
      </Modal>
    </div>
  )
}
