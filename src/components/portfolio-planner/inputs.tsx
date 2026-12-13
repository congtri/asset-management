import { useEffect, useState } from 'react'
import { formatNumber, parseMoneyInput, parseSignedNumberInput } from '../../domain/money'

function displayPercent(value: number | null): string {
  if (value === null) return ''
  return String(Number((value * 100).toFixed(4)))
}

function displayMoneyInput(amount: number): string {
  return amount === 0 ? '' : formatNumber(amount, 'vi')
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
    <span className="tool-number">
      <input
        id={id}
        className="input num"
        inputMode="decimal"
        value={text}
        placeholder={placeholder}
        aria-label={ariaLabel ? `${ariaLabel} (%)` : undefined}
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
  const [text, setText] = useState(() => displayMoneyInput(value))
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!focused) setText(displayMoneyInput(value))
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
        setText(displayMoneyInput(value))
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
