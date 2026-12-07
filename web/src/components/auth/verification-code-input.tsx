'use client'

import { useRef } from 'react'

type VerificationCodeInputProps = {
  id: string
  value: string
  onChange: (value: string) => void
  label: string
  disabled?: boolean
}

const CODE_LENGTH = 6

export function VerificationCodeInput({ id, value, onChange, label, disabled = false }: VerificationCodeInputProps) {
  const inputs = useRef<Array<HTMLInputElement | null>>([])
  const digits = Array.from({ length: CODE_LENGTH }, (_, index) => {
    const ch = value[index]
    return ch && /\d/.test(ch) ? ch : ''
  })

  function emit(next: string[]) {
    const trimmed = next.map((d) => (d && /\d/.test(d) ? d : ' ')).join('').trimEnd()
    onChange(trimmed)
  }

  function setDigit(index: number, digit: string) {
    const next = [...digits]
    next[index] = digit
    emit(next)
  }

  function fillCode(rawValue: string, startIndex = 0) {
    const pastedDigits = rawValue.replace(/\D/g, '').slice(0, CODE_LENGTH - startIndex).split('')
    if (!pastedDigits.length) return
    const next = [...digits]
    pastedDigits.forEach((digit, offset) => { next[startIndex + offset] = digit })
    emit(next)
    inputs.current[Math.min(startIndex + pastedDigits.length, CODE_LENGTH - 1)]?.focus()
  }

  return <fieldset disabled={disabled} className="border-0 p-0">
    <legend className="sr-only">{label}</legend>
    <div className="grid grid-cols-6 gap-2 sm:gap-3" role="group" aria-label={label}>
      {digits.map((digit, index) => <input
        key={index}
        ref={element => { inputs.current[index] = element }}
        id={index === 0 ? id : undefined}
        aria-label={`${label}, digit ${index + 1} of ${CODE_LENGTH}`}
        inputMode="numeric"
        autoComplete={index === 0 ? 'one-time-code' : 'off'}
        pattern="[0-9]*"
        value={digit}
        onFocus={event => event.currentTarget.select()}
        onChange={event => {
          const nextValue = event.target.value
          const clean = nextValue.replace(/\D/g, '')
          if (clean.length > 1) {
            // If the user overtyped a single filled box (e.g. "3" -> "37"), take the newly typed digit;
            // if it's a multi-digit autofill/paste (e.g. 6 digits), fill across boxes.
            if (digit && clean.length === 2) {
              const replacement = clean[0] === digit ? clean[1] : clean[0]
              setDigit(index, replacement)
              if (index < CODE_LENGTH - 1) inputs.current[index + 1]?.focus()
            } else {
              fillCode(clean, index)
            }
            return
          }
          setDigit(index, clean)
          if (clean && index < CODE_LENGTH - 1) inputs.current[index + 1]?.focus()
        }}
        onPaste={event => {
          event.preventDefault()
          fillCode(event.clipboardData.getData('text'), index)
        }}
        onKeyDown={event => {
          if (event.key === 'Backspace' && !digit && index > 0) inputs.current[index - 1]?.focus()
          if (event.key === 'ArrowLeft' && index > 0) { event.preventDefault(); inputs.current[index - 1]?.focus() }
          if (event.key === 'ArrowRight' && index < CODE_LENGTH - 1) { event.preventDefault(); inputs.current[index + 1]?.focus() }
        }}
        className="min-h-12 min-w-0 rounded-xl border border-[#c9c6d7] bg-white px-1 text-center text-lg font-medium text-[#211969] outline-none transition focus:border-[#2e2877] focus:ring-2 focus:ring-[#2e2877]/15 disabled:bg-[#f5f4f7] disabled:text-[#8b8794]"
      />)}
    </div>
  </fieldset>
}
