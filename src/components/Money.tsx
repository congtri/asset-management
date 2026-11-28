import { formatMoney, type FormatMoneyOptions } from '../domain/money'
import { useI18n } from '../i18n'

export function Money({
  value,
  className = '',
  ...options
}: { value: number; className?: string } & FormatMoneyOptions) {
  const { locale } = useI18n()
  return <span className={`num ${className}`.trim()}>{formatMoney(value, locale, options)}</span>
}
