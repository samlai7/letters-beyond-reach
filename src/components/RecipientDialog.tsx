import { useEffect, useId, useRef, useState } from 'react'
import { Modal } from './Modal'
import { Icon } from './Icon'
import { useI18n } from '../i18n'

interface RecipientDialogProps {
  open: boolean
  onClose: () => void
  onCreate: (displayName: string) => Promise<void> | void
  submitLabel?: string
}

export function RecipientDialog({ open, onClose, onCreate, submitLabel }: RecipientDialogProps) {
  const { t } = useI18n()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'empty' | 'save' | ''>('')
  const inputRef = useRef<HTMLInputElement>(null)
  const noteId = useId()
  const errorId = useId()

  useEffect(() => {
    if (open) {
      setName('')
      setError('')
      window.setTimeout(() => inputRef.current?.focus(), 30)
    }
  }, [open])

  return (
    <Modal open={open} onClose={onClose} title={t('recipient.title')} className="recipient-dialog">
      <form
        className="form-stack"
        onSubmit={async (event) => {
          event.preventDefault()
          const cleanName = name.trim()
          if (!cleanName) {
            setError('empty')
            return
          }
          setBusy(true)
          setError('')
          try {
            await onCreate(cleanName)
            onClose()
          } catch {
            setError('save')
          } finally {
            setBusy(false)
          }
        }}
      >
        <p className="recipient-dialog__intro">{t('recipient.intro')}</p>
        <label className="field recipient-field">
          <span>{t('recipient.label')}</span>
          <input
            ref={inputRef}
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={`${noteId}${error ? ` ${errorId}` : ''}`}
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <p className="form-note" id={noteId}><Icon name="lock" />{t('common.savedHereSentence')}</p>
        {error ? <p className="form-error" id={errorId} role="alert">{t(error === 'empty' ? 'recipient.empty' : 'recipient.saveError')}</p> : null}
        <div className="modal-actions">
          <button className="button button--secondary" type="button" onClick={onClose}>{t('common.cancel')}</button>
          <button className="button button--primary" type="submit" disabled={busy}>
            {busy ? t('recipient.saving') : (submitLabel ?? t('recipient.start'))}
          </button>
        </div>
      </form>
    </Modal>
  )
}
