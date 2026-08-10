import { useEffect, useState } from 'react'

function startOfLocalDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate())
}

/** Returns a local calendar date suitable for an HTML `dateTime` attribute. */
export function toLocalDateString(value: Date = new Date()): string {
  const year = String(value.getFullYear()).padStart(4, '0')
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Keeps the current local calendar day in sync without continuous polling. */
export function useLocalToday(): Date {
  const [today, setToday] = useState(() => startOfLocalDay(new Date()))

  useEffect(() => {
    let midnightTimer: number | undefined

    const syncAndSchedule = () => {
      const now = new Date()
      const nextToday = startOfLocalDay(now)
      setToday((current) => current.getTime() === nextToday.getTime() ? current : nextToday)

      if (midnightTimer !== undefined) window.clearTimeout(midnightTimer)
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      midnightTimer = window.setTimeout(syncAndSchedule, nextMidnight.getTime() - now.getTime())
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') syncAndSchedule()
    }

    syncAndSchedule()
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', syncAndSchedule)
    window.addEventListener('pageshow', syncAndSchedule)

    return () => {
      if (midnightTimer !== undefined) window.clearTimeout(midnightTimer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', syncAndSchedule)
      window.removeEventListener('pageshow', syncAndSchedule)
    }
  }, [])

  return today
}
