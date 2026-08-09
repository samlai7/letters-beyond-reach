import { Modal } from './Modal'
import { useI18n } from '../i18n'

interface SupportDialogProps {
  open: boolean
  onClose: () => void
}

export function SupportDialog({ open, onClose }: SupportDialogProps) {
  const { t } = useI18n()

  return (
    <Modal open={open} onClose={onClose} title={t('support.title')} eyebrow={t('support.eyebrow')}>
      <div className="support-copy">
        <p>{t('support.pause')}</p>
        <p>{t('support.emergency')}</p>
        <p>{t('support.boundary')}</p>
      </div>
      <div className="modal-actions">
        <button className="button button--primary" type="button" onClick={onClose}>{t('common.understood')}</button>
      </div>
    </Modal>
  )
}
