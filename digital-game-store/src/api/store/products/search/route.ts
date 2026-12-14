import type { MedusaRequest, MedusaResponse } from '@medusajs/framework/http'
import { Modules, ContainerRegistrationKeys } from '@medusajs/framework/utils'
import { cachedJson, sendCachedJson } from '../../../../utils/api-response-cache'
import { cleanKinguinDescription } from '../../../../utils/kinguin-sync'
import {
  LISTING_ORDER_BY,
  buildWalkPageQuery,
  listingCountKey,
  listingResponseKey,
  resolveListingSort,
  shouldWalkListing,
  type PriceBound,
} from '../../../../utils/product-listing'
import { buildSearchStages, type SearchStage } from '../../../../utils/product-search'

/**
 * GET /store/products/search
 *
 * Tamami sunucu tarafinda yapilan katalog aramasi/listeleme:
 *   q, platform, genre, price_min, price_max (USD maj or), sort_by, limit, offset
 * q sozcukler halinde baslikta aranir: once tum sozcukleri gecenler, yoksa en
 * cok sozcuk eslesenler (bkz. utils/product-search).
 *
 * 140k+ urun olceginde client-side filtreleme yapilamayacagi icin filtre,
 * siralama ve sayfalama SQL'de gerceklestirilir (product -> variant ->
 * price_set -> price (usd) birlestirimi). Varsayilan siralamada yuzeysel
 * sayfalar urun indeksi uzerinde yurunur (bkz. utils/product-listing), diger
 * istekler tum katalogu birlestirip gruplayan toplama sorgusunu kullanir.
 * Sonuca dusen id'ler icin sadece sayfa metadatasi modulden cekilir.
 *
 * Liste isteklerinde (id/handle verilmeyen) yanit LISTING_CACHE_TTL_MS sureyle
 * onbellekten doner, toplam sayi filtre basina ayrica tutulur. Sorgu hata
 * verirse son basarili yanit bayat da olsa gonderilir; admin panelinden yapilan
 * yazmalar onbellegi bosaltir (api/middlewares.ts -> adminWriteBustsApiCache).
 *
 * Kisitlar:
 *   - limit en fazla 100 (sayfalama zorunlu, tum liste tek istekte inmez)
 *   - offset katalog sonunu asarsa bos sayfa doner
 *   - q en az 2 karakter
 */

const MAX_LIMIT = 100
const DEFAULT_LIMIT = 20
const MAX_OFFSET = 1000000
const MIN_QUERY_LENGTH = 2
const BASE_CURRENCY = 'usd'
const LISTING_CACHE_TTL_MS = 60 * 1000

