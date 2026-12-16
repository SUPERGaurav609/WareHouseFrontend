import { useState, useEffect, useRef, useCallback } from 'react'
import { Unlock, AlertCircle } from 'lucide-react'
import { apiRequest } from '../services/api'

export default function LoginPage({ onLoginSuccess }) {
  // PIN state
  const [pin, setPin] = useState('')
  const [pinError, setPinError] = useState('')
  const [pinLoading, setPinLoading] = useState(false)
  const [shake, setShake] = useState(false)
  const inputRefs = useRef([])

  useEffect(() => {
    inputRefs.current[0]?.focus()
  }, [])

  // PIN verification — real API call
  const handlePinSubmit = useCallback(async (pinToTest) => {
    const code = (pinToTest || pin).replace(/\s/g, '')
    if (code.length !== 4) {
      setPinError('Please enter a 4-digit PIN')
      return
    }
    setPinLoading(true)
    setPinError('')
    try {
      const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ pin: code }),
      })
      onLoginSuccess?.(data.user, data.token)
    } catch (err) {
      setPinError(err.message || 'Invalid PIN. Please try again.')
      setShake(true)
      setTimeout(() => setShake(false), 500)
      setPin('')
      setTimeout(() => inputRefs.current[0]?.focus(), 100)
    } finally {
      setPinLoading(false)
    }
  }, [pin, onLoginSuccess])

  // Digit change handler for 4-box PIN input
  const handleDigitChange = (idx, e) => {
    if (pinLoading) return
    const rawVal = e.target.value
    const digitsOnly = rawVal.replace(/\D/g, '')

    if (!digitsOnly) {
      // Cleared
      const arr = pin.padEnd(4, ' ').split('')
      arr[idx] = ' '
      const newPin = arr.join('').trimEnd()
      setPin(newPin)
      setPinError('')
      return
    }

    // Pasted or autofilled multiple digits
    if (digitsOnly.length > 1) {
      const code = digitsOnly.slice(0, 4)
      setPin(code)
      setPinError('')
      const nextIdx = Math.min(code.length - 1, 3)
      inputRefs.current[nextIdx]?.focus()
      if (code.length === 4) {
        handlePinSubmit(code)
      }
      return
    }

    // Single digit typed
    const digit = digitsOnly.slice(-1)
    const arr = pin.padEnd(4, ' ').split('')
    arr[idx] = digit
    const nextPin = arr.join('').trimEnd()
    setPin(nextPin)
    setPinError('')

    // Auto-advance focus to next input
    if (idx < 3) {
      inputRefs.current[idx + 1]?.focus()
    }

    // Auto-submit if all 4 digits entered
    const completeCode = arr.join('')
    if (completeCode.length === 4 && !completeCode.includes(' ')) {
      handlePinSubmit(completeCode)
    }
  }

  // Key navigation handler (Backspace, Arrow keys, Enter)
  const handleDigitKeyDown = (idx, e) => {
    if (pinLoading) return

    if (e.key === 'Backspace') {
      if (!pin[idx] || pin[idx] === ' ') {
        if (idx > 0) {
          e.preventDefault()
          const arr = pin.padEnd(4, ' ').split('')
          arr[idx - 1] = ' '
          setPin(arr.join('').trimEnd())
          setPinError('')
          inputRefs.current[idx - 1]?.focus()
        }
      }
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault()
      inputRefs.current[idx - 1]?.focus()
    } else if (e.key === 'ArrowRight' && idx < 3) {
      e.preventDefault()
      inputRefs.current[idx + 1]?.focus()
    } else if (e.key === 'Enter') {
      const cleanCode = pin.replace(/\s/g, '')
      if (cleanCode.length === 4) {
        handlePinSubmit(cleanCode)
      }
    }
  }



  return (
    <div className="min-h-screen w-screen flex items-center justify-center bg-slate-50 select-none">

      {/* Card */}
      <div
        className={`w-full max-w-sm mx-4 bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden transition-transform duration-150 ${shake ? 'animate-shake' : ''}`}
      >
        {/* Card Header */}
        <div className="px-6 pt-7 pb-5 text-center border-b border-slate-100">
          {/* Logo */}
          <div className="w-24 h-18 rounded-xl overflow-hidden mx-auto mb-3 shadow-md border border-slate-200 bg-white flex items-center justify-center">
            <img
              src="/logo.png"
              alt="Warehouse Management Logo"
              className="w-full h-full object-cover"
            />
          </div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Warehouse Management</h1>
          <p className="text-sm text-slate-500 mt-1">Sign in with your PIN to continue</p>
        </div>

        {/* ── PIN LOGIN ── */}
        <div className="px-5 py-6 space-y-5">
            {/* Hint */}
            <p className="text-center text-xs text-slate-500 font-medium">
              Enter your 4-digit PIN
            </p>

            {/* 4 Direct Interactive Input Boxes */}
            <div className="flex items-center justify-center gap-3">
              {[0, 1, 2, 3].map((idx) => (
                <input
                  key={idx}
                  ref={(el) => (inputRefs.current[idx] = el)}
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={1}
                  value={pin[idx] && pin[idx] !== ' ' ? pin[idx] : ''}
                  onChange={(e) => handleDigitChange(idx, e)}
                  onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                  onFocus={(e) => e.target.select()}
                  autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                  className={`w-13 h-13 sm:w-14 sm:h-14 rounded-2xl border-2 text-center text-2xl font-bold transition-all duration-150 outline-none cursor-pointer ${
                    pin[idx] && pin[idx] !== ' '
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-700 shadow-xs'
                      : 'border-slate-300 bg-white text-slate-800 focus:border-indigo-600 focus:ring-4 focus:ring-indigo-500/20 shadow-2xs'
                  }`}
                />
              ))}
            </div>

            {/* Error */}
            {pinError && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs animate-shake">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{pinError}</span>
              </div>
            )}

            {/* Submit button */}
            <button
              type="button"
              disabled={pinLoading || pin.replace(/\s/g, '').length !== 4}
              onClick={() => handlePinSubmit(pin.replace(/\s/g, ''))}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm shadow-indigo-200 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed mt-2"
            >
              {pinLoading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Verifying...
                </>
              ) : (
                <>
                  <Unlock className="w-4 h-4" />
                  Sign In
                </>
              )}
            </button>


          </div>

        {/* Card Footer */}
        <div className="px-5 py-3 border-t border-slate-100 text-center">
          <p className="text-[11px] text-slate-400">
            Warehouse Management System &nbsp;·&nbsp; v1.0.0
          </p>
        </div>
      </div>
    </div>
  )
}
