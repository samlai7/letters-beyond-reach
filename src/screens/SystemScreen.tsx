import { useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n'

interface SystemScreenProps {
  kind?: 'loading' | 'unsupported' | 'storage' | 'corrupt' | 'restore'
  onRetry?: () => void
  onRecover?: (file: File, password: string) => Promise<void>
  onCancelRestore?: () => Promise<void>
  onReset?: () => Promise<void>
}

export function SystemScreen({ kind = 'loading', onRetry, onRecover, onCancelRestore, onReset }: SystemScreenProps) {
  const { t } = useI18n()
  const [file, setFile] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [resetPhrase, setResetPhrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  if (kind === 'loading') {
    return (
      <main className="system-page" aria-busy="true">
        <p className="brand-lockup">{t('app.name')}</p>
        <p>{t('system.loading')}</p>
      </main>
    )
  }

  if (kind === 'corrupt' || kind === 'restore') {
    return (
      <main className="system-page system-page--recovery">
        <Icon name="lock" />
        <h1>{t(kind === 'restore' ? 'system.restorePendingTitle' : 'system.corruptTitle')}</h1>
        <p>{t(kind === 'restore' ? 'system.restorePendingCopy' : 'system.corruptCopy')}</p>
        {kind === 'restore' && onCancelRestore ? (
          <button className="button button--primary system-restore-cancel" type="button" disabled={busy} onClick={async () => {
            setBusy(true); setError('')
            try { await onCancelRestore() }
            catch { setError(t('system.restoreCancelError')); setBusy(false) }
          }}>{busy ? t('system.restoreCancelWorking') : t('system.restoreCancel')}</button>
        ) : null}
        <form className="system-recovery" onSubmit={async (event) => {
          event.preventDefault()
          if (!file) { setError(t('settings.restoreChooseError')); return }
          if (!password) { setError(t('settings.restorePasswordError')); return }
          setBusy(true); setError('')
          try { await onRecover?.(file, password) }
          catch { setError(t('system.recoverError')); setBusy(false) }
        }}>
          <input ref={fileRef} className="sr-only" type="file" accept=".jiyuan,application/json" disabled={busy} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <button className="file-picker" type="button" disabled={busy} onClick={() => fileRef.current?.click()}><Icon name="upload" /><span>{file ? file.name : t('settings.restoreChoose')}</span></button>
          <label className="field"><span>{t('settings.backupPassword')}</span><input type="password" value={password} disabled={busy} maxLength={1024} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <button className={`button ${kind === 'restore' ? 'button--secondary' : 'button--primary'}`} type="submit" disabled={busy}>{busy ? t('settings.restoreVerifying') : t('system.recoverAction')}</button>
        </form>
        <details className="system-reset">
          <summary>{t('system.startOver')}</summary>
          <p>{t(kind === 'restore' ? 'system.restoreResetCopy' : 'system.startOverCopy')}</p>
          <label className="field"><span>{t('system.resetConfirm', { phrase: t('settings.resetPhrase') })}</span><input value={resetPhrase} disabled={busy} onChange={(event) => setResetPhrase(event.target.value)} autoComplete="off" /></label>
          <button className="button button--danger" type="button" disabled={busy || resetPhrase !== t('settings.resetPhrase')} onClick={async () => {
            setBusy(true); setError('')
            try { await onReset?.() } catch { setError(t('settings.resetError')); setBusy(false) }
          }}>{busy ? t('common.deleteWorking') : t('settings.resetAction')}</button>
        </details>
      </main>
    )
  }

  return (
    <main className="system-page">
      <Icon name="lock" />
      <h1>{t(kind === 'unsupported' ? 'system.unsupportedTitle' : 'system.storageTitle')}</h1>
      <p>{t(kind === 'unsupported' ? 'system.unsupportedCopy' : 'system.storageCopy')}</p>
      {onRetry ? <button className="button button--primary" type="button" onClick={onRetry}>{t('system.retry')}</button> : null}
    </main>
  )
}
