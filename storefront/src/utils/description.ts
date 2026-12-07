const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'ul',
  'ol',
  'li',
  'strong',
  'b',
  'em',
  'i',
  'u',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'hr',
  'a',
  'div',
  'span',
])

const HTML_TAG_HINT_RE = /<(p|br|ul|ol|li|h[1-6]|div|strong|b|em|i|blockquote|a)\b[^>]*>/i

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * HTML iceriginden tehlikeli etiket ve ozellikleri temizler,
 * sadece guvenli metin bicimlendirme etiketlerini birakir.
 */
export function sanitizeDescriptionHtml(raw: string): string {
  let html = String(raw || '')
    .replace(/<(script|style|iframe|object|embed|noscript|svg|form|input|button)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|noscript|svg|form|input|button)\b[^>]*\/?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')

  html = html.replace(/<\/?([a-zA-Z0-9]+)(\s[^>]*)?\/?>/g, (match, tagName: string, attrs = '') => {
    const rawTag = tagName.toLowerCase()
    if (!ALLOWED_TAGS.has(rawTag)) return ''
    // Urun aciklamasi icinde ekstra <h1> olusmasin diye <h2>'ye indirge
    const tag = rawTag === 'h1' ? 'h2' : rawTag
    if (match.startsWith('</')) return `</${tag}>`
    if (tag === 'br' || tag === 'hr') return `<${tag} />`
    if (tag === 'a') {
      const hrefMatch = attrs.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
      const href = (hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || '').trim()
      if (/^https?:\/\//i.test(href)) {
        return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">`
      }
      return '<a>'
    }
    return `<${tag}>`
  })

  return html.trim()
}

/**
 * Duz metin aciklamalari (paragraflar ve madde isaretleri) temiz HTML'e donusturur.
 */
function plainTextToHtml(text: string): string {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) return ''

  const blocks = normalized.split(/\n{2,}/)
  const out: string[] = []

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    if (!lines.length) continue

    const isBulletBlock = lines.every((l) => /^([-*•])\s+/.test(l))
    if (isBulletBlock) {
      const items = lines.map((l) => `<li>${escapeHtml(l.replace(/^([-*•])\s+/, ''))}</li>`).join('')
      out.push(`<ul>${items}</ul>`)
      continue
    }

    const joined = lines.map((l) => escapeHtml(l)).join('<br />')
    out.push(`<p>${joined}</p>`)
  }

  return out.join('')
}

/**
 * Urun aciklamasini (HTML veya duz metin) guvenli ve okunakli HTML'e cevirir.
 */
export function formatProductDescriptionHtml(raw: string | null | undefined): string {
  if (!raw) return ''
  const trimmed = String(raw).trim()
  if (!trimmed) return ''

  if (HTML_TAG_HINT_RE.test(trimmed)) {
    return sanitizeDescriptionHtml(trimmed)
  }
  return plainTextToHtml(trimmed)
}

/**
 * HTML etiketlerini ve varliklarini temizleyerek SEO meta / kart ozeti icin duz metin uretir.
 */
export function stripHtmlToText(raw: string | null | undefined, max?: number): string {
  if (!raw) return ''
  const clean = String(raw)
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()

  if (!max || clean.length <= max) return clean
  return `${clean.slice(0, Math.max(0, max - 3))}...`
}

/**
 * Urun metadatasi icinde secili dil icin cevrilmis aciklama varsa onu,
 * yoksa varsayilan urun aciklamasini dondurur.
 */
export function resolveLocalizedDescription(
  product: {
    description?: string | null
    metadata?: {
      translations?: Record<string, { description?: string }>
    } | null
  } | null | undefined,
  locale: string
): string {
  if (!product) return ''
  const translated = product.metadata?.translations?.[locale]?.description
  if (typeof translated === 'string' && translated.trim()) {
    return translated
  }
  return product.description || ''
}
