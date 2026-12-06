import { deflateSync } from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'public')
mkdirSync(outDir, { recursive: true })

const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c >>> 0
}

function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii')
  const body = Buffer.concat([typeBuf, data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}

function png(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0 // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const lerp = (a, b, t) => a + (b - a) * t

function insideRoundedRect(x, y, left, top, right, bottom, radius) {
  const cx = Math.min(Math.max(x, left + radius), right - radius)
  const cy = Math.min(Math.max(y, top + radius), bottom - radius)
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= radius * radius
}

function render(size, { maskable }) {
  const ss = 4
  const S = size * ss
  const acc = new Float64Array(S * S * 4)
  const radius = maskable ? 0 : S * 0.22
  const scale = maskable ? 0.78 : 1
  const cx = S / 2
  const cy = S / 2

  const bgTop = [15, 107, 79]
  const bgBottom = [9, 54, 40]
  const cream = [247, 244, 233]
  const gold = [232, 184, 75]

  const barW = S * 0.13 * scale
  const gap = S * 0.075 * scale
  const baseY = S * 0.72
  const heights = [0.24, 0.37, 0.5].map((h) => h * S * scale)
  const groupW = barW * 3 + gap * 2
  const startX = cx - groupW / 2
  const barR = barW * 0.28

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const t = (x + y) / (2 * S)
      let r = lerp(bgTop[0], bgBottom[0], t)
      let g = lerp(bgTop[1], bgBottom[1], t)
      let b = lerp(bgTop[2], bgBottom[2], t)
      let a = 1

      if (!maskable && !insideRoundedRect(x, y, 0, 0, S, S, radius)) {
        a = 0
      }

      if (a > 0) {
        for (let i = 0; i < 3; i++) {
          const left = startX + i * (barW + gap)
          const top = baseY - heights[i]
          if (insideRoundedRect(x, y, left, top, left + barW, baseY, barR)) {
            r = cream[0]
            g = cream[1]
            b = cream[2]
          }
        }
        const coinX = startX + groupW - barW * 0.55
        const coinY = baseY - heights[2] - S * 0.1 * scale
        const coinR = S * 0.075 * scale
        const dx = x - coinX
        const dy = y - coinY
        if (dx * dx + dy * dy <= coinR * coinR) {
          r = gold[0]
          g = gold[1]
          b = gold[2]
        }
      }

      const idx = (y * S + x) * 4
      acc[idx] = r
      acc[idx + 1] = g
      acc[idx + 2] = b
      acc[idx + 3] = a * 255
    }
  }

  const out = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const i = ((y * ss + sy) * S + (x * ss + sx)) * 4
          r += acc[i]
          g += acc[i + 1]
          b += acc[i + 2]
          a += acc[i + 3]
        }
      }
      const n = ss * ss
      const o = (y * size + x) * 4
      out[o] = Math.round(r / n)
      out[o + 1] = Math.round(g / n)
      out[o + 2] = Math.round(b / n)
      out[o + 3] = Math.round(a / n)
    }
  }
  return png(size, out)
}

const files = [
  ['pwa-192x192.png', 192, false],
  ['pwa-512x512.png', 512, false],
  ['pwa-maskable-512x512.png', 512, true],
  ['apple-touch-icon.png', 180, false],
]

const sourceIcon = join(root, 'scripts', 'assets', 'app-icon.png')
const canResizeSourceIcon = existsSync(sourceIcon) && process.platform === 'darwin'
if (existsSync(sourceIcon) && !canResizeSourceIcon) {
  console.warn('sips is only available on macOS; using the built-in icon renderer.')
}

for (const [name, size, maskable] of files) {
  const destination = join(outDir, name)
  if (canResizeSourceIcon) {
    execFileSync('sips', ['-z', String(size), String(size), sourceIcon, '--out', destination], {
      stdio: 'ignore',
    })
  } else {
    writeFileSync(destination, render(size, { maskable }))
  }
  console.log(`wrote public/${name}`)
}

writeFileSync(
  join(outDir, 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#168765"/><stop offset="1" stop-color="#0d7959"/>
  </linearGradient></defs>
  <rect width="64" height="64" fill="url(#g)"/>
  <circle cx="19" cy="10" r="29" fill="#79c5a5" opacity=".22"/>
  <circle cx="47" cy="56" r="27" fill="#55bd91" opacity=".2"/>
  <rect x="22" y="33" width="5" height="13" rx="2.5" fill="#f7faf8"/>
  <rect x="30" y="29" width="5" height="21" rx="2.5" fill="#f7faf8"/>
  <rect x="38" y="24" width="5" height="28" rx="2.5" fill="#f7faf8"/>
</svg>
`,
)
console.log('wrote public/favicon.svg')
