import { AppHeader } from '../components/AppHeader'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n'

interface CompletionScreenProps {
  onHome: () => void
  onMailbox: () => void
}

export function CompletionScreen({ onHome, onMailbox }: CompletionScreenProps) {
  const { t } = useI18n()

  return (
    <div className="page page--completion">
      <AppHeader onBack={onHome} backLabel={t('common.home')} privacyLabel={t('common.savedHere')} />
      <main className="completion-main">
        <div className="completion-mark" aria-hidden="true"><Icon name="check" /></div>
        <h1>{t('completion.title')}</h1>
        <p>{t('completion.copy')}</p>
        <div className="completion-actions">
          <button className="button button--primary" type="button" onClick={onHome}>{t('completion.home')}</button>
          <button className="text-link" type="button" onClick={onMailbox}>{t('completion.openMailbox')}</button>
        </div>
      </main>
    </div>
  )
}
