import { useState } from 'react'
import { db } from '../db/db'
import { buildReportModel, reportFileName, type ReportScope } from '../domain/reportPdf'
import { periodLabel, currentPeriod } from '../domain/periods'
import { useI18n } from '../i18n'
import { downloadBlob } from '../lib/download'
import { loadReportFonts } from '../lib/reportFonts'
import { useApp } from '../store/app'
import { useToast } from './toast'
import { Button, Modal } from './ui'

export function ExportPdfDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, locale } = useI18n()
  const { settings } = useApp()
  const { showToast } = useToast()
  const [scope, setScope] = useState<ReportScope>('quarter')
  const [busy, setBusy] = useState(false)

  const exportPdf = async () => {
    setBusy(true)
    try {
      const [assets, liabilities, activities, snapshots, fonts, { renderReportPdf }] = await Promise.all([
        db.assets.toArray(),
        db.liabilities.toArray(),
        db.activities.toArray(),
        db.snapshots.toArray(),
        loadReportFonts(),
        import('../lib/pdfReport'),
      ])
      const model = buildReportModel({
        scope,
        assets,
        liabilities,
        activities,
        snapshots,
        showSurplusInNetWorthChange:
          settings?.showSurplusInNetWorthChange !== false,
      })
      const bytes = await renderReportPdf(model, { fonts, t, locale })
      downloadBlob(
        reportFileName(model),
        new Blob([bytes as BlobPart], { type: 'application/pdf' }),
      )
      onClose()
      showToast(t('PDF report downloaded'))
    } catch {
      showToast(t('Could not create the PDF. Try again.'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const options: Array<{ value: ReportScope; label: string; description: string }> = [
    {
      value: 'quarter',
      label: t('Current quarter'),
      description: t('{period}: totals, allocation, net-worth bridge, activity and holdings.', {
        period: periodLabel(currentPeriod(), locale),
      }),
    },
    {
      value: 'full',
      label: t('Full report'),
      description: t('Net worth, allocation, all-time activity, every holding and snapshot history.'),
    },
  ]

  return (
    <Modal
      open={open}
      title={t('Export PDF')}
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button icon="download" loading={busy} onClick={() => void exportPdf()}>
            {t('Download PDF')}
          </Button>
        </>
      }
    >
      <div className="form">
        {options.map((option) => (
          <label className="check" key={option.value}>
            <input
              type="radio"
              name="export-scope"
              value={option.value}
              checked={scope === option.value}
              onChange={() => setScope(option.value)}
            />
            <span>
              <strong>{option.label}</strong>
              <small>{option.description}</small>
            </span>
          </label>
        ))}
        <p className="muted small">
          {t('The PDF is created on this device. Nothing is uploaded.')}
        </p>
      </div>
    </Modal>
  )
}
