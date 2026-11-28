import latinRegularUrl from '../assets/fonts/be-vietnam-pro-latin-400-normal.woff?url'
import vietnameseRegularUrl from '../assets/fonts/be-vietnam-pro-vietnamese-400-normal.woff?url'
import latinBoldUrl from '../assets/fonts/be-vietnam-pro-latin-600-normal.woff?url'
import vietnameseBoldUrl from '../assets/fonts/be-vietnam-pro-vietnamese-600-normal.woff?url'
import type { ReportFonts } from './pdfReport'

let cached: Promise<ReportFonts> | null = null

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`font ${url} failed with ${response.status}`)
  return new Uint8Array(await response.arrayBuffer())
}

/** Loads the bundled Be Vietnam Pro subsets once; they are precached for offline use. */
export function loadReportFonts(): Promise<ReportFonts> {
  cached ??= Promise.all([
    fetchBytes(latinRegularUrl),
    fetchBytes(vietnameseRegularUrl),
    fetchBytes(latinBoldUrl),
    fetchBytes(vietnameseBoldUrl),
  ])
    .then(([latinRegular, vietnameseRegular, latinBold, vietnameseBold]) => ({
      regular: { latin: latinRegular, vietnamese: vietnameseRegular },
      bold: { latin: latinBold, vietnamese: vietnameseBold },
    }))
    .catch((error: unknown) => {
      cached = null
      throw error
    })
  return cached
}
