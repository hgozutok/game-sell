// Sunucu tarafindan urun listesi cekme (/store/products/search): "Tum
// Oyunlar" ve kategori sayfalarinin ortak yolu.
//
// Backend hata verince ya da gecikince sayfa eskiden bos listeyi "urun yok"
// diye sunuyordu. Bunun yerine:
//   - istek zaman asimina baglanir,
//   - ayni sorgunun son basarili yaniti varsa bayat da olsa o kullanilir,
//   - hic basarili yanit yoksa hata firlatilir: sayfa HTTP 500 ile site'nin
//     hata ekranini gosterir (arama motorlari bos bir katalog sayfasini
//     indekslemez).

const API_URL =
  process.env.MEDUSA_BACKEND_URL_SERVER ||
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ||
  'http://localhost:9000'
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_PUBLISHABLE_KEY || ''

export type ListingResult = { products: any[]; count: number }

const FETCH_TIMEOUT_MS = 8000
// Bayat kopya yalniz ilk sayfalar icin tutulur: derin sayfalari bot'lar
// yuruyor ve sinirli yeri asiganda tuketirdi.
const STALE_MAX_OFFSET = 1000
const STALE_MAX_ENTRIES = 80
// Ayni sorgu bu sure icinde zaten basarisiz olduysa (bayat kopya da yoksa)
// yeniden beklenmez. Kategori sayfasinda metadata ve icerik ayni sorguyu ayri
// ayri ister; backend cevap vermezken ikisi de ayri ayri zaman asimi beklemesin.
const FAILURE_MEMO_MS = 2000

// Son basarili yanitlar (anahtar = sorgu dizgesi). Surec belleginde: yeniden
// baslatmada bosalir.
const lastGood = new Map<string, ListingResult>()
let recentFailure: { key: string; at: number; error: Error } | null = null

function remember(key: string, offset: number, result: ListingResult): void {
  if (offset > STALE_MAX_OFFSET) return
  lastGood.delete(key)
  lastGood.set(key, result)
  while (lastGood.size > STALE_MAX_ENTRIES) {
    const oldest = lastGood.keys().next().value
    if (oldest === undefined) break
    lastGood.delete(oldest)
  }
}

/** Backend urun listesini veremedi ve kullanilacak son basarili yanit da yok. */
export class ListingUnavailableError extends Error {}

/**
 * Filtrelenmis, sayfalanmis urunleri ceker. query anahtar/deger ciftleri
 * backend'in sorgu parametreleridir (limit, offset, platform, genre, ...).
 */
export async function fetchListing(query: Record<string, string | number>): Promise<ListingResult> {
  const qs = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) qs.set(key, String(value))
  const cacheKey = qs.toString()

  if (
    recentFailure &&
    recentFailure.key === cacheKey &&
    Date.now() - recentFailure.at < FAILURE_MEMO_MS
  ) {
    throw recentFailure.error
  }

  const headers = PUBLISHABLE_KEY ? { 'x-publishable-api-key': PUBLISHABLE_KEY } : undefined

  try {
    const res = await fetch(`${API_URL}/store/products/search?${cacheKey}`, {
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!res.ok) throw new Error(`backend ${res.status}`)
    const data = await res.json()
    const result: ListingResult = { products: data.products || [], count: data.count || 0 }
    remember(cacheKey, Number(query.offset) || 0, result)
    if (recentFailure?.key === cacheKey) recentFailure = null
    return result
  } catch (error) {
    const stale = lastGood.get(cacheKey)
    if (stale) {
      console.warn('[listing] backend yanit vermedi, son basarili yanit kullanildi:', error)
      return stale
    }
    const reason = error instanceof Error ? error.message : String(error)
    const failure = new ListingUnavailableError(`Urun listesi alinamadi: ${reason}`)
    recentFailure = { key: cacheKey, at: Date.now(), error: failure }
    throw failure
  }
}
