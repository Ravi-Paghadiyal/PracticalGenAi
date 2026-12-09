import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Save,
  Trash2,
  X,
} from 'lucide-react'

function SettingsModal({
  storedApiKey,
  noticeMessage,
  onClose,
  onSaveKey,
  onClearKey,
}) {
  const [keyInput, setKeyInput] = useState(storedApiKey || '')
  const [showKey, setShowKey] = useState(false)
  const [localError, setLocalError] = useState('')
  const inputRef = useRef(null)

  useEffect(() => {
    inputRef.current?.focus()
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const handleSave = (e) => {
    e.preventDefault()
    const trimmed = keyInput.trim()
    if (!trimmed) {
      setLocalError('Please enter a valid Gemini API Key before saving.')
      return
    }
    setLocalError('')
    onSaveKey(trimmed)
  }

  const handleClear = () => {
    setKeyInput('')
    setLocalError('')
    onClearKey()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white border-2 border-black shadow-[8px_8px_0px_0px_#000]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 bg-[#FFE600] border-b-2 border-black flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-4 w-4 text-black" strokeWidth={2.5} />
            <h2
              id="settings-modal-title"
              className="text-sm font-black uppercase tracking-wider text-black"
            >
              API Settings
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings modal"
            className="inline-flex h-7 w-7 items-center justify-center border-2 border-black bg-white text-black hover:bg-black hover:text-white transition cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={2.5} />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSave} className="p-5 space-y-4">
          {noticeMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 border-2 border-black bg-[#FFF9DB] px-3.5 py-2.5 text-xs font-bold text-black shadow-[3px_3px_0px_0px_#000]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={2.5} />
              <p className="leading-relaxed">{noticeMessage}</p>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5 gap-2">
              <label
                htmlFor="gemini-api-key-input"
                className="font-mono text-xs font-bold uppercase tracking-wider text-black"
              >
                Gemini API Key
              </label>
              <span
                className={`inline-flex items-center gap-1.5 border border-black px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  storedApiKey ? 'bg-[#BEF264]' : 'bg-[#FECACA]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    storedApiKey ? 'bg-emerald-700' : 'bg-red-600'
                  }`}
                />
                <span>{storedApiKey ? 'Saved' : 'Not Set'}</span>
              </span>
            </div>

            <div className="flex items-stretch gap-2">
              <input
                ref={inputRef}
                id="gemini-api-key-input"
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={keyInput}
                onChange={(e) => {
                  if (localError) setLocalError('')
                  setKeyInput(e.target.value)
                }}
                placeholder="AIzaSy..."
                className="flex-1 min-w-0 border-2 border-black bg-white px-3 py-2 font-mono text-sm text-black placeholder:text-neutral-400 focus:bg-[#FFFDF0] focus:outline-none focus:shadow-[3px_3px_0px_0px_#000] transition-shadow"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                title={showKey ? 'Hide API key' : 'Show API key'}
                className="inline-flex w-10 shrink-0 items-center justify-center border-2 border-black bg-[#F4F4F0] hover:bg-[#A5F3FC] text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
              >
                {showKey ? (
                  <EyeOff className="h-4 w-4" strokeWidth={2.5} />
                ) : (
                  <Eye className="h-4 w-4" strokeWidth={2.5} />
                )}
              </button>
            </div>

            <p className="mt-2 text-xs font-medium text-neutral-700 leading-relaxed">
              Stored locally in your browser&apos;s{' '}
              <code className="border border-black bg-[#F4F4F0] px-1 py-0.5 font-mono text-[11px]">
                localStorage
              </code>{' '}
              and sent only when generating practicals.
            </p>
          </div>

          {localError && (
            <div
              role="alert"
              className="flex items-start gap-2 border-2 border-black bg-[#FF6B6B] px-3 py-2 text-xs font-bold text-black"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={2.5} />
              <p>{localError}</p>
            </div>
          )}

          {/* Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 border-2 border-black bg-[#BEF264] hover:bg-[#A3E635] px-4 py-2.5 text-xs font-black uppercase tracking-wider text-black shadow-[3px_3px_0px_0px_#000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" strokeWidth={2.5} />
              <span>Save Key</span>
            </button>

            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center justify-center gap-1.5 border-2 border-black bg-white hover:bg-[#FF6B6B] px-4 py-2.5 text-xs font-black uppercase tracking-wider text-black shadow-[3px_3px_0px_0px_#000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={2.5} />
              <span>Remove / Clear Key</span>
            </button>
          </div>

          <div className="border-t-2 border-black pt-3 flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-neutral-700">
              Need a free Gemini key?
            </span>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-mono text-xs font-bold text-black underline decoration-2 underline-offset-2 hover:bg-[#FFE600] px-1 py-0.5 transition"
            >
              <span>Google AI Studio</span>
              <ExternalLink className="h-3 w-3" strokeWidth={2.5} />
            </a>
          </div>
        </form>
      </div>
    </div>
  )
}

export default SettingsModal
