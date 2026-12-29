import { emptyInvoice, type ParsedEvent, type ParsedInvoice } from './invoice'
import type { Token } from './text'

export const READABLE = '.xml,.pdf,.jpg,.jpeg,.png,.webp,.zip'
export interface ReadFile { file: File; hash: string; result: ParsedInvoice | ParsedEvent | null; error?: string; usedOcr?: boolean }

export async function sha256(buf: ArrayBuffer): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((b) => b.toString(16).padStart(2, '0')).join('')
}
const decode = (buf: ArrayBuffer) => {
  const u = new Uint8Array(buf), head = new TextDecoder('latin1').decode(u.slice(0, 200))
  return new TextDecoder(/encoding=["'](iso-8859-1|windows-1252|latin1)/i.test(head) ? 'windows-1252' : 'utf-8').decode(u)
}

/** Lê os arquivos no próprio aparelho: nada é enviado para fora. XML primeiro, depois texto do PDF e, só se preciso, leitura da imagem. */
export async function readInvoiceFile(file: File, onStatus?: (s: string) => void): Promise<ReadFile> {
  const buf = await file.arrayBuffer(), hash = await sha256(buf), ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  try {
    if (ext === 'xml' || /xml/.test(file.type)) {
      if (file.size > 5 * 1024 * 1024) throw new Error('XML maior que 5 MB')
      const { parseFiscalXml } = await import('./xml')
      return { file, hash, result: parseFiscalXml(decode(buf)) }
    }
    const { parseInvoiceText } = await import('./text')
    if (ext === 'pdf' || file.type === 'application/pdf') {
      onStatus?.('Lendo o PDF…')
      const { tokens, qrs, images } = await readPdf(buf)
      let used = false
      // PDF escaneado: quase nenhum texto → lê a imagem
      if (tokens.reduce((s, t) => s + t.text.trim().length, 0) < 60 && images.length) { tokens.push(...(await ocr(images, onStatus))); used = true }
      return { file, hash, result: parseInvoiceText(tokens, qrs), usedOcr: used }
    }
    if (/^image\//.test(file.type) || ['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      const c = await imageCanvas(file), qrs = await readQr(c)
      return { file, hash, result: parseInvoiceText(await ocr([c], onStatus), qrs), usedOcr: true }
    }
    return { file, hash, result: null, error: 'Formato não aceito. Use XML, PDF ou foto.' }
  } catch (e) {
    return { file, hash, result: ext === 'xml' ? null : emptyInvoice('pdf'), error: e instanceof Error ? e.message : 'Não foi possível ler o arquivo' }
  }
}

/** Abre um .zip de XMLs (limites contra arquivos maliciosos). */
export async function expandZip(file: File): Promise<File[]> {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(file), out: File[] = []
  let bytes = 0
  for (const e of Object.values(zip.files)) {
    if (e.dir || !/\.(xml|pdf)$/i.test(e.name)) continue
    if (out.length >= 300) throw new Error('O arquivo .zip tem mais de 300 notas. Divida em partes.')
    const b = await e.async('blob'); bytes += b.size
    if (bytes > 100 * 1024 * 1024) throw new Error('Conteúdo do .zip grande demais')
    out.push(new File([b], e.name.split('/').pop()!, { type: /\.pdf$/i.test(e.name) ? 'application/pdf' : 'text/xml' }))
  }
  return out
}

async function readPdf(buf: ArrayBuffer) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data: buf.slice(0), enableXfa: false, stopAtErrors: false })
  const doc = await task.promise.catch((e: Error) => { throw new Error(/password/i.test(e.message + e.name) ? 'O PDF tem senha. Remova a senha e envie de novo.' : 'O PDF está danificado ou não pôde ser lido') })
  const tokens: Token[] = [], images: HTMLCanvasElement[] = [], qrs: string[] = []
  for (let p = 1; p <= Math.min(doc.numPages, 5); p++) {
    const page = await doc.getPage(p), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent()
    for (const it of tc.items) if ('str' in it && it.str.trim()) tokens.push({ text: it.str, x: it.transform[4], y: vp.height - it.transform[5], w: it.width, h: it.height || Math.abs(it.transform[3]) || 8, page: p })
    if (p <= 3) {
      const v2 = page.getViewport({ scale: Math.min(3, 2200 / vp.width) }), c = document.createElement('canvas')
      c.width = v2.width; c.height = v2.height
      await page.render({ canvas: c, viewport: v2 }).promise.catch(() => undefined)
      images.push(c); qrs.push(...(await readQr(c)))
    }
  }
  await task.destroy()
  return { tokens, qrs, images }
}

async function imageCanvas(file: File): Promise<HTMLCanvasElement> {
  const img = await createImageBitmap(file).catch(() => { throw new Error('Não foi possível abrir a imagem. Use JPG ou PNG.') })
  const s = Math.min(1, 2600 / Math.max(img.width, img.height)), c = document.createElement('canvas')
  c.width = Math.round(img.width * s); c.height = Math.round(img.height * s)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c
}
/** Procura QR Codes na página inteira e em partes dela (boletos costumam ter o QR pequeno num canto). */
async function readQr(c: HTMLCanvasElement): Promise<string[]> {
  const { default: jsQR } = await import('jsqr')
  const ctx = c.getContext('2d', { willReadFrequently: true })!, found = new Set<string>(), { width: w, height: h } = c
  const areas = [[0, 0, w, h], ...[0, 1, 2, 3].flatMap((r) => [0, 1].map((k) => [k * w * 0.4, r * h * 0.22, w * 0.6, h * 0.34]))]
  for (const [x, y, aw, ah] of areas) {
    const W = Math.floor(Math.min(aw, w - x)), H = Math.floor(Math.min(ah, h - y))
    if (W < 40 || H < 40) continue
    const r = jsQR(ctx.getImageData(Math.floor(x), Math.floor(y), W, H).data, W, H)
    if (r?.data) found.add(r.data)
  }
  return [...found]
}
async function ocr(images: HTMLCanvasElement[], onStatus?: (s: string) => void): Promise<Token[]> {
  onStatus?.('Lendo a imagem… pode levar até um minuto')
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('por', 1, { workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr', workerBlobURL: false, logger: (m) => { if (m.status === 'recognizing text') onStatus?.(`Lendo a imagem… ${Math.round(m.progress * 100)}%`) } })
  try {
    const out: Token[] = []
    for (const [i, img] of images.slice(0, 3).entries()) {
      const { data } = await worker.recognize(img, {}, { blocks: true })
      const k = 595 / img.width // mesma escala de um PDF A4
      for (const b of data.blocks ?? []) for (const pg of b.paragraphs) for (const l of pg.lines) {
        // palavras muito próximas formam um campo; espaços largos separam colunas
        let cur: Token | null = null
        for (const w of l.words) {
          const t = { text: w.text, x: w.bbox.x0 * k, y: l.bbox.y1 * k, w: (w.bbox.x1 - w.bbox.x0) * k, h: (l.bbox.y1 - l.bbox.y0) * k, page: i + 1 }
          if (cur && t.x - (cur.x + cur.w) < t.h * 0.9) { cur.text += ` ${t.text}`; cur.w = t.x + t.w - cur.x } else { cur = t; out.push(t) }
        }
      }
    }
    return out
  } finally { await worker.terminate() }
}
