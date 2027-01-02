import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocalSpeechVoices } from './useLocalSpeechVoices'

const STORAGE_KEY = 'ssn-nav-voice-settings-v2'
const DEFAULT_SETTINGS = { enabled: false, volume: 1, rate: 1, voiceURI: '' }
const EARLY_M = 60
const SKIP_EARLY_M = 25
const ACTION_M = 12
const CLOSE_TURNS_M = 22
const LONG_STRAIGHT_M = 120
const STRAIGHT_REMINDER_MS = 150_000

function directionText(dir) {
  switch (dir) {
    case 'slight left': return 'Bear left'
    case 'slight right': return 'Bear right'
    case 'left': return 'Turn left'
    case 'right': return 'Turn right'
    case 'u-turn': return 'Make a U-turn'
    default: return 'Continue straight'
  }
}

const turnKey = turn => [turn.lat.toFixed(5), turn.lng.toFixed(5), turn.direction].join(',')
const roundedDistance = distance => Math.max(5, Math.round(distance / 5) * 5)

function followingTurn(turn, next) {
  return next && next.distanceM - turn.distanceM <= CLOSE_TURNS_M ? next : null
}

function turnPrompt(turn, next, now) {
  const direction = directionText(turn.direction)
  const first = now
    ? `${direction} now`
    : `In ${roundedDistance(turn.distanceM)} meters, ${direction.toLowerCase()}`
  return next ? `${first}, then ${directionText(next.direction).toLowerCase()}.` : `${first}.`
}

function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(STORAGE_KEY)) }
  } catch {
    return DEFAULT_SETTINGS
  }
}

function newTrip(plan = null) {
  return {
    plan, early: new Set(), confirmed: new Set(), lastDistanceThreshold: Infinity,
    arrived: false, offRoute: false, needsIntro: false, straightAt: Date.now(),
  }
}

