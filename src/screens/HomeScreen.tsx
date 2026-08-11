import { AppHeader } from '../components/AppHeader'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n'

interface HomeScreenProps {
  hasDraft: boolean
  onWrite: () => void
  onStartAnother: () => void
  onMailbox: () => void
  onSettings: () => void
  onHelp: () => void
}

export function HomeScreen({ hasDraft, onWrite, onStartAnother, onMailbox, onSettings, onHelp }: HomeScreenProps) {
  const { t } = useI18n()

  return (
    <div className="page page--home">
      <AppHeader onSettings={onSettings} showLanguage />
      <main className="home-main">
        <section className="home-copy" aria-labelledby="home-title">
          <h1 id="home-title">
            <span>{t('home.titleFirst')}</span>
            <span>{t('home.titleSecond')}</span>
          </h1>
          <p className="home-copy__sub">{t('home.intro')}</p>
          <div className="home-actions">
            <button className="button button--primary button--wide-mobile" type="button" onClick={onWrite}>
              <span>{hasDraft ? t('home.continueDraft') : t('common.writeLetter')}</span>
            </button>
            {hasDraft ? <p className="home-draft-note"><Icon name="check" />{t('home.draftSaved')}</p> : null}
            <div className="home-secondary-actions">
              {hasDraft ? <button className="text-link" type="button" onClick={onStartAnother}>{t('home.startAnother')}</button> : null}
              <button className="text-link home-mailbox-link" type="button" onClick={onMailbox}>
                {t('home.openMailbox')}
              </button>
            </div>
          </div>
        </section>
      </main>
      <footer className="home-footer">
        <p><Icon name="lock" />{t('home.privacy')}</p>
        <button className="quiet-link" type="button" onClick={onHelp}>{t('home.support')}</button>
      </footer>
    </div>
  )
}
