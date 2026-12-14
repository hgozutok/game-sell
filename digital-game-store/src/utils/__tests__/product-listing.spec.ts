/**
 * product-listing birim testleri: siralama cozumlemesi, sorgu kipi secimi,
 * yurume sorgusunun metni/parametre sirasi ve onbellek anahtarlari.
 */
import {
  WALK_MAX_ROWS,
  buildWalkPageQuery,
  listingCountKey,
  listingResponseKey,
  resolveListingSort,
  shouldWalkListing,
} from "../product-listing"

const base = { isListing: true, sort: "newest" as const, offset: 0, limit: 20 }

function placeholders(sql: string): number {
  return (sql.match(/\?/g) || []).length
}

describe("resolveListingSort", () => {
  it("bilinen degerleri cozumler", () => {
    expect(resolveListingSort("price_asc", false)).toBe("price_asc")
    expect(resolveListingSort("low-high", false)).toBe("price_asc")
    expect(resolveListingSort("price_desc", false)).toBe("price_desc")
    expect(resolveListingSort("high-low", false)).toBe("price_desc")
    expect(resolveListingSort("name", false)).toBe("name")
    expect(resolveListingSort("a-z", false)).toBe("name")
    expect(resolveListingSort("newest", true)).toBe("newest")
  })

  it("bilinmeyen degerler varsayilandir: aramada alaka, listelemede en yeni", () => {
    expect(resolveListingSort("", false)).toBe("newest")
    // Ana sayfa bolumleri sort_by=popular gonderir; bu varsayilan siralamadir
    expect(resolveListingSort("popular", false)).toBe("newest")
    expect(resolveListingSort("", true)).toBe("relevance")
    expect(resolveListingSort("popular", true)).toBe("relevance")
  })
})

describe("shouldWalkListing", () => {
  it("en yeni siralamanin yuzeysel sayfalari indeks uzerinde yurunur", () => {
    expect(shouldWalkListing(base)).toBe(true)
    expect(shouldWalkListing({ ...base, offset: WALK_MAX_ROWS - 20 })).toBe(true)
  })

  it("derin sayfalar toplama sorgusuna kalir", () => {
    expect(shouldWalkListing({ ...base, offset: WALK_MAX_ROWS - 19 })).toBe(false)
    expect(shouldWalkListing({ ...base, offset: 10000 })).toBe(false)
    expect(shouldWalkListing({ ...base, offset: 3990, limit: 12 })).toBe(false)
  })

  it("diger siralamalar ve tekil urun istekleri yurumez", () => {
    expect(shouldWalkListing({ ...base, sort: "price_asc" })).toBe(false)
    expect(shouldWalkListing({ ...base, sort: "price_desc" })).toBe(false)
    expect(shouldWalkListing({ ...base, sort: "name" })).toBe(false)
    expect(shouldWalkListing({ ...base, sort: "relevance" })).toBe(false)
    expect(shouldWalkListing({ ...base, isListing: false })).toBe(false)
  })
})

