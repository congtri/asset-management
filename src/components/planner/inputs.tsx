import { useEffect, useState } from 'react'
import {
  formatNumber,
  parseMoneyInput,
  parseSignedNumberInput,
} from '../../domain/money'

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
  const display = (amount: number) => (amount === 0 ? '' : formatNumber(amount, 'vi'))
  const [text, setText] = useState(() => display(value))
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!focused) setText(display(value))
  }, [value, focused])

  return (
    <input
      id={id}
      className="input num"
      inputMode="numeric"
      value={text}
      aria-label={ariaLabel}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false)
        setText(display(value))
      }}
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

function displayPercent(value: number): string {
  return String(Number((value * 100).toFixed(4)))
}

export function PercentInput({
  id,
  value,
  onChange,
  allowEmpty = false,
  ariaLabel,
}: {
  id?: string
  value: number | null
  onChange: (value: number | null) => void
  allowEmpty?: boolean
  ariaLabel?: string
}) {
  const [text, setText] = useState(() =>
    value === null ? '' : displayPercent(value),
  )

  useEffect(() => {
    setText(value === null ? '' : displayPercent(value))
  }, [value])

  return (
    <span className="tool-number">
      <input
        id={id}
        className="input num"
        inputMode="decimal"
        value={text}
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
      <span className="tool-suffix" aria-hidden="true">
        %
      </span>
    </span>
  )
}
