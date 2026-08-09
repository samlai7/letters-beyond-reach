import { AppHeader } from '../components/AppHeader'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n'
import type { Letter, Recipient } from '../lib/vault'

interface MailboxScreenProps {
  recipients: Recipient[]
  recipient: Recipient | null
  letters: Letter[]
  showBackupNotice: boolean
  onBack: () => void
  onSettings: () => void
  onWrite: (recipientId?: string) => void
  onAddRecipient: () => void
  onRecipientChange: (recipientId: string) => void
  onOpenLetter: (letterId: string) => void
  onBackup: () => void
  onDismissBackup: () => void
}

export function MailboxScreen({
  recipients,
  recipient,
  letters,
  showBackupNotice,
  onBack,
  onSettings,
  onWrite,
  onAddRecipient,
  onRecipientChange,
  onOpenLetter,
  onBackup,
  onDismissBackup,
}: MailboxScreenProps) {
  const { t, formatDate } = useI18n()
  const recipientLetters = recipient
    ? [...letters]
        .filter((letter) => letter.recipientId === recipient.id && letter.state === 'sealed')
        .sort((a, b) => (b.sealedAt ?? b.updatedAt).localeCompare(a.sealedAt ?? a.updatedAt))
    : []

  return (
    <div className="page page--mailbox">
      <AppHeader onBack={onBack} backLabel={t('common.backHome')} onSettings={onSettings} />
      <main className="mailbox-layout">
        <aside className="mailbox-rail">
          <h2>{t('mailbox.title')}</h2>
          <nav aria-label={t('mailbox.recipientNav')}>
            {recipients.map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === recipient?.id ? 'is-active' : ''}
                onClick={() => onRecipientChange(item.id)}
              >
                {item.displayName}
              </button>
            ))}
          </nav>
          <button className="accent-link" type="button" onClick={onAddRecipient}>
            <Icon name="plus" />{t('common.addRecipient')}
          </button>
        </aside>

        <section className="mailbox-main">
          <div className="mailbox-main__heading">
            <div>
              <p className="eyebrow">{t('mailbox.title')}</p>
              <h1>{recipient ? t('mailbox.headingFor', { name: recipient.displayName }) : t('mailbox.headingEmpty')}</h1>
              <p>{t('mailbox.sealedNote')}</p>
            </div>
            <button className="button button--primary desktop-only" type="button" onClick={() => onWrite(recipient?.id)}>
              {t('common.writeLetter')}
            </button>
          </div>

          {recipients.length > 0 ? (
            <div className="mailbox-mobile-recipient">
              <label>
                <span>{t('common.writingTo')}</span>
                <select value={recipient?.id ?? ''} onChange={(event) => onRecipientChange(event.target.value)}>
                  {recipients.map((item) => <option key={item.id} value={item.id}>{item.displayName}</option>)}
                </select>
                <Icon name="chevron-down" />
              </label>
              <button className="accent-link" type="button" onClick={onAddRecipient}>
                <Icon name="plus" />{t('common.addRecipient')}
              </button>
            </div>
          ) : null}

          {showBackupNotice && letters.length > 0 ? (
            <aside className="backup-notice" aria-label={t('mailbox.backupLabel')}>
              <Icon name="download" />
              <div>
                <h2>{t('mailbox.backupTitle')}</h2>
                <p>{t('mailbox.backupCopy')}</p>
              </div>
              <div className="backup-notice__actions">
                <button className="button button--small button--primary" type="button" onClick={onBackup}>{t('mailbox.backupAction')}</button>
                <button className="quiet-link" type="button" onClick={onDismissBackup}>{t('mailbox.backupLater')}</button>
              </div>
            </aside>
          ) : null}

          {recipientLetters.length > 0 ? (
            <ol className="letter-list">
              {recipientLetters.map((letter) => (
                <li key={letter.id}>
                  <button
                    type="button"
                    aria-label={t('mailbox.openLetter', {
                      title: letter.title || t('common.untitled'),
                      date: formatDate(letter.sealedAt ?? letter.updatedAt),
                    })}
                    onClick={() => onOpenLetter(letter.id)}
                  >
                    <time dateTime={letter.sealedAt ?? letter.updatedAt}>{formatDate(letter.sealedAt ?? letter.updatedAt)}</time>
                    <strong>{letter.title || t('common.untitled')}</strong>
                    <Icon name="chevron-right" />
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <div className="mailbox-empty">
              <Icon name="mailbox" />
              <h2>{t('mailbox.emptyTitle')}</h2>
              <p>{recipient ? t('mailbox.firstLetter', { name: recipient.displayName }) : t('mailbox.firstRecipient')}</p>
              <button className="button button--primary" type="button" onClick={() => onWrite(recipient?.id)}>
                {t('common.writeLetter')}
              </button>
            </div>
          )}
          <p className="mailbox-privacy"><Icon name="lock" />{t('mailbox.privacy')}</p>
        </section>
      </main>
      <div className="mobile-sticky-action">
        <button className="button button--primary" type="button" onClick={() => onWrite(recipient?.id)}>{t('common.writeLetter')}</button>
      </div>
    </div>
  )
}
