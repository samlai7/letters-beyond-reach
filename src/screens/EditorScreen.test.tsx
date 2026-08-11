import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n'
import type { Letter, Recipient } from '../lib/vault'
import { EditorScreen } from './EditorScreen'

const recipient: Recipient = {
  id: 'recipient-synthetic-editor',
  displayName: 'Aster',
  revision: 1,
  createdAt: '2026-08-11T00:00:00.000Z',
  updatedAt: '2026-08-11T00:00:00.000Z',
}

function makeDraft(body: string): Letter {
  return {
    id: 'letter-synthetic-editor',
    recipientId: recipient.id,
    mode: 'typed',
    body,
    strokes: [],
    canvasAspect: 1,
    state: 'draft',
    revision: 1,
    createdAt: '2026-08-11T00:00:00.000Z',
    updatedAt: '2026-08-11T00:00:00.000Z',
  }
}

function renderEditor(options: {
  body?: string
  saveStatus?: 'idle' | 'saving' | 'saved' | 'error'
  onRetrySave?: () => Promise<void>
  onCopyDraft?: () => Promise<boolean>
} = {}) {
  const onRetrySave = options.onRetrySave ?? vi.fn(async () => undefined)
  const onCopyDraft = options.onCopyDraft ?? vi.fn(async () => true)
  render(
    <I18nProvider>
      <EditorScreen
        recipients={[recipient]}
        recipient={recipient}
        draft={makeDraft(options.body ?? '[Synthetic Editor Test]')}
        saveStatus={options.saveStatus ?? 'saved'}
        letterface="clear"
        railCollapsed={false}
        onBack={() => {}}
        onSettings={() => {}}
        onHelp={() => {}}
        onAddRecipient={() => {}}
        onRailCollapsedChange={() => {}}
        onRecipientChange={() => {}}
        onDraftChange={() => {}}
        onRetrySave={onRetrySave}
        onCopyDraft={onCopyDraft}
        onSeal={async () => undefined}
      />
    </I18nProvider>,
  )
  return { onRetrySave, onCopyDraft }
}

describe('EditorScreen resilience', () => {
  beforeEach(() => {
    Object.defineProperty(window.navigator, 'languages', { configurable: true, value: ['en-US'] })
    Object.defineProperty(window.navigator, 'language', { configurable: true, value: 'en-US' })
    HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
    HTMLDialogElement.prototype.close = function close() { this.open = false }
  })

  it('grows a long typed letter instead of creating an internal vertical scroller', () => {
    const body = `[Synthetic long letter]\n${'A calm fictional sentence. '.repeat(420)}`
    let syntheticScrollHeight = 4_800
    Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', {
      configurable: true,
      get() { return syntheticScrollHeight },
    })
    renderEditor({ body })

    const textarea = screen.getByRole('textbox', { name: 'Letter' })
    expect(textarea).toHaveStyle({ height: '4800px' })
    expect(textarea).toHaveValue(body)

    syntheticScrollHeight = 7_200
    fireEvent(window, new Event('resize'))
    expect(textarea).toHaveStyle({ height: '7200px' })
  })

  it('offers explicit retry and clipboard recovery while blocking sealing after a save failure', async () => {
    const onRetrySave = vi.fn(async () => undefined)
    const onCopyDraft = vi.fn(async () => true)
    renderEditor({ saveStatus: 'error', onRetrySave, onCopyDraft })

    expect(screen.getByText(/moves the letter out of the encrypted mailbox/i)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Try saving again' }))
    await waitFor(() => expect(onRetrySave).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: 'Copy full letter' }))
    await waitFor(() => expect(onCopyDraft).toHaveBeenCalledTimes(1))
    expect(screen.getByText('The full letter was copied to the system clipboard.')).toBeVisible()

    fireEvent.click(screen.getByRole('button', { name: 'Seal this letter' }))
    expect(screen.queryByRole('dialog', { name: 'Seal this letter?' })).not.toBeInTheDocument()
    expect(screen.getAllByText(/This change has not been saved/).length).toBeGreaterThan(0)
  })
})
