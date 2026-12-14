import type { MedusaResponse } from "@medusajs/framework/http"

/**
 * Surec ici, kisa omurlu JSON yanit onbellegi.
 *
 * Bot firtinalarinda /store/settings, /store/settings/currency_rates ve
 * /store/payment-methods her istekte onlarca ayari sirayla DB'den okuyordu
 * (/store/settings ~25 ayar, ~330 ms). Bu uclar herkese acik ve musteriden
 * bagimsiz oldugundan yanit, ttl suresince bellekte tutulur. Ayni onbellek
 * urun listeleme yanitlarini da tutar (/store/products/search); orada bot
 * taramalari dakikada onlarca farkli sayfa istedigi icin onbellek boyutu
 * siniridir: asagidaki toplam govde boyutu ve girdi sayisi asildiginda once
 * suresi gecmis, sonra en uzak zamanda kullanilan girdiler atilir.
 *
 * - Yalniz basarili build sonucu onbelleklenir; hata firlatan build yazilmaz
 *   (route'un hata fallback'i onbellege girmis olmaz).
 * - Ayni anahtardan eszamanli gelen istekler tek build'i paylasir.
 * - Admin panelinden ayar yazildiginda aninda bosaltilir
 *   (bkz. api/middlewares.ts -> adminWriteBustsApiCache). Baska yazma
 *   yollarindaki (worker, dogrudan SQL) degisiklikler en cok ttl kadar gecikir.
 *
 * Surec belleginde tutulur: yeniden baslatmada bosalir; backend ile worker
 * ayri surecler oldugu icin aralarinda paylasilmaz.
 */

export type CachedJsonResult = {
  body: string
  hit: boolean
  /** build hatalandi ve ayni anahtarin suresi gecmis kopyasi gonderildi */
  stale?: boolean
}

export type CachedJsonOptions = {
  /**
   * build hata firlatirsa hata yerine ayni anahtarin suresi gecmis kopyasi
   * doner (stale: true). Kopya yoksa hata cagirana yayilir.
   */
  staleIfError?: boolean
}

type CacheEntry = { body: string; expiresAt: number }

// Onbellek bu sinirlarin altinda kalir (asilirsa en eski girdiler atilir).
const MAX_TOTAL_BYTES = 32 * 1024 * 1024
const MAX_ENTRIES = 2000

// Ekleme sirasi = son kullanim sirasi; isabet alan girdi en sona tasinir.
const store = new Map<string, CacheEntry>()
const inflight = new Map<string, Promise<string>>()
let totalBytes = 0

function remove(key: string): void {
  const entry = store.get(key)
  if (!entry) return
  totalBytes -= entry.body.length
  store.delete(key)
}

function evictOverflow(): void {
  if (totalBytes <= MAX_TOTAL_BYTES && store.size <= MAX_ENTRIES) return
  const now = Date.now()

  // Once suresi gecmis girdiler...
  for (const key of Array.from(store.keys())) {
    if (totalBytes <= MAX_TOTAL_BYTES && store.size <= MAX_ENTRIES) return
    if ((store.get(key) as CacheEntry).expiresAt <= now) remove(key)
  }
  // ...sonra en uzak zamanda kullanilanlar.
  for (const key of Array.from(store.keys())) {
    if (totalBytes <= MAX_TOTAL_BYTES && store.size <= MAX_ENTRIES) return
    remove(key)
  }
}

function put(key: string, entry: CacheEntry): void {
  remove(key)
  store.set(key, entry)
  totalBytes += entry.body.length
  evictOverflow()
}

// DEPLOY DOGRULAMA ISARETI: sunucu logunda bu satiri gordugunuzde bu dosya
// canlidir.  `docker compose logs backend | grep api-cache`
console.log("[api-cache] yuklendi — herkese acik ayar yanitlari kisa sure onbelleklenir")

/**
 * Anahtar taze ise onbellekten doner; degilse build'i (eszamanli istekler
 * icin tek sefer) calistirip sonucu onbellekler. build hata firlatirsa hata
 * cagirana yayilir ve hicbir sey yazilmaz; options.staleIfError aciksa ve
 * ayni anahtarin eski kopyasi varsa hata yerine o kopya doner.
 */
export async function cachedJson(
  key: string,
  ttlMs: number,
  build: () => Promise<unknown>,
  options: CachedJsonOptions = {}
): Promise<CachedJsonResult> {
  const hit = store.get(key)
  if (hit && hit.expiresAt > Date.now()) {
    store.delete(key)
    store.set(key, hit)
    return { body: hit.body, hit: true }
  }

  let pending = inflight.get(key)
  if (!pending) {
    pending = (async () => {
      const body = JSON.stringify(await build())
      put(key, { body, expiresAt: Date.now() + ttlMs })
      return body
    })().finally(() => {
      inflight.delete(key)
    })
    inflight.set(key, pending)
  }

  try {
    return { body: await pending, hit: false }
  } catch (error) {
    const stale = options.staleIfError ? store.get(key) : undefined
    if (!stale) throw error
    return { body: stale.body, hit: false, stale: true }
  }
}

/** Onbellek sonucunu JSON olarak gonderir; isabet durumu x-api-cache basliginda. */
export function sendCachedJson(res: MedusaResponse, result: CachedJsonResult): void {
  res.setHeader("x-api-cache", result.stale ? "stale" : result.hit ? "hit" : "miss")
  res.type("application/json").send(result.body)
}

/** Onbellegi bosaltir; prefix verilirse yalniz o anahtarlarla baslayanlar. */
export function clearApiResponseCache(prefix: string = ""): void {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) remove(key)
  }
}

/** Testler icin: bellek ve devam eden build'leri sifirlar. */
export function resetApiResponseCache(): void {
  store.clear()
  inflight.clear()
  totalBytes = 0
}
