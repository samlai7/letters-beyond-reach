import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AppHeader } from '../components/AppHeader'
import { HandwritingCanvas } from '../components/HandwritingCanvas'
import { Icon } from '../components/Icon'
import { Modal } from '../components/Modal'
import { toLocalDateString, useLocalToday } from '../hooks/useLocalToday'
import { useI18n } from '../i18n'
import { hasLetterContent } from '../lib/vault'
import type { Letter, LetterMode, Recipient, Stroke } from '../lib/vault'

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'
export type Letterface = 'hand' | 'clear'

interface EditorScreenProps {
  recipients: Recipient[]
  recipient: Recipient
  draft: Letter
  saveStatus: SaveStatus
  letterface: Letterface
  railCollapsed: boolean
  onBack: () => void
  onSettings: () => void
  onHelp: () => void
  onAddRecipient: () => void
  onRailCollapsedChange: (collapsed: boolean) => void
  onRecipientChange: (recipientId: string) => void
  onDraftChange: (patch: Partial<Pick<Letter, 'body' | 'strokes' | 'mode' | 'canvasAspect'>>) => void
  onRetrySave: () => Promise<void> | void
  onCopyDraft: () => Promise<boolean>
  onSeal: (title?: string) => Promise<void>
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  const { t } = useI18n()
  const text = {
    idle: t('editor.saveIdle'),
    saving: t('editor.saving'),
    saved: t('editor.saved'),
    error: t('editor.unsaved'),
  }[status]

  return (
    <span className={`save-indicator save-indicator--${status}`} role="status">
      {status === 'saved' ? <Icon name="check" /> : null}
      <span>{text}</span>
    </span>
  )
}

