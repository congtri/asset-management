import { formatMoney, type FormatMoneyOptions } from '../domain/money'
import { useI18n } from '../i18n'

export function Money({
  value,
  className = '',
  masked = false,
  ...options
}: { value: number; className?: string; masked?: boolean } & FormatMoneyOptions) {
  const { locale, t } = useI18n()
  return (
    <span
      className={`num ${className}`.trim()}
      aria-label={masked ? t('Amount hidden') : undefined}
    >
      {masked ? '***' : formatMoney(value, locale, options)}
    </span>
  )
}
