import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n'
import { SystemScreen } from './SystemScreen'

describe('interrupted restore screen', () => {
  beforeEach(() => {
    window.localStorage.clear()
    Object.defineProperty(window.navigator, 'languages', {
      configurable: true,
      value: ['en-US'],
    })
    Object.defineProperty(window.navigator, 'language', {
      configurable: true,
      value: 'en-US',
    })
  })

  it('offers a non-destructive way to reopen the original mailbox', async () => {
    const cancelRestore = vi.fn(async () => undefined)
    render(
      <I18nProvider>
        <SystemScreen
          kind="restore"
          onCancelRestore={cancelRestore}
          onRecover={async () => undefined}
          onReset={async () => undefined}
        />
      </I18nProvider>,
    )

    expect(screen.getByRole('heading', { name: 'A mailbox restore did not finish' })).toBeVisible()
    expect(screen.getByText(/original mailbox is still in this browser/i)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel restore and reopen original' }))
    await waitFor(() => expect(cancelRestore).toHaveBeenCalledTimes(1))
  })
})
