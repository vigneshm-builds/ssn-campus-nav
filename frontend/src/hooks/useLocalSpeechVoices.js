import { useEffect, useState } from 'react'

function languageRank(voice) {
  const language = (voice.lang || '').toLowerCase().replaceAll('_', '-')
  if (language === 'en-in') return 0
  if (language === 'en' || language.startsWith('en-')) return 1
  return 2
}

export function readLocalSpeechVoices(synthesis) {
  return (synthesis?.getVoices?.() ?? [])
    .filter(voice => voice.localService === true)
    .sort((a, b) => languageRank(a) - languageRank(b) || Number(!!b.default) - Number(!!a.default))
}

export function useLocalSpeechVoices(synthesis) {
  const [voices, setVoices] = useState(() => readLocalSpeechVoices(synthesis))

  useEffect(() => {
    const refresh = () => setVoices(readLocalSpeechVoices(synthesis))
    synthesis?.addEventListener?.('voiceschanged', refresh)
    refresh()
    return () => synthesis?.removeEventListener?.('voiceschanged', refresh)
  }, [synthesis])

  return voices
}
