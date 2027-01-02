import { useEffect, useState } from 'react'
import { getSavedCampusContent, getSchedule, isScheduleOff, subscribe } from '../data/dataClient'

// Use the shared schedule load to confirm an optional link on a cold visit.
// Other consumers can continue reading the saved snapshot immediately.
export function useScheduleOff({ confirmEnabled = false } = {}) {
  const [off, setOff] = useState(() => (isScheduleOff() ? true : null))
  useEffect(() => {
    let alive = true
    const read = () => { if (alive) setOff(isScheduleOff()) }
    const stop = subscribe('schedule', read)
    const load = confirmEnabled ? getSchedule : getSavedCampusContent
    load().then(read, read)
    return () => { alive = false; stop() }
  }, [confirmEnabled])
  return off
}
