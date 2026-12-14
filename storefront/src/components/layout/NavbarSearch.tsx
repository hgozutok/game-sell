'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useCurrencyStore } from '@/store/currencyStore'
import { convertAmount, getCurrencySymbol } from '@/utils/currency'
import { useT } from '@/components/useT'

interface SearchSuggestion {
  id: string
  title: string
  handle?: string
  thumbnail?: string | null
  metadata?: {
    platform?: string
    provider_image?: string
  }
  display_price?: {
    amount: number
    currency_code: string
  }
  variants?: Array<{
    prices?: Array<{ amount: number; currency_code: string }>
  }>
}

// Backend istegi bu kadar surede bitmezse kesilir (axios varsayilani bekleme suresizdir).
const REQUEST_TIMEOUT_MS = 8000
// Backend'in gecici hatalarinda bir kez yeniden denenir.
const RETRY_DELAY_MS = 1000

export default function NavbarSearch({
  autoFocus = false,
  className = '',
  inputClassName = '',
  onNavigate,
}: {
  autoFocus?: boolean
  className?: string
  inputClassName?: string
  onNavigate?: () => void
}) {
  const router = useRouter()
  const t = useT()
  const selectedCurrency = useCurrencyStore((s) => s.selectedCurrency)
  const currencies = useCurrencyStore((s) => s.currencies)

  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchSuggestion[]>([])
  const [loading, setLoading] = useState(false)
  // Backend hatasi "sonuc yok" sanilmasin: ayri mesaj ve tekrar deneme gosterilir.
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [open, setOpen] = useState(false)

  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus()
    }
  }, [autoFocus])

  // Disari tiklaninca veya Escape basilinca oneri listesini kapat
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onClickOutside)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  // Canli arama onerileri (250ms debounce)
  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed.length < 2) {
      setResults([])
      setLoading(false)
      setFailed(false)
      return
    }

    let cancelled = false

    setLoading(true)
    const timer = setTimeout(async () => {
      // null = denemeler tükendi; bos dizi = backend yanit verdi, sonuc yok
      let found: SearchSuggestion[] | null = null
      for (let retry = 0; retry <= 1 && found === null && !cancelled; retry++) {
        try {
          const res = await api.get('/store/products/search', {
            params: { q: trimmed, limit: 6 },
            timeout: REQUEST_TIMEOUT_MS,
          })
          found = res.data?.products || []
        } catch {
          if (retry === 0) await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
        }
      }
      if (cancelled) return
      setLoading(false)
      if (found === null) {
        setResults([])
        setFailed(true)
        return
      }
      setResults(found)
      setFailed(false)
      setOpen(true)
    }, 250)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, attempt])

  // Tekrar dene: durum sifirlanir, attempt degisince istek yeniden atilir
  const retrySearch = () => {
    setLoading(true)
    setFailed(false)
    setAttempt((value) => value + 1)
  }

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = query.trim()
    if (trimmed.length >= 2) {
      setOpen(false)
      onNavigate?.()
      router.push(`/search?q=${encodeURIComponent(trimmed)}`)
    }
  }

  const formatPrice = (item: SearchSuggestion) => {
    const base = item.display_price?.amount ?? item.variants?.[0]?.prices?.[0]?.amount ?? 0
    const baseCode = item.display_price?.currency_code ?? item.variants?.[0]?.prices?.[0]?.currency_code ?? 'usd'
    if (!base) return null
    const converted = convertAmount(base, baseCode, selectedCurrency.code, currencies)
    return `${getCurrencySymbol(selectedCurrency.code)}${(converted / 100).toFixed(2)}`
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <form onSubmit={submitSearch} className="relative">
        <input
          ref={inputRef}
          type="search"
          placeholder={t('nav.searchPlaceholder')}
          value={query}
          onFocus={() => {
            if (results.length > 0 || query.trim().length >= 2) setOpen(true)
          }}
          onChange={(e) => {
            setQuery(e.target.value)
            if (e.target.value.trim().length >= 2) setOpen(true)
          }}
          aria-label={t('nav.searchPlaceholder')}
          className={`bg-[#1a1d24] border border-gray-700 text-white ps-3 pe-8 py-2 rounded-lg text-sm focus:border-[#ff6b35] focus:outline-none ${inputClassName}`}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('')
              setResults([])
              setOpen(false)
            }}
            aria-label={t('nav.clearSearch')}
            className="absolute end-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white text-xs"
          >
            ✕
          </button>
        )}
      </form>

      {open && query.trim().length >= 2 && (
        <div className="absolute start-0 end-0 mt-2 min-w-[280px] sm:min-w-[340px] bg-[#15171c] border border-gray-700 rounded-xl shadow-2xl z-50 overflow-hidden">
          {loading ? (
            <div className="px-4 py-3 text-xs text-gray-400">Aranıyor...</div>
          ) : failed ? (
            <div className="px-4 py-3 text-xs text-gray-400 flex items-center justify-between gap-3">
              <span>Arama şu an yapılamıyor.</span>
              <button
                type="button"
                onClick={retrySearch}
                className="btn-primary px-3 py-1.5 text-xs whitespace-nowrap"
              >
                Tekrar dene
              </button>
            </div>
          ) : results.length === 0 ? (
            <div className="px-4 py-3 text-xs text-gray-400">
              Sonuç bulunamadı.
            </div>
          ) : (
            <div className="divide-y divide-gray-800 max-h-80 overflow-y-auto">
              {results.map((item) => {
                const img = item.thumbnail || item.metadata?.provider_image
                const priceText = formatPrice(item)
                const href = `/products/${item.handle || item.id}`
                return (
                  <Link
                    key={item.id}
                    href={href}
                    onClick={() => {
                      setOpen(false)
                      onNavigate?.()
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 hover:bg-[#1a1d24] transition"
                  >
                    <div className="w-10 h-10 rounded-md overflow-hidden bg-[#1a1d24] flex-shrink-0 flex items-center justify-center">
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={img} alt={item.title} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-base">🎮</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {item.title}
                      </div>
                      {item.metadata?.platform && (
                        <div className="text-[11px] text-gray-400">
                          {item.metadata.platform}
                        </div>
                      )}
                    </div>
                    {priceText && (
                      <div className="text-xs font-bold text-[#ff6b35] whitespace-nowrap">
                        {priceText}
                      </div>
                    )}
                  </Link>
                )
              })}
            </div>
          )}

          <Link
            href={`/search?q=${encodeURIComponent(query.trim())}`}
            onClick={() => {
              setOpen(false)
              onNavigate?.()
            }}
            className="block px-4 py-2.5 text-center text-xs font-bold text-[#ff6b35] bg-[#1a1d24] border-t border-gray-800 hover:brightness-110 transition"
          >
            &ldquo;{query.trim()}&rdquo; için tüm sonuçları gör →
          </Link>
        </div>
      )}
    </div>
  )
}
