import { useState } from 'react'
import { AppHeader } from '../components/AppHeader'
import { HandwritingCanvas } from '../components/HandwritingCanvas'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n'
import { Modal } from '../components/Modal'
import { PrintableHandwriting } from '../components/PrintableHandwriting'
import type { Letter, Recipient } from '../lib/vault'
import type { Letterface } from './EditorScreen'

interface ReaderScreenProps {
  letter: Letter
  recipient: Recipient
  letterface: Letterface
  onBack: () => void
  onHome: () => void
  onSettings: () => void
  onPostscript: () => void
  onDelete: () => Promise<void>
}

export function ReaderScreen({
  letter,
  recipient,
  letterface,
  onBack,
  onHome,
  onSettings,
  onPostscript,
  onDelete,
}: ReaderScreenProps) {
  const { locale, t, formatDate } = useI18n()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const hasTypedPage = letter.body.trim().length > 0
  const hasHandwrittenPage = letter.strokes.some((stroke) => stroke.points.length > 0)
  const mixed = hasTypedPage && hasHandwrittenPage
  const sealedAt = letter.sealedAt ?? letter.updatedAt
  const canvasAspect = Number.isFinite(letter.canvasAspect) && letter.canvasAspect > 0
    ? letter.canvasAspect
    : 1
  return (
    <div className="page page--reader">
      <AppHeader onBack={onBack} backLabel={t('reader.back')} privacyLabel={t('reader.sealedHere')} onSettings={onSettings} />
      <main className="reader-main">
        <header className="reader-heading">
          <p className="eyebrow">{t('reader.eyebrow', { name: recipient.displayName })}</p>
          <h1>{letter.title || t('common.untitled')}</h1>
          <p>{t('reader.locked')}</p>
        </header>
        <header className="print-letter-heading print-only">
          <p className="print-letter-brand">{t('app.name')}</p>
          <p className="print-letter-recipient">{t('reader.eyebrow', { name: recipient.displayName })}</p>
          {letter.title ? <h1>{letter.title}</h1> : null}
        </header>
        <div className="reading-stack">
          {hasTypedPage ? <article className={`reading-sheet reading-sheet--typed reading-sheet--face-${letterface}`}>
            <time className="reading-date" dateTime={sealedAt}>{formatDate(sealedAt)}</time>
            <div className="reading-copy">
              <p className="letter-salutation">{recipient.displayName}{locale === 'en' ? ',' : '：'}</p>
              <p>{letter.body}</p>
            </div>
          </article> : null}
          {hasHandwrittenPage ? <div className={`reading-handwritten-page${mixed ? ' reading-handwritten-page--after-typed' : ''}`}>
            {mixed ? <p className="reader-page-label">{t('reader.handwrittenPage')}</p> : null}
            <article className="reading-sheet reading-sheet--handwritten">
              {!hasTypedPage ? <time className="reading-date" dateTime={sealedAt}>{formatDate(sealedAt)}</time> : null}
              {mixed ? <div className="print-handwritten-meta print-only">
                <span>{t('reader.handwrittenPage')}</span>
                <time dateTime={sealedAt}>{formatDate(sealedAt)}</time>
              </div> : null}
              <HandwritingCanvas strokes={letter.strokes} aspect={letter.canvasAspect} readOnly />
              <PrintableHandwriting strokes={letter.strokes} aspect={canvasAspect} />
            </article>
          </div> : null}
        </div>
        <p className="reader-print-note"><Icon name="lock" />{t('reader.printPrivacy')}</p>
        <div className="reader-actions">
          <button className="button button--primary" type="button" onClick={onPostscript}>{t('reader.postscript')}</button>
          <button className="button button--secondary" type="button" onClick={() => window.print()}>
            <Icon name="download" />{t('reader.print')}
          </button>
          <button className="button button--secondary button--danger-text" type="button" onClick={() => setDeleteOpen(true)}>
            <Icon name="trash" />{t('reader.delete')}
          </button>
          <button className="text-link" type="button" onClick={onHome}>{t('common.home')}</button>
        </div>
      </main>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title={t('reader.deleteTitle')} preventBackdropClose preventClose={deleting}>
        <div className="seal-copy">
          <p>{t('reader.deleteCopy')}</p>
          <p>{t('reader.deleteBackup')}</p>
        </div>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="modal-actions">
          <button className="button button--secondary" type="button" disabled={deleting} onClick={() => setDeleteOpen(false)}>{t('reader.keep')}</button>
          <button
            className="button button--danger"
            type="button"
            disabled={deleting}
            onClick={async () => {
              setDeleting(true)
              setError('')
              try {
                await onDelete()
              } catch {
                setError(t('reader.deleteError'))
                setDeleting(false)
              }
            }}
          >
            {deleting ? t('common.deleteWorking') : t('reader.delete')}
          </button>
        </div>
      </Modal>
    </div>
  )
}