describe("buildWalkPageQuery", () => {
  const productWhere = [
    `p.status = 'published'`,
    `p.deleted_at IS NULL`,
    `p.metadata->>'platform' = ?`,
    `(p.collection_id = ? OR p.metadata->>'platform' ILIKE (SELECT title FROM product_collection WHERE id = ?))`,
  ]
  const params = ["Steam", "pcol_1", "pcol_1"]

  it("urun sirasini indeksten okur, fiyati her aday icin ayri ceker", () => {
    const query = buildWalkPageQuery({ productWhere, params, priceBounds: [], limit: 20, offset: 40 })
    expect(query.sql).toContain(`FROM product p`)
    expect(query.sql).toContain(`LEFT JOIN LATERAL (`)

    // Fiyat alt sorgusu: urunun gecerli USD fiyatlari arasindaki en dusugu
    const lateral = query.sql.slice(query.sql.indexOf("LEFT JOIN LATERAL ("), query.sql.indexOf(") pr ON true"))
    expect(lateral).toContain("SELECT MIN(pr.amount) AS min_amount")
    expect(lateral).toContain("FROM product_variant v")
    expect(lateral).toContain("JOIN product_variant_price_set vps ON vps.variant_id = v.id AND vps.deleted_at IS NULL")
    expect(lateral).toContain("JOIN price pr ON pr.price_set_id = vps.price_set_id")
    expect(lateral).toContain("pr.deleted_at IS NULL")
    expect(lateral).toContain("pr.currency_code = 'usd'")
    expect(lateral).toContain("WHERE v.product_id = p.id AND v.deleted_at IS NULL AND pr.amount > 0")

    expect(query.sql).toContain(`ORDER BY p.created_at DESC, p.id DESC`)
    expect(query.sql.trim().endsWith(`LIMIT ? OFFSET ?`)).toBe(true)
  })

  it("fiyat filtresi yokken yalniz gecerli fiyat kosulu eklenir", () => {
    const query = buildWalkPageQuery({ productWhere, params, priceBounds: [], limit: 20, offset: 0 })
    expect(query.sql).toContain(
      `WHERE ${[...productWhere, "pr.min_amount IS NOT NULL"].join(" AND ")}\n`
    )
    expect(query.params).toEqual([...params, 20, 0])
    expect(placeholders(query.sql)).toBe(query.params.length)
  })

  it("fiyat kosullari urun filtrelerinden sonra, sayfalama oncesi baglanir", () => {
    const query = buildWalkPageQuery({
      productWhere,
      params,
      priceBounds: [
        { op: ">=", cents: 500 },
        { op: "<=", cents: 10870 },
      ],
      limit: 12,
      offset: 60,
    })
    expect(query.sql).toContain(
      `WHERE ${[...productWhere, "pr.min_amount IS NOT NULL", "pr.min_amount >= ?", "pr.min_amount <= ?"].join(" AND ")}`
    )
    expect(query.params).toEqual([...params, 500, 10870, 12, 60])
    expect(placeholders(query.sql)).toBe(query.params.length)
  })
})

describe("onbellek anahtarlari", () => {
  const input = {
    search: null as string | null,
    platform: "Steam",
    genre: undefined,
    collectionId: "pcol_1",
    categoryId: undefined,
    priceMinCents: null as number | null,
    priceMaxCents: 5000 as number | null,
    sort: "newest" as const,
    limit: 20,
    offset: 0,
  }

  it("sayfa ve siralama degisirse yanit anahtari degisir, sayi anahtari ayni kalir", () => {
    const page2 = { ...input, offset: 20 }
    expect(listingResponseKey(page2)).not.toBe(listingResponseKey(input))
    expect(listingCountKey(page2)).toBe(listingCountKey(input))

    const byPrice = { ...input, sort: "price_asc" as const }
    expect(listingResponseKey(byPrice)).not.toBe(listingResponseKey(input))
    expect(listingCountKey(byPrice)).toBe(listingCountKey(input))
  })

  it("filtre degisince iki anahtar da degisir", () => {
    const other = { ...input, platform: "Xbox" }
    expect(listingResponseKey(other)).not.toBe(listingResponseKey(input))
    expect(listingCountKey(other)).not.toBe(listingCountKey(input))
  })

  it("bos ve bosluk degerler verilmediyle ayni anahtari verir", () => {
    const empty = { ...input, platform: "  ", collectionId: null }
    expect(listingResponseKey(empty)).toBe(listingResponseKey({ ...input, platform: null, collectionId: "" }))
    expect(listingCountKey(empty)).toBe(listingCountKey({ ...input, platform: "", collectionId: undefined }))
  })

  it("filtre degerlerinin bosluklari anahtarda normalize edilir", () => {
    expect(listingCountKey({ ...input, platform: " Steam " })).toBe(listingCountKey(input))
  })
})
