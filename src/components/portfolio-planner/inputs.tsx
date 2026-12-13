import { useEffect, useState } from 'react'
import { parseMoneyInput, parseSignedNumberInput } from '../../domain/money'

function displayPercent(value: number | null): string {
  if (value === null) return ''
  return String(Number((value * 100).toFixed(4)))
}

export function PercentInput({
  id,
  value,
  onChange,
  allowEmpty = false,
  placeholder,
  ariaLabel,
}: {
  id?: string
  value: number | null
  onChange: (value: number | null) => void
  allowEmpty?: boolean
  placeholder?: string
  ariaLabel?: string
}) {
  const [text, setText] = useState(() => displayPercent(value))

  useEffect(() => {
    setText(displayPercent(value))
  }, [value])

  return (
    <input
      id={id}
      className="input num"
      inputMode="decimal"
      value={text}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(event) => {
        const next = event.target.value
        setText(next)
        if (!next.trim()) {
          onChange(allowEmpty ? null : 0)
          return
        }
        const parsed = parseSignedNumberInput(next)
        if (parsed !== null) onChange(parsed / 100)
      }}
    />
  )
}

export function MoneyInput({
  id,
  value,
  onChange,
  ariaLabel,
}: {
  id?: string
  value: number
  onChange: (value: number) => void
  ariaLabel?: string
}) {
  const [text, setText] = useState(() => (value === 0 ? '' : String(Math.round(value))))

  useEffect(() => {
    setText(value === 0 ? '' : String(Math.round(value)))
  }, [value])

  return (
    <input
      id={id}
      className="input num"
      inputMode="numeric"
      value={text}
      aria-label={ariaLabel}
      onChange={(event) => {
        const next = event.target.value
        setText(next)
        if (!next.trim()) {
          onChange(0)
          return
        }
        const parsed = parseMoneyInput(next)
        if (parsed !== null) onChange(parsed)
      }}
    />
  )
}
