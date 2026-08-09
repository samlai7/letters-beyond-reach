import { useState } from 'react'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n'

interface UnlockScreenProps {
  onUnlock: (passphrase: string) => Promise<boolean | void>
  onReset: () => void
}

export function UnlockScreen({ onUnlock, onReset }: UnlockScreenProps) {
  const { t } = useI18n()
  const [passphrase, setPassphrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [hasError, setHasError] = useState(false)

  return (
    <main className="unlock-page">
      <section className="unlock-panel" aria-labelledby="unlock-title">
        <div className="unlock-mark" aria-hidden="true"><Icon name="lock" /></div>
        <p className="brand-lockup">{t('app.name')}</p>
        <h1 id="unlock-title">{t('unlock.title')}</h1>
        <p>{t('unlock.copy')}</p>
        <form
          className="form-stack"
          onSubmit={async (event) => {
            event.preventDefault()
            if (!passphrase) return
            setBusy(true)
            setHasError(false)
            try {
              const opened = await onUnlock(passphrase)
              if (opened === false) setBusy(false)
            } catch {
              setHasError(true)
              setBusy(false)
            }
          }}
        >
          <label className="field">
            <span>{t('unlock.passphrase')}</span>
            <input
              type="password"
              value={passphrase}
              disabled={busy}
              maxLength={1024}
              onChange={(event) => setPassphrase(event.target.value)}
              autoComplete="current-password"
              autoFocus
            />
          </label>
          {hasError ? <p className="form-error" role="alert">{t('unlock.error')}</p> : null}
          <button className="button button--primary button--full" type="submit" disabled={!passphrase || busy}>
            {busy ? t('unlock.opening') : t('unlock.open')}
          </button>
        </form>
        <button className="quiet-link" type="button" disabled={busy} onClick={onReset}>{t('unlock.forgot')}</button>
        <p className="unlock-warning">{t('unlock.warning')}</p>
      </section>
    </main>
  )
}
