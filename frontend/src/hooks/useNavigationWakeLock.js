import { useEffect } from 'react'

/** Ask the phone to keep its display on while a walk is active. */
export function useNavigationWakeLock(active) {
  useEffect(() => {
    if (!active || !navigator.wakeLock?.request) return

    let lock
    let activeRequest = false
    let retryOnReturn = false
    let stopped = false

    async function acquire() {
      if (stopped || document.visibilityState !== 'visible' || (lock && !lock.released)) return
      if (activeRequest) {
        retryOnReturn = true
        return
      }
      activeRequest = true
      try {
        const requested = await navigator.wakeLock.request('screen')
        if (stopped || document.visibilityState !== 'visible') await requested.release()
        else lock = requested
      } catch {
        // A refusal (for example, low battery) must never interrupt the walk.
      } finally {
        activeRequest = false
        if (retryOnReturn) {
          retryOnReturn = false
          void acquire()
        }
      }
    }

    document.addEventListener('visibilitychange', acquire)
    void acquire()
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', acquire)
      if (lock && !lock.released) void lock.release().catch(() => {})
    }
  }, [active])
}
