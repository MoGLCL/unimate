import { useEffect, useRef, useState } from 'react'
import { Icon } from './interface.jsx'

export function VoiceButton({ copy, language, disabled, onText, onNotice }) {
  const [listening, setListening] = useState(false)
  const current = useRef(null)
  const callbacks = useRef({ onText, onNotice })
  useEffect(() => { callbacks.current = { onText, onNotice } }, [onText, onNotice])

  useEffect(() => {
    if (disabled && current.current) current.current.abort()
  }, [disabled])

  useEffect(() => () => {
    const recognition = current.current
    current.current = null
    recognition?.abort()
  }, [])

  function toggle() {
    if (current.current) {
      current.current.stop()
      return
    }
    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition
    if (!Recognition) return onNotice('voiceUnsupported')

    const recognition = new Recognition()
    recognition.lang = language
    recognition.continuous = true
    recognition.interimResults = false
    recognition.onresult = (event) => {
      if (current.current !== recognition) return
      const parts = []
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) parts.push(event.results[i][0].transcript)
      }
      if (parts.length) callbacks.current.onText(parts.join(' '))
    }
    recognition.onerror = ({ error }) => {
      if (current.current !== recognition || error === 'aborted') return
      const code = ['not-allowed', 'service-not-allowed', 'audio-capture'].includes(error) ? 'voicePermission'
        : error === 'no-speech' ? 'voiceNoSpeech' : 'voiceFailed'
      callbacks.current.onNotice(code)
    }
    recognition.onend = () => {
      if (current.current !== recognition) return
      current.current = null
      setListening(false)
    }
    try {
      onNotice(null)
      current.current = recognition
      recognition.start()
      setListening(true)
    } catch {
      current.current = null
      setListening(false)
      onNotice('voiceFailed')
    }
  }

  return <button type="button" className="round-button composer-add composer-voice" disabled={disabled}
    aria-pressed={listening} aria-label={listening ? copy.stopVoice : copy.startVoice}
    title={listening ? copy.stopVoice : copy.startVoice} onClick={toggle}>
    <Icon name={listening ? 'stop' : 'mic'} />
  </button>
}
