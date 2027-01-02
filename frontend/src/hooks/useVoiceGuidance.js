import { useCallback, useEffect, useRef, useState } from 'react'
import { computeUpcomingTurn } from '../utils/geo'
import { nextPrompt } from './voicePrompts.js'

const STORAGE_KEY = 'ssn-nav-voice-settings-v2'
const DEFAULT_SETTINGS = { enabled: false, volume: 1, rate: 1 }

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return {
      enabled: saved?.enabled === true,
      volume: Number.isFinite(saved?.volume) ? Math.min(1, Math.max(0, saved.volume)) : 1,
      rate: Number.isFinite(saved?.rate) ? Math.min(2, Math.max(0.5, saved.rate)) : 1,
    }
  } catch { return DEFAULT_SETTINGS }
}

export function useVoiceGuidance({ tracking, hasRoute, remainingDist, remainingPath, offRoute, arrived, recalcVersion }) {
  const [settings, setSettings] = useState(loadSettings)
  const supported = typeof window !== 'undefined' && !!window.speechSynthesis &&
    typeof window.SpeechSynthesisUtterance === 'function'
  const trip = useRef({})

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)) } catch { /* private browsing */ }
  }, [settings])

  const cancel = useCallback(() => {
    if (supported) window.speechSynthesis.cancel()
  }, [supported])

  const speak = useCallback((text, sample = false) => {
    if (!supported || !settings.enabled || !settings.volume) return
    const utter = new SpeechSynthesisUtterance(text)
    utter.lang = 'en-IN'
    utter.volume = settings.volume
    utter.rate = settings.rate
    // Replace stale directions rather than building a queue while walking.
    if (!sample) cancel()
    window.speechSynthesis.speak(utter)
  }, [supported, settings, cancel])

  useEffect(() => () => {
    cancel()
    trip.current = {}
  }, [cancel])

  useEffect(() => {
    if (!supported || !settings.enabled || !settings.volume || !hasRoute || !tracking) {
      if (trip.current.started) cancel()
      trip.current = {}
      return
    }
    const text = nextPrompt(trip.current, {
      arrived, offRoute, recalcVersion, remainingDist,
      turn: computeUpcomingTurn(remainingPath),
    })
    if (text) speak(text)
  }, [supported, settings, tracking, hasRoute, remainingPath, remainingDist, offRoute, arrived, recalcVersion, speak, cancel])

  return {
    supported, settings, cancel,
    setEnabled(enabled) {
      if (!enabled) cancel()
      setSettings(s => ({ ...s, enabled }))
    },
    setVolume(volume) {
      if (!volume) cancel()
      setSettings(s => ({ ...s, volume }))
    },
    setRate: rate => setSettings(s => ({ ...s, rate })),
    testVoice() {
      if (!window.speechSynthesis.pending) {
        speak('This is a sample of your navigation voice.', true)
      }
    },
  }
}
