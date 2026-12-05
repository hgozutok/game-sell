import type { MedusaResponse } from "@medusajs/framework/http"

/**
 * Surec ici, kisa omurlu JSON yanit onbellegi.
 *
 * Bot firtinalarinda /store/settings, /store/settings/currency_rates ve
 * /store/payment-methods her istekte onlarca ayari sirayla DB'den okuyordu
 * (/store/settings ~25 ayar, ~330 ms). Bu uclar herkese acik ve musteriden
 * bagimsiz oldugundan yanit, ttl suresince bellekte tutulur.
 *
 * - Yalniz basarili build sonucu onbelleklenir; hata firlatan build yazilmaz
 *   (route'un hata fallback'i onbellege girmis olmaz).
 * - Ayni anahtardan eszamanli gelen istekler tek build'i paylasir.
 * - Admin panelinden ayar yazildiginda aninda bosaltilir
 *   (bkz. api/middlewares.ts -> adminWriteBustsApiCache). Baska yazma
 *   yollarindaki (worker, dogrudan SQL) degisiklikler en cok ttl kadar gecikir.
 *
 * Surec belleiginde tutulur: yeniden baslatmada bosalir; backend ile worker
 * ayri surecler oldugu icin aralarinda paylasilmaz.
 */

export type CachedJsonResult = { body: string; hit: boolean }

type CacheEntry = { body: string; expiresAt: number }

const store = new Map<string, CacheEntry>()
const inflight = new Map<string, Promise<string>>()

// DEPLOY DOGRULAMA ISARETI: sunucu logunda bu satiri gordugunuzde bu dosya
// canlidir.  `docker compose logs backend | grep api-cache`
console.log("[api-cache] yuklendi — herkese acik ayar yanitlari kisa sure onbelleklenir")

/**
 * Anahtar taze ise onbellekten doner; degilse build'i (eszamanli istekler
 * icin tek sefer) calistirip sonucu onbellekler. build hata firlatirsa hata
 * cagirana yayilir ve hicbir sey yazilmaz.
 */
export async function cachedJson(
  key: string,
  ttlMs: number,
  build: () => Promise<unknown>
): Promise<CachedJsonResult> {
  const hit = store.get(key)
  if (hit && hit.expiresAt > Date.now()) {
    return { body: hit.body, hit: true }
  }

  let pending = inflight.get(key)
  if (!pending) {
    pending = (async () => {
      const body = JSON.stringify(await build())
      store.set(key, { body, expiresAt: Date.now() + ttlMs })
      return body
    })().finally(() => {
      inflight.delete(key)
    })
    inflight.set(key, pending)
  }

  return { body: await pending, hit: false }
}

/** Onbellek sonucunu JSON olarak gonderir; isabet durumu x-api-cache basliginda. */
export function sendCachedJson(res: MedusaResponse, result: CachedJsonResult): void {
  res.setHeader("x-api-cache", result.hit ? "hit" : "miss")
  res.type("application/json").send(result.body)
}

/** Onbellegi bosaltir; prefix verilirse yalniz o anahtarlarla baslayanlar. */
export function clearApiResponseCache(prefix: string = ""): void {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key)
  }
}

/** Testler icin: bellek ve devam eden build'leri sifirlar. */
export function resetApiResponseCache(): void {
  store.clear()
  inflight.clear()
}
