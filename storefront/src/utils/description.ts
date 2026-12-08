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
  'img',
  'figure',
  'figcaption',
  'div',
  'span',
])

const HTML_TAG_HINT_RE = /<(p|br|ul|ol|li|h[1-6]|div|strong|b|em|i|blockquote|a|img)\b[^>]*>/i

function isKinguinUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase()
    return host === 'kinguin.net' || host.endsWith('.kinguin.net')
  } catch {
    return /kinguin\.net/i.test(url)
  }
}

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

  // Kinguin urun linklerini kaldir; harici uretici/aktivasyon linklerini koru
  html = html.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_m, attrs: string, inner: string) => {
    const hrefMatch = attrs.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
    const href = (hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || '').trim()
    if (/^https?:\/\//i.test(href) && !isKinguinUrl(href)) {
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
    }
    return isKinguinUrl(inner) ? '' : inner
  })

  html = html.replace(/<\/?([a-zA-Z0-9]+)(\s[^>]*)?\/?>/g, (match, tagName: string, attrs = '') => {
    const rawTag = tagName.toLowerCase()
    if (!ALLOWED_TAGS.has(rawTag)) return ''
    // Urun aciklamasi icinde ekstra <h1> olusmasin diye <h2>'ye indirge
    const tag = rawTag === 'h1' ? 'h2' : rawTag
    if (match.startsWith('</')) return `</${tag}>`
    if (tag === 'br' || tag === 'hr') return `<${tag} />`
    if (tag === 'img') {
      const srcMatch = attrs.match(/src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
      const src = (srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3] || '').trim()
      if (!/^https?:\/\//i.test(src)) return ''
      const altMatch = attrs.match(/alt\s*=\s*(?:"([^"]*)"|'([^']*)')/i)
      const alt = escapeHtml(altMatch?.[1] || altMatch?.[2] || '')
      return `<img src="${escapeHtml(src)}" alt="${alt}" loading="lazy" />`
    }
    if (tag === 'a') {
      const hrefMatch = attrs.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
      const href = (hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || '').trim()
      if (/^https?:\/\//i.test(href) && !isKinguinUrl(href)) {
        return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">`
      }
      return ''
    }
    return `<${tag}>`
  })

  // Duz metin icinde gecen ham Kinguin URL'lerini temizle (harici linkler kalir)
  html = html
    .replace(/https?:\/\/(?:[a-z0-9-]+\.)*kinguin\.net[^\s<>"{}|\\^`[\]]*/gi, '')
    .replace(/\s+([.,!?;:])/g, '$1')

  return html.trim()
}

/**
 * Tek satirda yapisik kalmis duz metin aciklamalari (orn. "LAUNCH YOUR EMPIRELaunch...")
 * baslik ve paragraf bloklarina ayirir.
 */
function splitFlattenedPlainText(text: string): string {
  let out = text
    // 0. Yapisik URL'lerin onune bosluk koy ve Kinguin linklerini kaldir (harici URL'ler kalir)
    .replace(/([a-zA-Z0-9])(https?:\/\/)/g, '$1 $2')
    .replace(/https?:\/\/(?:[a-z0-9-]+\.)*kinguin\.net[^\s<>"{}|\\^`[\]]*/gi, '')
    .replace(/\s+([.,!?;:])/g, '$1')
    // 1. Noktalama isaretinden (. ! ?) hemen sonra bosluksuz gelen yeni cumle/baslik (orn. "perspective.Pikmin", "more!This")
    .replace(/([.!?])([A-Z][a-z])/g, '$1\n\n$2')
    // 2. Bilinen Kinguin / oyun aciklamasi bolum basliklarini ayir
    .replace(
      /\s*((?:🔥|⭐|🎮|⚡|📌|✅)\s*(?:Why You'll Love It|Key Features|Features|How It Works|Good to Know|System Requirements|Activation Details|About This Game|What's Included)|(?:Why You'll Love It|How It Works|Good to Know|Key Features|System Requirements|Minimum Requirements|Recommended Requirements|Activation Details|About This Game|What's Included))\s+/g,
      '\n\n### $1\n'
    )
    // 3. "Headline Game – 4% Chance", "Other Featured Games – 16% Combined Chance" gibi alt basliklari ayir
    .replace(
      /\s*((?:Headline Game|Other Featured Games|Other Possible Rewards)\s*[–-]\s*[^.\n]{1,40}?Chance)\s+/g,
      '\n\n### $1\n'
    )
    // 4. "... (Steam) — 4%" veya "4% chance to ..." gibi liste ogelerini ayir
    .replace(
      /([A-Z0-9][^.\n]{2,80}?\([^)\n]{2,30}\)\s*[—–-]\s*\d+(?:\.\d+)?%)\s*/g,
      '\n- $1\n'
    )
    .replace(/\s+(\d+(?:\.\d+)?%\s+(?:combined\s+)?chance\b)/gi, '\n- $1')
    // 5. En az 2 kelimelik BUYUK HARF baslik + hemen ardindan gelen BaslikHarfi+kucukHarf (orn. "GRAND THEFT AUTO VWhen")
    .replace(
      /(^|[.!?:]\s+|\s)([A-Z][A-Z0-9'’&,\-:]{1,}(?:\s+[A-Z0-9][A-Z0-9'’&,\-:]*)+)([A-Z][a-z’']+)/g,
      (_m, prefix: string, heading: string, nextWord: string) => {
        const lead = prefix && !/^\s+$/.test(prefix) ? `${prefix.trimEnd()}\n\n` : '\n\n'
        return `${lead}### ${heading.trim()}\n${nextWord}`
      }
    )
    // 6. Paragraf basindaki TitleCase/cumle basligi + bosluksuz yapismis sonraki cumle (orn. "Pikmin at your paceReturn to your ship")
    .replace(
      /(^|\n\n)([A-Z][^\n.!?]{2,70}?\s+[^\n.!?]*?[a-z])([A-Z][a-z’']+)/g,
      (_m, lead: string, heading: string, nextWord: string) =>
        `${lead}### ${heading.trim()}\n${nextWord}`
    )
    // 7. Baslangictaki "Includes:" bolumunu ayir
    .replace(/^Includes:\s*/i, '### Includes\n')
    .replace(/\n{3,}/g, '\n\n')

  return out.trim()
}

function cleanPlainLine(line: string): string {
  const withoutKinguin = line
    .replace(/https?:\/\/(?:[a-z0-9-]+\.)*kinguin\.net[^\s<>"{}|\\^`[\]]*/gi, '')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()

  const escaped = escapeHtml(withoutKinguin)
  return escaped.replace(
    /(https?:\/\/[^\s<>"')]+?)([.,!?;:]*)(?=\s|$)/g,
    (_m, url: string, punct: string) =>
      `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>${punct}`
  )
}

/**
 * Duz metin aciklamalari (paragraflar, basliklar ve madde isaretleri) temiz HTML'e donusturur.
 */
function plainTextToHtml(text: string): string {
  let normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) return ''

  if (!normalized.includes('\n')) {
    normalized = splitFlattenedPlainText(normalized)
  }

  const blocks = normalized.split(/\n{2,}/)
  const out: string[] = []

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    if (!lines.length) continue

    // Blok "### Baslik" ile basliyorsa baslik + kalan satirlari ayri render et
    if (lines[0].startsWith('### ')) {
      out.push(`<h3>${escapeHtml(lines[0].slice(4).trim())}</h3>`)
      const rest = lines.slice(1)
      if (rest.length) {
        const isRestBullets = rest.every((l) => /^([-*•])\s+/.test(l))
        if (isRestBullets) {
          const items = rest.map((l) => `<li>${cleanPlainLine(l.replace(/^([-*•])\s+/, ''))}</li>`).join('')
          out.push(`<ul>${items}</ul>`)
        } else {
          out.push(`<p>${rest.map((l) => cleanPlainLine(l)).join('<br />')}</p>`)
        }
      }
      continue
    }

    const isBulletBlock = lines.every((l) => /^([-*•])\s+/.test(l))
    if (isBulletBlock) {
      const items = lines.map((l) => `<li>${cleanPlainLine(l.replace(/^([-*•])\s+/, ''))}</li>`).join('')
      out.push(`<ul>${items}</ul>`)
      continue
    }

    const joined = lines.map((l) => cleanPlainLine(l)).join('<br />')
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
