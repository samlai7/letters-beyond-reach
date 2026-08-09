import { Icon } from './Icon'
import { useI18n, type LocalePreference } from '../i18n'

interface AppHeaderProps {
  backLabel?: string
  onBack?: () => void
  onSettings?: () => void
  privacyLabel?: string
  title?: string
  compactTitle?: boolean
  showLanguage?: boolean
}

export function AppHeader({
  backLabel,
  onBack,
  onSettings,
  privacyLabel,
  title,
  compactTitle = false,
  showLanguage = false,
}: AppHeaderProps) {
  const { preference, setPreference, t } = useI18n()
  const displayTitle = title ?? t('app.name')
  const languageLabel = preference === 'system'
    ? t('language.system')
    : preference === 'zh-CN'
      ? t('language.zhCN')
      : preference === 'zh-TW'
        ? t('language.zhTW')
        : t('language.en')

  return (
    <header className={`app-header${compactTitle ? ' app-header--compact' : ''}${onBack ? ' app-header--has-back' : ''}`}>
      <div className="app-header__left">
        {onBack ? (
          <button className="icon-text-button app-header__back" type="button" onClick={onBack} aria-label={backLabel ?? t('common.back')}>
            <Icon name="arrow-left" />
            <span>{backLabel ?? t('common.back')}</span>
          </button>
        ) : null}
        <button
          className="brand-button"
          type="button"
          onClick={onBack}
          aria-label={onBack ? t('header.brandBack', { title: displayTitle, action: backLabel ?? t('common.back') }) : t('app.name')}
          disabled={!onBack}
        >
          {displayTitle}
        </button>
      </div>
      <div className="app-header__right">
        {showLanguage ? (
          <label className="header-language-select">
            <Icon name="globe" />
            <span className="header-language-select__value" aria-hidden="true">{languageLabel}</span>
            <Icon name="chevron-down" />
            <select
              value={preference}
              aria-label={t('language.label')}
              onChange={(event) => setPreference(event.target.value as LocalePreference)}
            >
              <option value="system">{t('language.system')}</option>
              <option value="zh-CN">{t('language.zhCN')}</option>
              <option value="zh-TW">{t('language.zhTW')}</option>
              <option value="en">{t('language.en')}</option>
            </select>
          </label>
        ) : null}
        {privacyLabel ? (
          <span className="header-privacy"><Icon name="lock" /><span className="header-privacy__text">{privacyLabel}</span></span>
        ) : null}
        {onSettings ? (
          <button className="icon-text-button" type="button" onClick={onSettings} aria-label={t('common.openSettings')}>
            <Icon name="settings" />
            <span className="desktop-only">{t('common.settings')}</span>
          </button>
        ) : null}
      </div>
    </header>
  )
}
