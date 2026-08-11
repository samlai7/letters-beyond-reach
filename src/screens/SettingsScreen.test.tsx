import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n'
import { SettingsScreen } from './SettingsScreen'

function renderSettings(overrides: Partial<ComponentProps<typeof SettingsScreen>> = {}) {
  const props: ComponentProps<typeof SettingsScreen> = {
    lockEnabled: false,
    soundEnabled: false,
    letterface: 'clear',
    storagePersistent: false,
    canInstall: false,
    currentMailboxSummary: { recipients: 1, sealedLetters: 1, hasDraft: false },
    onBack: vi.fn(),
    onEnableLock: vi.fn(async () => undefined),
    onChangeLock: vi.fn(async () => undefined),
    onDisableLock: vi.fn(async () => undefined),
    onSoundChange: vi.fn(),
    onLetterfaceChange: vi.fn(),
    onExportBackup: vi.fn(async () => new Blob()),
    onInspectBackup: vi.fn(async () => ({
      exportedAt: '2026-08-11T04:30:00.000Z',
      recipients: 2,
      sealedLetters: 3,
      hasDraft: true,
    })),
    onImportBackup: vi.fn(async () => undefined),
    onRequestPersistence: vi.fn(async () => false),
    onInstall: vi.fn(async () => undefined),
    onResetVault: vi.fn(async () => undefined),
    onHelp: vi.fn(),
    ...overrides,
  }

  render(<I18nProvider><SettingsScreen {...props} /></I18nProvider>)
  fireEvent.click(screen.getByRole('button', { name: /Restore from backup/i }))
  return { props, dialog: screen.getByRole('dialog') }
}

function chooseRestoreInputs(dialog: HTMLElement, password = 'backup-password') {
  const file = new File(['encrypted'], 'letters.jiyuan', { type: 'application/json' })
  const fileInput = dialog.querySelector<HTMLInputElement>('input[type="file"]')
  if (!fileInput) throw new Error('Restore file input is missing')
  fireEvent.change(fileInput, { target: { files: [file] } })
  fireEvent.change(within(dialog).getByLabelText('Backup password'), { target: { value: password } })
  return file
}

function submitRestore(dialog: HTMLElement) {
  const submit = dialog.querySelector<HTMLButtonElement>('button[type="submit"]')
  if (!submit) throw new Error('Restore submit button is missing')
  fireEvent.click(submit)
}

describe('SettingsScreen backup restore', () => {
  beforeEach(() => {
    window.localStorage.clear()
    Object.defineProperty(window.navigator, 'languages', { configurable: true, value: ['en-US'] })
    Object.defineProperty(window.navigator, 'language', { configurable: true, value: 'en-US' })
    HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
    HTMLDialogElement.prototype.close = function close() { this.open = false }
  })

  it('inspects first and replaces the mailbox only after a second confirmation', async () => {
    const onInspectBackup = vi.fn(async () => ({
      exportedAt: '2026-08-11T04:30:00.000Z',
      recipients: 2,
      sealedLetters: 3,
      hasDraft: true,
    }))
    const onImportBackup = vi.fn(async () => undefined)
    const { dialog } = renderSettings({ onInspectBackup, onImportBackup })
    const file = chooseRestoreInputs(dialog)

    submitRestore(dialog)

    await waitFor(() => expect(onInspectBackup).toHaveBeenCalledWith(file, 'backup-password'))
    expect(onImportBackup).not.toHaveBeenCalled()
    expect(dialog.querySelector('.restore-preview')).toBeVisible()
    expect(within(dialog).getByText('2')).toBeVisible()
    expect(within(dialog).getByText('3')).toBeVisible()

    submitRestore(dialog)
    await waitFor(() => expect(onImportBackup).toHaveBeenCalledWith(file, 'backup-password'))
  })

  it('invalidates an inspected preview when the file password changes', async () => {
    const onInspectBackup = vi.fn(async () => ({
      exportedAt: '2026-08-11T04:30:00.000Z',
      recipients: 1,
      sealedLetters: 0,
      hasDraft: false,
    }))
    const onImportBackup = vi.fn(async () => undefined)
    const { dialog } = renderSettings({ onInspectBackup, onImportBackup })
    chooseRestoreInputs(dialog)

    submitRestore(dialog)
    await waitFor(() => expect(dialog.querySelector('.restore-preview')).toBeVisible())

    fireEvent.change(within(dialog).getByLabelText('Backup password'), { target: { value: 'changed-password' } })
    expect(dialog.querySelector('.restore-preview')).not.toBeInTheDocument()
    expect(onImportBackup).not.toHaveBeenCalled()
  })

  it('clears the selected file, password, and preview after the dialog closes', async () => {
    const { dialog } = renderSettings()
    chooseRestoreInputs(dialog)
    submitRestore(dialog)
    await waitFor(() => expect(dialog.querySelector('.restore-preview')).toBeVisible())

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(dialog).not.toHaveAttribute('open'))
    fireEvent.click(screen.getByRole('button', { name: /Restore from backup/i }))

    expect(dialog.querySelector('.restore-preview')).not.toBeInTheDocument()
    expect(within(dialog).getByLabelText('Backup password')).toHaveValue('')
    expect(dialog.querySelector<HTMLInputElement>('input[type="file"]')).toHaveValue('')
  })
})