export function useVoiceGuidance({
  tracking, hasRoute, remainingDist, turns, turnPlan, offRoute, arrived = false, destinationName,
}) {
  const [settings, setSettings] = useState(loadSettings)
  const synthesis = typeof window === 'undefined' ? null : window.speechSynthesis
  const supported = !!synthesis && typeof SpeechSynthesisUtterance === 'function'
  const voices = useLocalSpeechVoices(synthesis)
  const voice = voices.find(candidate => candidate.voiceURI === settings.voiceURI) ?? voices[0]
  const trip = useRef(null)

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)) } catch { /* storage unavailable */ }
  }, [settings])

  const cancel = useCallback(() => { synthesis?.cancel() }, [synthesis])
  useEffect(() => cancel, [cancel])

  const speakRaw = useCallback((text, interrupt = false) => {
    if (!supported || !voice) return false
    if (interrupt) cancel()
    else if (synthesis.speaking || synthesis.pending) return false
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice
    utterance.volume = settings.volume
    utterance.rate = settings.rate
    synthesis.speak(utterance)
    return true
  }, [cancel, settings.rate, settings.volume, supported, synthesis, voice])

  const speak = useCallback((text, interrupt) => settings.enabled && speakRaw(text, interrupt), [settings.enabled, speakRaw])

  const speakIntro = useCallback((state, name, distance, [turn, next]) => {
    const straightM = turn?.distanceM ?? distance
    const intro = name ? `Starting directions to ${name}.` : 'Starting directions.'
    const following = turn && followingTurn(turn, next)
    if (turn && turn.distanceM <= ACTION_M) {
      if (!speak(`${intro} ${turnPrompt(turn, following, true)}`, true)) return false
      state.confirmed.add(turnKey(turn))
      if (following) state.early.add(turnKey(following))
      return true
    }
    if (turn && turn.distanceM > SKIP_EARLY_M && turn.distanceM <= EARLY_M) {
      if (!speak(`${intro} ${turnPrompt(turn, following, false)}`, true)) return false
      state.early.add(turnKey(turn))
      if (following) state.early.add(turnKey(following))
      return true
    }
    const straight = straightM >= LONG_STRAIGHT_M ? ` Go straight for ${roundedDistance(straightM)} meters.` : ''
    return speak(intro + straight, true)
  }, [speak])

  const announceNavigationStart = useCallback((name, distance, plan) => {
    const state = newTrip(plan)
    trip.current = state
    state.needsIntro = settings.enabled && !speakIntro(state, name, distance, plan)
  }, [settings.enabled, speakIntro])

  useEffect(() => {
    if (!tracking || !hasRoute || remainingDist == null || !settings.enabled) return

    const state = { ...(trip.current ?? newTrip(turnPlan)) }
    trip.current = state
    const [turn, next] = turns
    const key = turn && turnKey(turn)
    if (state.plan !== turnPlan) {
      // A reroute can leave the same maneuver directly ahead.
      state.early = new Set(key && state.early.has(key) ? [key] : [])
      state.confirmed = new Set(key && state.confirmed.has(key) ? [key] : [])
      state.plan = turnPlan
      state.offRoute = false
    }

    if (arrived) {
      if (!state.arrived) state.arrived = speak(`You have arrived at ${destinationName || 'your destination'}.`, true)
      return
    }

    if (offRoute) {
      if (!state.offRoute) state.offRoute = speak('Off route. Recalculating.')
      return
    }
    state.offRoute = false
    if (state.needsIntro && speakIntro(state, destinationName, remainingDist, turns)) {
      state.needsIntro = false
      state.straightAt = Date.now()
      return
    }

    if (turn?.distanceM <= SKIP_EARLY_M) {
      state.early.add(key)
      if (turn.distanceM <= ACTION_M && !state.confirmed.has(key)) {
        const following = followingTurn(turn, next)
        if (speak(turnPrompt(turn, following, true), true)) {
          state.confirmed.add(key)
          if (following) state.early.add(turnKey(following))
          state.straightAt = Date.now()
        }
      }
      return
    }

    if (turn?.distanceM <= EARLY_M && !state.early.has(key)) {
      const following = followingTurn(turn, next)
      if (speak(turnPrompt(turn, following, false))) {
        state.early.add(key)
        if (following) state.early.add(turnKey(following))
      }
      return
    }

    if (remainingDist <= 200) {
      const threshold = remainingDist <= 100 ? 100 : 200
      if (threshold < state.lastDistanceThreshold &&
        speak(`You are ${Math.round(remainingDist)} meters from ${destinationName || 'your destination'}.`)) {
        state.lastDistanceThreshold = threshold
        return
      }
    }

    const straightM = turn?.distanceM ?? remainingDist
    if (straightM >= LONG_STRAIGHT_M && Date.now() - state.straightAt >= STRAIGHT_REMINDER_MS) {
      const ahead = turn ? 'the next turn' : destinationName || 'your destination'
      if (speak(`Keep going straight. ${roundedDistance(straightM)} meters to ${ahead}.`)) {
        state.straightAt = Date.now()
      }
    }
  }, [arrived, destinationName, hasRoute, offRoute, remainingDist, settings.enabled, speak, speakIntro, tracking, turnPlan, turns])

  const setEnabled = useCallback((enabled) => {
    setSettings(value => ({ ...value, enabled }))
    if (!enabled) cancel()
    else if (hasRoute && !arrived) speakRaw('Voice guidance is on.', true)
  }, [arrived, cancel, hasRoute, speakRaw])
  const setVolume = useCallback((volume) => setSettings(value => ({ ...value, volume: Math.min(1, Math.max(0, volume)) })), [])
  const setRate = useCallback((rate) => setSettings(value => ({ ...value, rate: Math.min(2, Math.max(0.5, rate)) })), [])
  const setVoiceURI = useCallback((voiceURI) => setSettings(value => ({ ...value, voiceURI })), [])
  const testVoice = useCallback(() => speakRaw('In 60 meters, turn left.', true), [speakRaw])

  return {
    supported, settings, voices, selectedVoiceURI: voice?.voiceURI ?? '',
    setEnabled, setVolume, setRate, setVoiceURI,
    testVoice, announceNavigationStart, speak, cancel,
  }
}
