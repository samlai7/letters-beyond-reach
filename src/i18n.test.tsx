import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { beforeEach, describe, expect, it } from 'vitest'
import { I18nProvider, resolveLocale, useI18n, type LocalePreference } from './i18n'
import { HomeScreen } from './screens/HomeScreen'

function Probe() {
  const { formatDate, locale, preference, setPreference, t } = useI18n()
  return (
    <div>
      <output data-testid="locale">{locale}</output>
      <output data-testid="preference">{preference}</output>
      <output data-testid="title">{t('app.name')}</output>
      <output data-testid="date">{formatDate(new Date(2026, 7, 9))}</output>
      <output data-testid="reset">{t('settings.resetPhrase')}</output>
      {(['system', 'zh-CN', 'zh-TW', 'en'] as LocalePreference[]).map((value) => (
        <button key={value} type="button" onClick={() => setPreference(value)}>{value}</button>
      ))}
    </div>
  )
}

function setBrowserLanguages(languages: string[]) {
  Object.defineProperty(window.navigator, 'languages', { configurable: true, value: languages })
  Object.defineProperty(window.navigator, 'language', { configurable: true, value: languages[0] ?? '' })
}

describe('locale resolution', () => {
  it('distinguishes simplified, traditional, and English device locales', () => {
    expect(resolveLocale(['zh-Hant-HK'])).toBe('zh-TW')
    expect(resolveLocale(['zh-SG'])).toBe('zh-CN')
    expect(resolveLocale(['fr-FR', 'en-GB'])).toBe('en')
    expect(resolveLocale(['de-DE'])).toBe('en')
  })
})

describe('I18nProvider', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setBrowserLanguages(['en-US'])
    document.head.innerHTML = [
      '<meta name="description" content="">',
      '<meta name="apple-mobile-web-app-title" content="">',
      '<link rel="manifest" href="/manifest.webmanifest">',
    ].join('')
  })

  it('follows the device, updates metadata, formats dates, and changes immediately', () => {
    render(<I18nProvider><Probe /></I18nProvider>)

    expect(screen.getByTestId('locale')).toHaveTextContent('en')
    expect(screen.getByTestId('title')).toHaveTextContent('Letters Beyond Reach')
    expect(screen.getByTestId('date')).toHaveTextContent('August 9, 2026')
    expect(document.documentElement.lang).toBe('en')
    expect(document.title).toBe('Letters Beyond Reach')
    expect(document.querySelector('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.en.webmanifest')

    fireEvent.click(screen.getByRole('button', { name: 'zh-TW' }))
    expect(screen.getByTestId('locale')).toHaveTextContent('zh-TW')
    expect(screen.getByTestId('title')).toHaveTextContent('寄往遠方')
    expect(screen.getByTestId('reset')).toHaveTextContent('刪除信箱')
    expect(document.documentElement.lang).toBe('zh-TW')
    expect(document.querySelector('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.zh-TW.webmanifest')
    expect(window.localStorage.getItem('jiyuan:locale')).toBe('zh-TW')
  })

  it('restores a manual preference and safely ignores an invalid one', () => {
    window.localStorage.setItem('jiyuan:locale', 'zh-CN')
    const { unmount } = render(<I18nProvider><Probe /></I18nProvider>)
    expect(screen.getByTestId('locale')).toHaveTextContent('zh-CN')
    unmount()

    window.localStorage.setItem('jiyuan:locale', 'unknown')
    render(<I18nProvider><Probe /></I18nProvider>)
    expect(screen.getByTestId('preference')).toHaveTextContent('system')
    expect(screen.getByTestId('locale')).toHaveTextContent('en')
  })

  it('lets people change language directly from the home screen', () => {
    render(
      <I18nProvider>
        <HomeScreen hasDraft={false} onWrite={() => {}} onStartAnother={() => {}} onMailbox={() => {}} onSettings={() => {}} onHelp={() => {}} />
      </I18nProvider>,
    )

    const selector = screen.getByRole('combobox', { name: 'Interface language' })
    expect(selector).toHaveValue('system')

    fireEvent.change(selector, { target: { value: 'zh-CN' } })
    expect(screen.getByRole('combobox', { name: '界面语言' })).toHaveValue('zh-CN')
    expect(document.documentElement.lang).toBe('zh-CN')
    expect(window.localStorage.getItem('jiyuan:locale')).toBe('zh-CN')
  })
})
