import fs from 'node:fs'
import path from 'node:path'

let cached: string | null = null

const WEIGHTS: Array<{ weight: number; file: string }> = [
  { weight: 400, file: 'inter-latin-400-normal.woff2' },
  { weight: 500, file: 'inter-latin-500-normal.woff2' },
  { weight: 600, file: 'inter-latin-600-normal.woff2' }
]

/** Base64-embedded @font-face rules so exported PDFs render Inter correctly fully offline. */
export function getInterFontFaceCss(): string {
  if (cached) return cached

  const filesDir = path.join(path.dirname(require.resolve('@fontsource/inter/package.json')), 'files')

  const faces = WEIGHTS.map(({ weight, file }) => {
    const data = fs.readFileSync(path.join(filesDir, file)).toString('base64')
    return `
      @font-face {
        font-family: 'Inter';
        font-style: normal;
        font-weight: ${weight};
        src: url(data:font/woff2;base64,${data}) format('woff2');
      }
    `
  }).join('\n')

  cached = faces
  return faces
}
