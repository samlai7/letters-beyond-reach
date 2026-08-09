import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Icon } from './Icon'
import { useI18n } from '../i18n'

interface ModalProps {
  open: boolean
  title: string
  eyebrow?: string
  children: ReactNode
  onClose: () => void
  closeLabel?: string
  preventBackdropClose?: boolean
  preventClose?: boolean
  className?: string
}

export function Modal({
  open,
  title,
  eyebrow,
  children,
  onClose,
  closeLabel,
  preventBackdropClose = false,
  preventClose = false,
  className = '',
}: ModalProps) {
  const { t } = useI18n()
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className={`modal ${className}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!preventClose) onClose()
      }}
      onClick={(event) => {
        if (!preventClose && !preventBackdropClose && event.target === ref.current) onClose()
      }}
    >
      <div className="modal__panel">
        <div className="modal__heading">
          <div>
            {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
            <h2 id={titleId}>{title}</h2>
          </div>
          <button className="icon-button" type="button" disabled={preventClose} onClick={onClose} aria-label={closeLabel ?? t('common.close')}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
