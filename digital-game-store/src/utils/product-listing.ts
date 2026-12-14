/**
 * /store/products/search listeleme istekleri icin siralama cozumlemesi, sorgu
 * kipi secimi, indeks uzerinde yurume SQL'i ve onbellek anahtarlari. Hepsi saf
 * fonksiyon: uretilen sorgu metni ve parametre sirasi birim testleriyle
 * (bkz. __tests__) denetlenir.
 */

/** Toplama sorgusunda kullanilan siralama bicimleri */
export type ListingSort = "newest" | "price_asc" | "price_desc" | "name" | "relevance"

export const LISTING_ORDER_BY: Record<ListingSort, string> = {
  newest: `ORDER BY p.created_at DESC`,
  price_asc: `ORDER BY price ASC, p.created_at DESC`,
  price_desc: `ORDER BY price DESC, p.created_at DESC`,
  name: `ORDER BY p.title ASC`,
  // alaka: basliginda en cok aranan gecenler once, sonra en yeni
  relevance: `ORDER BY search_score DESC, p.created_at DESC`,
}

/**
 * Istekten gelen sort_by degerinin karsiligi. Bilinmeyen degerler (orn. ana
 * sayfanin "popular"i) varsayilan siralamadir: aramada alaka, listelemede en
 * yeni.
 */
export function resolveListingSort(sortKey: string, hasSearch: boolean): ListingSort {
  switch (sortKey) {
    case "price_asc":
    case "low-high":
      return "price_asc"
    case "price_desc":
    case "high-low":
      return "price_desc"
    case "name":
    case "a-z":
      return "name"
    case "newest":
      return "newest"
    default:
      return hasSearch ? "relevance" : "newest"
  }
}

/**
 * Indeks uzerinde en fazla bu kadar satir yurunur; daha derin sayfalar toplama
 * sorgusuna kalir.
 */
export const WALK_MAX_ROWS = 4000

/**
 * "En yeni" siralamanin yuzeysel sayfalari indeks uzerinde "yurunur": urunler
 * product(created_at DESC, id DESC) indeksinden sirayla okunur ve her adayin en
 * dusuk USD fiyati indeks probing'iyle tek tek cekilir (sayfa basina ~2 ms, 51.
 * sayfada ~20 ms). Toplama sorgusu ise katalog buyudukce pahalilasiyordu (142k
 * urunde ~1 sn) ve paralel hash join ile Postgres'in /dev/shm alanini
 * dolduruyordu.
 *
 * Derin sayfalarda satir basina maliyet birikiyor ve Postgres JIT devreye girip
 * sureyi toplama sorgusunun ustune cikiyor (10k satirda ~1,1 sn); bu yuzden
 * sinir var. Arama (q) ve diger siralamalar toplama sorgusunda kalir.
 */
export function shouldWalkListing(input: {
  isListing: boolean
  sort: ListingSort
  offset: number
  limit: number
}): boolean {
  const { isListing, sort, offset, limit } = input
  if (!isListing || sort !== "newest") return false
  return offset + limit <= WALK_MAX_ROWS
}

/** USD kurus uzerinden fiyat kosulu; toplama sorgusundaki HAVING'in karsiligi */
export type PriceBound = { op: ">=" | "<="; cents: number }

/**
 * Bir urunun gecerli USD fiyatlari arasindaki en dusugu. Toplama sorgusuyla
 * ayni sonucu verir (product_variant -> product_variant_price_set -> price,
 * silinmemis satirlar, amount > 0); 2026-12-11'de canli katalogda (142.252
 * urun, fiyat limitli ve limitsiz) birebir ayni oldugu dogrulandi.
 */
const MIN_PRICE_LATERAL_SQL = `
    SELECT MIN(pr.amount) AS min_amount
    FROM product_variant v
    JOIN product_variant_price_set vps ON vps.variant_id = v.id AND vps.deleted_at IS NULL
    JOIN price pr ON pr.price_set_id = vps.price_set_id
      AND pr.deleted_at IS NULL
      AND pr.currency_code = 'usd'
    WHERE v.product_id = p.id AND v.deleted_at IS NULL AND pr.amount > 0
  `

/**
 * Yurume kipindeki sayfa sorgusu. productWhere yalniz "p" tablosuna iliskin
 * kosullari, params de bunlarin bag degerlerini (ayni sirayla) icerir; fiyat
 * kosullari ve sayfalama ardindan eklenir.
 *
 * Sonuc toplama sorgusuyla ayni satirlari ayni sirada verir; tek fark en yeni
 * urunlerde esitliklerin (ayni created_at) id'ye gore deterministik kirilmasi.
 */
export function buildWalkPageQuery(input: {
  productWhere: string[]
  params: unknown[]
  priceBounds: PriceBound[]
  limit: number
  offset: number
}): { sql: string; params: unknown[] } {
  const { productWhere, params, priceBounds, limit, offset } = input
  const whereSql = [
    ...productWhere,
    // Listeleme kosulu: en az bir gecerli USD fiyati olmali
    "pr.min_amount IS NOT NULL",
    ...priceBounds.map((bound) => `pr.min_amount ${bound.op} ?`),
  ].join(" AND ")

  return {
    sql: `SELECT p.id, COALESCE(pr.min_amount, 0) AS price
       FROM product p
       LEFT JOIN LATERAL (${MIN_PRICE_LATERAL_SQL}) pr ON true
       WHERE ${whereSql}
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT ? OFFSET ?`,
    params: [...params, ...priceBounds.map((bound) => bound.cents), limit, offset],
  }
}

const CACHE_PREFIX = "store:products-search"

/** Filtre degerlerinin onbellek anahtarindaki bicimi: bos/bosluk degerler yok sayilir */
function norm(value: unknown): string | null {
  const text = value == null ? "" : String(value).trim()
  return text || null
}

export type ListingCacheInput = {
  search: string | null
  platform: unknown
  genre: unknown
  collectionId: unknown
  categoryId: unknown
  /** Istekteki price_min / price_max filtreleri (USD kurus); verilmediyse null */
  priceMinCents: number | null
  priceMaxCents: number | null
  sort: ListingSort
  limit: number
  offset: number
}

function filterSignature(input: ListingCacheInput): string {
  return JSON.stringify([
    input.search,
    norm(input.platform),
    norm(input.genre),
    norm(input.collectionId),
    norm(input.categoryId),
    input.priceMinCents,
    input.priceMaxCents,
  ])
}

/**
 * Toplam sayinin onbellek anahtari: sonu etkileyen yalniz filtreler. Sayfa ve
 * siralama degistiginde ayni sayi yeniden sayilmaz (bot'lar sayfalari sirayla
 * yururken dakikada 50 kez tam katalog sayimi onlenir).
 */
export function listingCountKey(input: ListingCacheInput): string {
  return `${CACHE_PREFIX}:count:${filterSignature(input)}`
}

/** Listeleme yanitinin onbellek anahtari: filtreler + siralama + sayfa */
export function listingResponseKey(input: ListingCacheInput): string {
  return `${CACHE_PREFIX}:response:${JSON.stringify([
    filterSignature(input),
    input.sort,
    input.limit,
    input.offset,
  ])}`
}
