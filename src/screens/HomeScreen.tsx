import { AppHeader } from '../components/AppHeader'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n'

interface HomeScreenProps {
  onWrite: () => void
  onMailbox: () => void
  onSettings: () => void
  onHelp: () => void
}

export function HomeScreen({ onWrite, onMailbox, onSettings, onHelp }: HomeScreenProps) {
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
              <span>{t('common.writeLetter')}</span>
            </button>
            <button className="text-link home-mailbox-link" type="button" onClick={onMailbox}>
              {t('home.openMailbox')}
            </button>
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
