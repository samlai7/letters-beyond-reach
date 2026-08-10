import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toLocalDateString, useLocalToday } from './useLocalToday'

describe('useLocalToday', () => {
  let visibilityState: DocumentVisibilityState

  beforeEach(() => {
    vi.useFakeTimers()
    visibilityState = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibilityState)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('formats a local date for an HTML dateTime attribute', () => {
    expect(toLocalDateString(new Date(2026, 0, 2, 23, 59))).toBe('2026-01-02')
  })

  it('rolls over at the next local midnight with one scheduled timer', async () => {
    vi.setSystemTime(new Date(2026, 7, 10, 23, 59, 59, 900))
    const { result } = renderHook(() => useLocalToday())

    expect(toLocalDateString(result.current)).toBe('2026-08-10')
    expect(vi.getTimerCount()).toBe(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(99)
    })
    expect(toLocalDateString(result.current)).toBe('2026-08-10')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(toLocalDateString(result.current)).toBe('2026-08-11')
    expect(vi.getTimerCount()).toBe(1)
  })

  it('resynchronizes after a pageshow resume', () => {
    vi.setSystemTime(new Date(2026, 7, 10, 10))
    const { result } = renderHook(() => useLocalToday())

    vi.setSystemTime(new Date(2026, 7, 11, 9))
    act(() => window.dispatchEvent(new Event('pageshow')))

    expect(toLocalDateString(result.current)).toBe('2026-08-11')
    expect(vi.getTimerCount()).toBe(1)
  })

  it('preserves the date identity on same-day focus and updates it after a missed midnight', () => {
    vi.setSystemTime(new Date(2026, 7, 10, 10))
    const { result } = renderHook(() => useLocalToday())
    const initialToday = result.current

    vi.setSystemTime(new Date(2026, 7, 10, 18))
    act(() => window.dispatchEvent(new Event('focus')))
    expect(result.current).toBe(initialToday)

    vi.setSystemTime(new Date(2026, 7, 11, 9))
    act(() => window.dispatchEvent(new Event('focus')))
    expect(toLocalDateString(result.current)).toBe('2026-08-11')
    expect(vi.getTimerCount()).toBe(1)
  })

  it('resynchronizes when a hidden page becomes visible', () => {
    vi.setSystemTime(new Date(2026, 7, 10, 10))
    const { result } = renderHook(() => useLocalToday())

    visibilityState = 'hidden'
    vi.setSystemTime(new Date(2026, 7, 11, 9))
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    expect(toLocalDateString(result.current)).toBe('2026-08-10')

    visibilityState = 'visible'
    act(() => document.dispatchEvent(new Event('visibilitychange')))

    expect(toLocalDateString(result.current)).toBe('2026-08-11')
    expect(vi.getTimerCount()).toBe(1)
  })

  it('fully cleans up timers and resume listeners in StrictMode', () => {
    vi.setSystemTime(new Date(2026, 7, 10, 10))
    const windowAdd = vi.spyOn(window, 'addEventListener')
    const windowRemove = vi.spyOn(window, 'removeEventListener')
    const documentAdd = vi.spyOn(document, 'addEventListener')
    const documentRemove = vi.spyOn(document, 'removeEventListener')
    const { unmount } = renderHook(() => useLocalToday(), { reactStrictMode: true })

    expect(vi.getTimerCount()).toBe(1)
    unmount()
    expect(vi.getTimerCount()).toBe(0)

    const windowResumeListeners = windowAdd.mock.calls.filter(
      ([type]) => type === 'focus' || type === 'pageshow',
    )
    const documentResumeListeners = documentAdd.mock.calls.filter(
      ([type]) => type === 'visibilitychange',
    )
    for (const [type, listener] of windowResumeListeners) {
      expect(windowRemove).toHaveBeenCalledWith(type, listener)
    }
    for (const [type, listener] of documentResumeListeners) {
      expect(documentRemove).toHaveBeenCalledWith(type, listener)
    }
  })
})