function clampInt(raw: any, min: number, max: number, fallback: number): number {
  const n = parseInt(String(raw ?? ''), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  try {
    const productModule = req.scope.resolve(Modules.PRODUCT) as any
    const db = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION) as any
    const storeSettings = req.scope.resolve('storeSettings') as any

    const {
      q,
      id,
      handle,
      platform,
      genre,
      collection_id,
      category_id,
      price_min,
      price_max,
      sort_by,
    } = req.query

    const limit = clampInt(req.query.limit, 1, MAX_LIMIT, DEFAULT_LIMIT)
    const offset = clampInt(req.query.offset, 0, MAX_OFFSET, 0)

    // Tekil urun (id/handle) aranmiyorsa bu bir liste istegidir: yanit onbelleklenir
    const isListing = !id && !handle
    const priceMin = Number(price_min)
    const priceMax = Number(price_max)

    /** Sorgu hatasini loglayip oldugu gibi yukseltir (bayat yanit servisinde kaybolmasin) */
    const runQuery = async (label: string, sql: string, values: unknown[]) => {
      try {
        return await db.raw(sql, values)
      } catch (error: any) {
        console.error(`[Product search] ${label} sorgusu hata verdi:`, error?.message)
        throw error
      }
    }

    // ---------- WHERE kurgusu (urun tablosuna iliskin kosullar) ----------
    const productWhere: string[] = [
      `p.status = 'published'`,
      `p.deleted_at IS NULL`,
    ]
    const params: any[] = []

    // Liste isteginde gecerli USD fiyati olanlar listelenir; toplama sorgusunda
    // fiyat satirlarina uygulanir, yurume sorgusunda karsiligi min_amount'tur
    const listingPriceWhere = isListing
      ? [`pr.currency_code = '${BASE_CURRENCY}'`, `pr.amount > 0`]
      : []

    if (id && String(id).trim()) {
      productWhere.push(`p.id = ?`)
      params.push(String(id).trim())
    }

    if (handle && String(handle).trim()) {
      productWhere.push(`p.handle = ?`)
      params.push(String(handle).trim())
    }

    // Arama kosulu buraya yazilmaz: sozcukler halinde ve asamali kurulur
    // (bkz. asagidaki "Arama asamalari" ve utils/product-search)
    const search = q && String(q).trim().length >= MIN_QUERY_LENGTH ? String(q).trim() : null

    if (platform && String(platform).trim()) {
      productWhere.push(`p.metadata->>'platform' = ?`)
      params.push(String(platform).trim())
    }

    if (genre && String(genre).trim()) {
      productWhere.push(`p.metadata->'genres' @> ?::jsonb`)
      params.push(JSON.stringify([String(genre).trim()]))
    }

    if (collection_id && String(collection_id).trim()) {
      productWhere.push(`(p.collection_id = ? OR p.metadata->>'platform' ILIKE (SELECT title FROM product_collection WHERE id = ?))`)
      params.push(String(collection_id).trim(), String(collection_id).trim())
    }

    if (category_id && String(category_id).trim()) {
      productWhere.push(`(
        EXISTS (
          SELECT 1 FROM product_category_product pcp 
          WHERE pcp.product_id = p.id AND pcp.product_category_id = ?
        )
        OR p.metadata->'genres' @> (
          SELECT jsonb_build_array(name) FROM product_category WHERE id = ?
        )
      )`)
      params.push(String(category_id).trim(), String(category_id).trim())
    }

    // ---------- Siralama ----------
    const sort = resolveListingSort(String(sort_by || ''), !!search)
    const walkable = shouldWalkListing({ isListing, sort, offset, limit })

    // ---------- Arama asamalari ----------
    // Sirasiyla: arananin tum sozcukleri basliginda gecen urunler; hicbiri
    // yoksa en cok sozcuk eslesenler. Arama yoksa tek, kosisuz asama vardir.
    const stages: SearchStage[] = search
      ? buildSearchStages(search)
      : [{ name: null, where: '', params: [], score: '', scoreParams: [] }]

    // ---------- Onbellek anahtarlari ----------
    // Magaza ust fiyat limiti (ayar) anahtara yazilmaz: admin yazmasi onbellegi bosaltir
    const cacheInput = {
      search,
      platform,
      genre,
      collectionId: collection_id,
      categoryId: category_id,
      priceMinCents: Number.isFinite(priceMin) && priceMin > 0 ? Math.round(priceMin * 100) : null,
      priceMaxCents: Number.isFinite(priceMax) && priceMax > 0 ? Math.round(priceMax * 100) : null,
      sort,
      limit,
      offset,
    }
    const countKey = listingCountKey(cacheInput)
    const responseKey = listingResponseKey(cacheInput)

    /** Fiyat kosullari USD minor unit (kurus) uzerinden: istek filtreleri + magaza ust limiti */
    const resolvePriceBounds = async (): Promise<PriceBound[]> => {
      const bounds: PriceBound[] = []

      // Magaza listeleme ust fiyat limiti (catalog.max_price_eur):
      // Listeleme sorgularinda (id ve handle belirtilmemisse), bu limitin uzerindeki urunler listelemeye HIC GIRMEZ!
      let maxCapUsdCents: number | null = null
      if (isListing) {
        try {
          const capEur = Number(await storeSettings.getSettingValue('catalog.max_price_eur', 100))
          if (capEur > 0) {
            // 1 USD = 0.92 EUR varsayimiyla EUR -> USD cents cevirimi
            // Ornek: 100 EUR = (100 / 0.92) * 100 = 10870 USD cents
            maxCapUsdCents = Math.round((capEur / 0.92) * 100)
          }
        } catch {
          /* varsayilan limit yok */
        }
      }

      if (Number.isFinite(priceMin) && priceMin > 0) {
        bounds.push({ op: '>=', cents: Math.round(priceMin * 100) })
      }

      let effectiveMaxCents: number | null = null
      if (Number.isFinite(priceMax) && priceMax > 0) {
        effectiveMaxCents = Math.round(priceMax * 100)
      }
      if (maxCapUsdCents !== null) {
        effectiveMaxCents =
          effectiveMaxCents !== null ? Math.min(effectiveMaxCents, maxCapUsdCents) : maxCapUsdCents
      }

      if (effectiveMaxCents !== null && effectiveMaxCents > 0) {
        bounds.push({ op: '<=', cents: effectiveMaxCents })
      }
      return bounds
    }

    // ---------- Toplama sorgusu (tum katalog) ----------
    const havingSql = (bounds: PriceBound[]) =>
      bounds.length ? `HAVING ${bounds.map((b) => `MIN(pr.amount) ${b.op} ?`).join(' AND ')}` : ''

    const fromSql = `
      FROM product p
      JOIN product_variant v ON v.product_id = p.id AND v.deleted_at IS NULL
      LEFT JOIN product_variant_price_set vps ON vps.variant_id = v.id AND vps.deleted_at IS NULL
      LEFT JOIN price pr ON pr.price_set_id = vps.price_set_id AND pr.currency_code = '${BASE_CURRENCY}'
    `

    /**
     * Bir arama asamasinin sayim ve sayfa sorgulari. Fiyat kosullari, eskiden
     * oldugu gibi, temel kosullardan hemen sonra gelir; arama kosulu diger urun
     * filtrelerinin ardindan baglanir (bag degerleri de o sirayla).
     */
    const compileStage = (stage: SearchStage, bounds: PriceBound[]) => {
      // Arama kosulu parantezli: gevsek asamadaki VEYA diger kosullardan
      // asla ayri dusmez (SQL'de AND, OR'dan once baglanir)
      const searchWhere = stage.where ? [`(${stage.where})`] : []
      const whereParams = [...params, ...stage.params]
      const priceParams = bounds.map((b) => b.cents)
      const whereSql = `WHERE ${[
        ...productWhere.slice(0, 2),
        ...listingPriceWhere,
        ...productWhere.slice(2),
        ...searchWhere,
      ].join(' AND ')}`

      // Alaka siralamasinda puan basliktan hesaplanir; diger siralamalarda gerekmez
      const scored = sort === 'relevance'
      const orderBy = scored ? LISTING_ORDER_BY.relevance : LISTING_ORDER_BY[sort]

      const page = walkable
        ? buildWalkPageQuery({
            productWhere: [...productWhere, ...searchWhere],
            params: whereParams,
            priceBounds: bounds,
            limit,
            offset,
          })
        : {
            sql: `SELECT p.id, COALESCE(MIN(pr.amount), 0) AS price${scored ? `, (${stage.score}) AS search_score` : ''}
       ${fromSql}
       ${whereSql}
       GROUP BY p.id
       ${havingSql(bounds)}
       ${orderBy}
       LIMIT ? OFFSET ?`,
            params: [...(scored ? stage.scoreParams : []), ...whereParams, ...priceParams, limit, offset],
          }

      return {
        page,
        countSql: `SELECT COUNT(*) AS total FROM (
         SELECT p.id
         ${fromSql}
         ${whereSql}
         GROUP BY p.id
         ${havingSql(bounds)}
       ) sub`,
        countParams: [...whereParams, ...priceParams],
      }
    }

    /** Toplam sayi: liste isteklerinde filtre ve arama asamasi basina onbellekli (sayfa derinliginden bagimsiz) */
    const resolveTotal = async (
      compiled: { countSql: string; countParams: unknown[] },
      stage: SearchStage
    ): Promise<number> => {
      const runCount = async () => {
        const totalRes = await runQuery('toplam sayi', compiled.countSql, compiled.countParams)
        return Number(totalRes.rows?.[0]?.total || 0)
      }
      if (!isListing) return runCount()

      // Arama asamalari ayni filtreyi farkli genislikte sayar: anahtar asamayi ayirt eder
      const stageKey = stage.name ? `${countKey}:${stage.name}` : countKey
      const cached = await cachedJson(
        stageKey,
        LISTING_CACHE_TTL_MS,
        async () => ({ total: await runCount() }),
        { staleIfError: true }
      )
      if (cached.stale) {
        console.warn('[Product search] toplam sayi sorgusu hata verdi, bayat sayi kullanildi:', stageKey)
      }
      return Number(JSON.parse(cached.body).total)
    }

    const buildPayload = async () => {
      const bounds = await resolvePriceBounds()

      // Aramada ilk sonuclu asama kullanilir (arama yoksa tek asama vardir)
      let selected = compileStage(stages[0], bounds)
      let total = await resolveTotal(selected, stages[0])
      for (let i = 1; i < stages.length && total === 0; i++) {
        selected = compileStage(stages[i], bounds)
        total = await resolveTotal(selected, stages[i])
      }

      if (total === 0) {
        return {
          products: [],
          count: 0,
          limit,
          offset,
          query: search || null,
        }
      }

      // Katalog sonunu asan sayfa istenirse bos liste doner
      if (offset >= total) {
        return {
          products: [],
          count: total,
          limit,
          offset,
          query: search || null,
        }
      }

      const pageRes = await runQuery('sayfa', selected.page.sql, selected.page.params)
      const rows = pageRes.rows || []

      if (!rows.length) {
        return {
          products: [],
          count: total,
          limit,
          offset,
          query: search || null,
        }
      }

      // ---------- Sayfa verisi ----------
      const ids = rows.map((r) => r.id)
      const priceById = new Map(rows.map((r) => [r.id, Number(r.price)]))

      const products = await productModule.listProducts(
        { id: ids },
        { relations: ['variants', 'images', 'collection', 'categories'], take: ids.length }
      )

      const byId = new Map<string, any>(
        (products || []).map((p: any): [string, any] => [p.id, p])
      )

      // hide_zero_stock admin ayari: stoksuzlari sayfadan at (sayfa sayisi yaklasik olur)
      let hideZeroStock = false
      try {
        const raw = await storeSettings.getSettingValue('catalog.hide_zero_stock', false)
        hideZeroStock = raw === true || raw === 'true'
      } catch {
        /* varsayilan */
      }

      let shaped = rows
        .map((r) => {
          const p = byId.get(r.id)
          if (!p) return null
          const amount = priceById.get(r.id) || 0
          return {
            id: p.id,
            title: p.title,
            handle: p.handle,
            description: p.description,
            thumbnail: p.thumbnail,
            metadata: p.metadata,
            collection_id: p.collection_id ?? null,
            collection: p.collection ?? null,
            categories: p.categories || [],
            images: p.images || [],
            // USD baz fiyat; storefront kur ile cevirir
            display_price: { amount, currency_code: BASE_CURRENCY },
            variants: (p.variants || []).map((v: any) => ({
              id: v.id,
              title: v.title,
              prices: [{ amount, currency_code: BASE_CURRENCY }],
            })),
          }
        })
        .filter((p): p is any => p !== null)

      if ((handle || id) && shaped.length === 1) {
        try {
          const target = shaped[0]
          if (target?.metadata?.provider === 'kinguin' || target?.metadata?.kinguin_id) {
            const kinguinService = req.scope.resolve('kinguin') as any
            let kpRows = await kinguinService
              .listKinguinProducts({ medusa_product_id: target.id }, { take: 1 })
              .catch(() => [])
            if (!kpRows?.length && target?.metadata?.kinguin_id) {
              kpRows = await kinguinService
                .listKinguinProducts({ kinguin_id: String(target.metadata.kinguin_id) }, { take: 1 })
                .catch(() => [])
            }
            let kp = kpRows?.[0]
            let raw = (kp?.raw_payload || {}) as Record<string, any>

            // Eger raw_payload icinde activationDetails veya languages yoksa tekil Kinguin API'den cek (ilk acilista zenginlestir)
            if (
              kp?.kinguin_id &&
              raw.activationDetails === undefined &&
              !Array.isArray(raw.languages) &&
              typeof kinguinService.getProduct === 'function'
            ) {
              try {
                const fresh = await Promise.race([
                  kinguinService.getProduct(String(kp.kinguin_id)),
                  new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
                ])
                if (fresh?.raw) {
                  raw = fresh.raw
                  if (fresh.description) kp.description = fresh.description
                  await kinguinService.upsertProduct(fresh).catch(() => undefined)
                }
              } catch {
                /* Kinguin API gecici hatasi sayfa acilisini bozmaz */
              }
            }

            const enrichedDesc = cleanKinguinDescription(kp?.description || raw.description)
            const activationDetails = cleanKinguinDescription(raw.activationDetails)
            const languages = Array.isArray(raw.languages)
              ? raw.languages.map((l: any) => String(l).trim()).filter(Boolean)
              : target.metadata?.languages || []
            const developer =
              Array.isArray(raw.developers) && raw.developers.length
                ? raw.developers.join(', ')
                : target.metadata?.developer
            const publisher =
              Array.isArray(raw.publishers) && raw.publishers.length
                ? raw.publishers.join(', ')
                : target.metadata?.publisher
            const releaseDate = kp?.release_date
              ? new Date(kp.release_date).toISOString().slice(0, 10)
              : raw.releaseDate || target.metadata?.release_date

            shaped[0] = {
              ...target,
              description: enrichedDesc || target.description,
              metadata: {
                ...(target.metadata || {}),
                ...(languages.length ? { languages } : {}),
                ...(activationDetails ? { activation_details: activationDetails } : {}),
                ...(developer ? { developer } : {}),
                ...(publisher ? { publisher } : {}),
                ...(releaseDate ? { release_date: releaseDate } : {}),
              },
            }
          }
        } catch (e: any) {
          console.warn('[Product search] Kinguin detay zenginlestirme atlandi:', e?.message)
        }
      }

      if (hideZeroStock && !handle && !id && shaped.length) {
        try {
          const keyInventoryService = req.scope.resolve('keyInventory') as any
          const checks = await Promise.all(
            shaped.map(async (p: any) => ({
              p,
              stock: await keyInventoryService.getInventoryCount(p.id).catch(() => 0),
            }))
          )
          shaped = checks.filter(({ stock }) => stock > 0).map(({ p }) => p)
        } catch (e: any) {
          console.warn('[Product search] stok filtresi atlandi:', e?.message)
        }
      }

      return {
        products: shaped,
        count: total,
        limit,
        offset,
        query: search || null,
      }
    }

    if (isListing) {
      const result = await cachedJson(responseKey, LISTING_CACHE_TTL_MS, buildPayload, {
        staleIfError: true,
      })
      if (result.stale) {
        console.warn('[Product search] sorgu hatasi, bayat yanit gonderildi:', responseKey)
      }
      sendCachedJson(res, result)
      return
    }

    res.json(await buildPayload())
  } catch (error: any) {
    console.error('Product search error:', error)
    res.status(500).json({
      message: 'Failed to search products',
      error: error.message,
    })
  }
}