export function EditorScreen({
  recipients,
  recipient,
  draft,
  saveStatus,
  letterface,
  railCollapsed,
  onBack,
  onSettings,
  onHelp,
  onAddRecipient,
  onRailCollapsedChange,
  onRecipientChange,
  onDraftChange,
  onRetrySave,
  onCopyDraft,
  onSeal,
}: EditorScreenProps) {
  const { formatDate, locale, t } = useI18n()
  const [sealOpen, setSealOpen] = useState(false)
  const [clearOpen, setClearOpen] = useState(false)
  const [promptOpen, setPromptOpen] = useState(false)
  const [title, setTitle] = useState(draft.title ?? '')
  const [sealError, setSealError] = useState('')
  const [sealing, setSealing] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [copyResult, setCopyResult] = useState<'idle' | 'success' | 'error'>('idle')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const saveErrorRef = useRef<HTMLDivElement>(null)
  const today = useLocalToday()
  const prompts = useMemo(() => [
    t('editor.prompt1'),
    t('editor.prompt2'),
    t('editor.prompt3'),
    t('editor.prompt4'),
    t('editor.prompt5'),
  ], [t])

  const hasContent = hasLetterContent(draft)

  const date = useMemo(() => formatDate(today), [formatDate, today])
  const dateTime = toLocalDateString(today)
  const railToggleLabel = railCollapsed ? t('editor.expandSidebar') : t('editor.collapseSidebar')

  useLayoutEffect(() => {
    const textarea = textareaRef.current
    if (!textarea || draft.mode !== 'typed') return
    let observedWidth = -1
    const resizeToContent = () => {
      observedWidth = textarea.getBoundingClientRect().width
      textarea.style.height = 'auto'
      textarea.style.height = `${Math.max(textarea.scrollHeight, textarea.clientHeight)}px`
    }
    resizeToContent()

    const onWindowResize = () => resizeToContent()
    window.addEventListener('resize', onWindowResize)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(([entry]) => {
      if (Math.abs(entry.contentRect.width - observedWidth) < 0.5) return
      resizeToContent()
    })
    observer?.observe(textarea)
    return () => {
      window.removeEventListener('resize', onWindowResize)
      observer?.disconnect()
    }
  }, [draft.body, draft.mode])

  useEffect(() => {
    setCopyResult('idle')
  }, [draft.body])

  const insertPrompt = (prompt: string) => {
    const textarea = textareaRef.current
    const seed = prompt.replace(/[…\.]+$/, '')
    if (!textarea) {
      onDraftChange({ body: `${draft.body}${draft.body ? '\n\n' : ''}${seed}` })
      return
    }
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const before = draft.body.slice(0, start)
    const after = draft.body.slice(end)
    const spacer = before && !before.endsWith('\n') ? '\n\n' : ''
    const next = `${before}${spacer}${seed}${after}`
    const caret = before.length + spacer.length + seed.length
    onDraftChange({ body: next })
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(caret, caret)
    })
  }

  const setMode = (mode: LetterMode) => {
    onDraftChange({ mode })
  }

  const requestSeal = () => {
    if (saveStatus === 'error') {
      setSealError(t('editor.saveError'))
      saveErrorRef.current?.focus()
      return
    }
    if (!hasContent) {
      setSealError(t('editor.emptyError'))
      if (draft.mode === 'typed') textareaRef.current?.focus()
      return
    }
    setSealError('')
    setSealOpen(true)
  }

  const promptList = (
    <div className="prompt-list">
      {prompts.map((prompt) => (
        <button key={prompt} type="button" onClick={() => insertPrompt(prompt)} disabled={draft.mode !== 'typed'}>
          <span>{prompt}</span><Icon name="chevron-right" />
        </button>
      ))}
      <p>{t('editor.promptNote')}</p>
    </div>
  )

  return (
    <div className="page page--editor">
      <AppHeader
        onBack={onBack}
        onSettings={onSettings}
        privacyLabel={t('editor.localPrivacy')}
      />
      <main className={`editor-layout${railCollapsed ? ' editor-layout--rail-collapsed' : ''}`}>
        <h1 className="sr-only">{t('editor.ariaLetter', { name: recipient.displayName })}</h1>
        <aside className="editor-rail" aria-label={t('editor.sidebarLabel')}>
          <button
            className="editor-rail__toggle"
            type="button"
            aria-expanded={!railCollapsed}
            aria-controls="editor-writing-sidebar-content"
            aria-label={railToggleLabel}
            title={railToggleLabel}
            onClick={() => onRailCollapsedChange(!railCollapsed)}
          >
            <Icon name="chevron-right" />
          </button>
          <div id="editor-writing-sidebar-content" className="editor-rail__content" hidden={railCollapsed}>
            <h2>{t('common.writingTo')}</h2>
            <label className="select-field">
              <span className="sr-only">{t('common.recipient')}</span>
              <select value={recipient.id} onChange={(event) => onRecipientChange(event.target.value)}>
                {recipients.map((item) => <option key={item.id} value={item.id}>{item.displayName}</option>)}
              </select>
              <Icon name="chevron-down" />
            </label>
            <button className="accent-link" type="button" onClick={onAddRecipient}>
              <Icon name="plus" />{t('editor.writeAnother')}
            </button>
            <div className="editor-rail__prompts">
              <h3>{t('editor.promptHeading')}</h3>
              {promptList}
            </div>
            <button className="quiet-link editor-support-link editor-support-link--rail" type="button" onClick={onHelp}>{t('home.support')}</button>
          </div>
        </aside>

        <section className="editor-main" aria-label={t('editor.ariaLetter', { name: recipient.displayName })}>
          <div className="mobile-recipient-row">
            <span>{t('common.writingTo')}</span>
            <label className="mobile-recipient-row__select">
              <span className="sr-only">{t('common.recipient')}</span>
              <select value={recipient.id} onChange={(event) => onRecipientChange(event.target.value)}>
                {recipients.map((item) => <option key={item.id} value={item.id}>{item.displayName}</option>)}
              </select>
              <Icon name="chevron-down" />
            </label>
            <button className="accent-link" type="button" onClick={onAddRecipient}>
              <Icon name="plus" /><span>{t('editor.writeAnother')}</span>
            </button>
          </div>

          <div className={`letter-sheet letter-sheet--${draft.mode} letter-sheet--face-${letterface}`}>
            <time dateTime={dateTime}>{date}</time>
            {draft.mode === 'typed' ? (
              <div className="typed-letter">
                <p className="letter-salutation">{recipient.displayName}{locale === 'en' ? ',' : '：'}</p>
                <textarea
                  ref={textareaRef}
                  value={draft.body}
                  onChange={(event) => onDraftChange({ body: event.target.value })}
                  placeholder={t('editor.startHere')}
                  aria-label={t('editor.bodyLabel')}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                />
              </div>
            ) : (
              <div className="ink-letter">
                {draft.strokes.length === 0 ? (
                  <p className="ink-placeholder" aria-hidden="true">{t('editor.inkPlaceholder')}</p>
                ) : null}
                <HandwritingCanvas
                  strokes={draft.strokes}
                  aspect={draft.canvasAspect}
                  onChange={(strokes, canvasAspect) => onDraftChange({ strokes: strokes as Stroke[], canvasAspect })}
                />
              </div>
            )}

            <div className="letter-sheet__footer">
              <SaveIndicator status={saveStatus} />
              <div className="writing-controls">
                <div className="segmented" role="group" aria-label={t('editor.modeLabel')}>
                  <button type="button" aria-pressed={draft.mode === 'typed'} className={draft.mode === 'typed' ? 'is-active' : ''} onClick={() => setMode('typed')}>
                    {t('editor.typed')}
                  </button>
                  <button type="button" aria-pressed={draft.mode === 'handwritten'} className={draft.mode === 'handwritten' ? 'is-active' : ''} onClick={() => setMode('handwritten')}>
                    {t('editor.handwritten')}
                  </button>
                </div>
                {draft.mode === 'handwritten' ? (
                  <div className="ink-actions">
                    <button type="button" disabled={draft.strokes.length === 0} onClick={() => onDraftChange({ strokes: draft.strokes.slice(0, -1) })}>
                      <Icon name="undo" />{t('editor.undoStroke')}
                    </button>
                    <button type="button" disabled={draft.strokes.length === 0} onClick={() => setClearOpen(true)}>
                      <Icon name="refresh" />{t('editor.rewrite')}
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <div className={`mobile-prompts${promptOpen ? ' is-open' : ''}`}>
            <button type="button" className="mobile-prompts__toggle" aria-expanded={promptOpen} aria-controls="mobile-writing-prompts" onClick={() => setPromptOpen((value) => !value)}>
              <span>{t('editor.promptToggle')}</span><Icon name="chevron-down" />
            </button>
            {promptOpen ? <div id="mobile-writing-prompts">{promptList}</div> : null}
          </div>

          {saveStatus === 'error' ? (
            <div className="editor-save-recovery" role="region" aria-labelledby="editor-save-recovery-title" ref={saveErrorRef} tabIndex={-1}>
              <p id="editor-save-recovery-title" role="alert">{t('editor.saveError')}</p>
              {draft.mode === 'typed' && draft.body.length > 0 ? <p className="editor-save-recovery__privacy">{t('editor.copyPrivacy')}</p> : null}
              <div className="editor-save-recovery__actions">
                <button className="button button--small button--secondary" type="button" disabled={retrying} onClick={async () => {
                  setRetrying(true)
                  try { await onRetrySave() } catch { /* The recovery panel stays visible. */ } finally { setRetrying(false) }
                }}>{t('editor.retrySave')}</button>
                {draft.mode === 'typed' && draft.body.length > 0 ? <button className="quiet-link" type="button" onClick={async () => {
                  const copied = await onCopyDraft()
                  setCopyResult(copied ? 'success' : 'error')
                }}>{t('editor.copyDraft')}</button> : null}
              </div>
              {copyResult !== 'idle' ? <p className={`editor-copy-result editor-copy-result--${copyResult}`} role={copyResult === 'error' ? 'alert' : 'status'}>
                {copyResult === 'success' ? t('editor.copySuccess') : t('editor.copyError')}
              </p> : null}
            </div>
          ) : null}
          {sealError ? <p className="editor-alert" role="alert">{sealError}</p> : null}
          <button className="quiet-link editor-support-link editor-support-link--mobile" type="button" onClick={onHelp}>{t('home.support')}</button>

          <div className="editor-actions">
            <button className="button button--secondary" type="button" onClick={onBack}>{t('editor.putAside')}</button>
            <button className="button button--primary button--ritual" type="button" onClick={requestSeal}>{t('editor.seal')}</button>
          </div>
        </section>
      </main>

      <Modal open={sealOpen} onClose={() => setSealOpen(false)} title={t('editor.sealTitle')} eyebrow={t('editor.sealEyebrow')}>
        <div className="seal-copy">
          <p>{t('editor.sealCopy')}</p>
          {draft.body.trim() && draft.strokes.length > 0 ? <p>{t('editor.sealMixed')}</p> : null}
          <p>{t('editor.sealPrivacy')}</p>
        </div>
        <label className="field">
          <span>{t('editor.titleLabel')} <small>{t('editor.optional')}</small></span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t('editor.titlePlaceholder')}
            maxLength={60}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        {sealError ? <p className="form-error" role="alert">{sealError}</p> : null}
        <div className="modal-actions">
          <button className="button button--secondary" type="button" onClick={() => setSealOpen(false)}>{t('editor.keepWriting')}</button>
          <button
            className="button button--primary button--ritual"
            type="button"
            disabled={sealing}
            onClick={async () => {
              setSealing(true)
              setSealError('')
              try {
                await onSeal(title.trim() || undefined)
              } catch {
                setSealError(t('editor.sealError'))
                setSealing(false)
              }
            }}
          >
            {sealing ? t('editor.sealing') : t('editor.sendFaraway')}
          </button>
        </div>
      </Modal>

      <Modal open={clearOpen} onClose={() => setClearOpen(false)} title={t('editor.clearTitle')}>
        <p className="modal-copy">{t('editor.clearCopy')}</p>
        <div className="modal-actions">
          <button className="button button--secondary" type="button" onClick={() => setClearOpen(false)}>{t('editor.keepInk')}</button>
          <button className="button button--danger" type="button" onClick={() => {
            onDraftChange({ strokes: [] })
            setClearOpen(false)
          }}>{t('editor.clearPage')}</button>
        </div>
      </Modal>
    </div>
  )
}
