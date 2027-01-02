import { useEffect, useRef } from 'react'
import Icon from './Icon'

export default function NavSettingsPanel({ voice, open, onClose, headingUp, onToggleHeadingUp }) {
  const dialog = useRef(null)
  const { settings, setEnabled, setVolume, setRate, testVoice, supported,
    voices, selectedVoiceURI, setVoiceURI } = voice
  const voiceChoice = voices.some(option => option.voiceURI === settings.voiceURI) ? settings.voiceURI : ''

  useEffect(() => {
    const panel = dialog.current
    if (open) panel.showModal()
    return () => panel.close()
  }, [open])

  return (
    <dialog ref={dialog} className="voice-settings-panel" aria-labelledby="nav-settings-title"
      onCancel={onClose} onClick={event => {
        if (event.target !== event.currentTarget) return
        const rect = event.currentTarget.getBoundingClientRect()
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) onClose()
      }}>
      <div className="voice-settings-header">
        <span id="nav-settings-title">Navigation settings</span>
        <button className="voice-settings-close" onClick={onClose} aria-label="Close settings"><Icon name="close" /></button>
      </div>
      <label className="voice-settings-row voice-toggle-row">
        Rotate map while walking
        <input type="checkbox" checked={headingUp} onChange={onToggleHeadingUp} />
      </label>
      <label className="voice-settings-row voice-toggle-row">
        Voice guidance
        <input type="checkbox" checked={supported && settings.enabled} disabled={!supported}
          onChange={e => setEnabled(e.target.checked)} />
      </label>
      {!supported && <p className="voice-settings-warning">Voice guidance is unavailable in this browser.</p>}
      {supported && settings.enabled && <>
        {supported && voices.length === 0 && (
          <p className="voice-settings-warning">
            <Icon name="warning" size={16} /> No on-device voice is available yet.
          </p>
        )}
        <label className="voice-settings-row">
          <span>Voice</span>
          <select
            className="voice-settings-picker"
            value={voiceChoice}
            disabled={!supported || voices.length === 0}
            onChange={e => setVoiceURI(e.target.value)}
          >
            <option value="">Automatic</option>
            {voices.map(option => (
              <option key={option.voiceURI} value={option.voiceURI}>{option.name} ({option.lang})</option>
            ))}
          </select>
        </label>
        <label className="voice-settings-row">
          <span>Volume <small>{Math.round(settings.volume * 100)}%</small></span>
          <input type="range" min="0" max="1" step="0.05" aria-label="Volume"
            aria-valuetext={Math.round(settings.volume * 100) + '%'}
            value={settings.volume} onChange={e => setVolume(e.target.valueAsNumber)} />
        </label>
        <label className="voice-settings-row">
          <span>Speed <small>{settings.rate.toFixed(1)}×</small></span>
          <input type="range" min="0.5" max="2" step="0.1" aria-label="Speed"
            aria-valuetext={settings.rate + ' times normal speed'}
            value={settings.rate} onChange={e => setRate(e.target.valueAsNumber)} />
        </label>
        <button className="voice-test-btn" onClick={testVoice} disabled={!settings.volume || !selectedVoiceURI}>
          <Icon name="sound" size={16} /> Test voice
        </button>
      </>}
    </dialog>
  )
}
