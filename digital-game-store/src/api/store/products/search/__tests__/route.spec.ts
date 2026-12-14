/**
 * /store/products/search rotasinin akisi: arama asamalarinin sirasi, sayfa
 * satirlarinin urun olarak dondurulmesi ve sayimlarin asama basina
 * onbelleklenmesi. Veritabani taklit edilir; SQL metinleri zaten saf
 * islevlerin testlerinde (utils/__tests__) denetlenir.
 */
import { Modules, ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { clearApiResponseCache } from "../../../../../utils/api-response-cache"
import { GET } from "../route"

type Row = Record<string, unknown>

/** Veritabani her sorguda siradaki sahte sonucu verir; sorgular kaydedilir. */
function harness(responses: Array<{ rows: Row[] }>) {
  const calls: Array<{ sql: string; values: unknown[] }> = []
  const res: any = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined,
    setHeader(key: string, value: string) {
      this.headers[key.toLowerCase()] = value
    },
    type() {
      return this
    },
    send(body: string) {
      this.body = JSON.parse(body)
    },
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(body: unknown) {
      this.body = body
    },
    on() {},
  }
  const scope = {
    resolve(key: string) {
      if (key === Modules.PRODUCT) {
        return {
          listProducts: async (config: any) =>
            (config.id as string[]).map((id) => ({ id, title: `title ${id}`, handle: `h-${id}`, variants: [] })),
        }
      }
      if (key === ContainerRegistrationKeys.PG_CONNECTION) {
        return {
          raw: async (sql: string, values: unknown[]) => {
            calls.push({ sql, values })
            const next = responses.shift()
            if (!next) throw new Error("beklenmeyen sorgu: " + sql.slice(0, 60))
            return next
          },
        }
      }
      if (key === "storeSettings") return { getSettingValue: async (_key: string, fallback: unknown) => fallback }
      if (key === "logger") return { warn() {}, error() {}, info() {}, debug() {} }
      throw new Error("beklenmeyen bagimlilik: " + key)
    },
  }

  const call = async (query: Record<string, string>) => {
    await GET({ query, scope, method: "GET" } as any, res)
    return { status: res.statusCode, cache: res.headers["x-api-cache"], body: res.body }
  }
  return { call, calls }
}

const page = [{ id: "prod_a", price: 1299 }, { id: "prod_b", price: 499 }]
// Magaza ust fiyat limiti varsayilani (100 EUR) USD kurus olarak
const CAP = 10870

beforeEach(() => clearApiResponseCache())

describe("aramasiz listeleme", () => {
  it("once sayar, sonra sayfayi ceker; sayfa satirlari urun olarak doner", async () => {
    const h = harness([{ rows: [{ total: 2 }] }, { rows: page }])
    const result = await h.call({ limit: "12", sort_by: "popular" })

    expect(result.status).toBe(200)
    expect(result.cache).toBe("miss")
    expect(result.body.count).toBe(2)
    expect(result.body.products.map((product: any) => product.id)).toEqual(["prod_a", "prod_b"])
    expect(result.body.products[0].display_price).toEqual({ amount: 1299, currency_code: "usd" })

    expect(h.calls).toHaveLength(2)
    expect(h.calls[0].sql).toContain("COUNT(*)")
    // Arama kosulu yok: yuzeysel sayfa indeks uzerinde yurunur, puan hesaplanmaz
    expect(h.calls[1].sql).toContain("LEFT JOIN LATERAL (")
    expect(h.calls[1].sql).not.toContain("search_score")
    expect(h.calls[1].values).toEqual([CAP, 12, 0])
  })

  it("ayni istek ikinci kez onbellekten doner", async () => {
    const h = harness([{ rows: [{ total: 2 }] }, { rows: page }])
    await h.call({ limit: "12" })
    const second = await h.call({ limit: "12" })

    expect(second.cache).toBe("hit")
    expect(h.calls).toHaveLength(2)
  })
})

describe("arama", () => {
  it("kati asama sonucluysa yalniz o kullanilir; siralama puana gore yapilir", async () => {
    const h = harness([{ rows: [{ total: 2 }] }, { rows: page }])
    const result = await h.call({ q: "minecraft java", limit: "12" })

    expect(result.status).toBe(200)
    expect(result.body.count).toBe(2)
    expect(result.body.products).toHaveLength(2)
    expect(h.calls).toHaveLength(2)

    const words = ["%minecraft%", "%java%"]
    const [count, list] = h.calls
    expect(count.sql).toContain(") AND (")
    expect(count.values).toEqual([...words, CAP])
    expect(list.sql).toContain(" AS search_score")
    expect(list.sql).toContain("ORDER BY search_score DESC, p.created_at DESC")
    // Puan ifadesinin bag degerleri SELECT'te once, arama kosulununkiler sonra
    expect(list.values).toEqual([...words, ...words, CAP, 12, 0])
  })

  it("kati asama bossa gevsek asama kullanilir: sayim, sayim, sayfa", async () => {
    const h = harness([{ rows: [{ total: 0 }] }, { rows: [{ total: 3 }] }, { rows: page }])
    const result = await h.call({ q: "gta legend", limit: "12" })

    expect(result.status).toBe(200)
    expect(result.body.count).toBe(3)
    expect(result.body.products).toHaveLength(2)
    expect(h.calls).toHaveLength(3)

    const words = ["%gta%", "%grand theft auto%", "%legend%"]
    const [strictCount, anyCount, list] = h.calls
    expect(strictCount.values).toEqual([...words, CAP])
    expect(anyCount.values).toEqual([...words, CAP])
    // Gevsek asamanin VEYA'si diger kosullardan parantezle ayrilir: tek basina
    // eslesen urun yayin/fiyat kosullarini atlatamaz
    expect(anyCount.sql).toMatch(/ AND \(\(.*\) OR \(.*\)\)\s+GROUP BY p\.id/)
    // Sayfa sorgusunda once puan ifadesinin, sonra arama kosulunun bag degerleri
    expect(list.values).toEqual([...words, ...words, CAP, 12, 0])
  })

  it("iki asama da bossa sayfa sorgusu yapilmaz", async () => {
    const h = harness([{ rows: [{ total: 0 }] }, { rows: [{ total: 0 }] }])
    const result = await h.call({ q: "zzzz qqqq", limit: "12" })

    expect(result.status).toBe(200)
    expect(result.body).toMatchObject({ products: [], count: 0, limit: 12, offset: 0, query: "zzzz qqqq" })
    expect(h.calls).toHaveLength(2)
  })

  it("sayimlar asama basina onbellekten gelir; diger sayfa yalniz sayfa sorgusu yapar", async () => {
    // Toplam 30: ikinci sayfa (offset 12) katalog icinde kalir
    const h = harness([
      { rows: [{ total: 0 }] },
      { rows: [{ total: 30 }] },
      { rows: page },
      { rows: page },
    ])
    await h.call({ q: "gta legend", limit: "12", offset: "0" })
    await h.call({ q: "gta legend", limit: "12", offset: "12" })

    expect(h.calls.map((c) => (c.sql.includes("COUNT(*)") ? "count" : "page"))).toEqual([
      "count",
      "count",
      "page",
      "page",
    ])
  })

  it("arama kosulu diger urun filtrelerinden sonra baglanir", async () => {
    const h = harness([{ rows: [{ total: 1 }] }, { rows: [{ id: "prod_a", price: 1299 }] }])
    const result = await h.call({ q: "fifa", platform: "Steam", limit: "12" })

    expect(result.status).toBe(200)
    expect(result.body.products).toHaveLength(1)
    expect(h.calls[0].values).toEqual(["Steam", "%fifa%", "%ea sports fc%", CAP])
  })

  it("arama + en yeni siralamasi yurume sorgusunu kullanir, puan hesaplanmaz", async () => {
    const h = harness([{ rows: [{ total: 2 }] }, { rows: page }])
    const result = await h.call({ q: "minecraft", sort_by: "newest", limit: "12" })

    expect(result.body.products).toHaveLength(2)
    const list = h.calls[1]
    expect(list.sql).toContain("LEFT JOIN LATERAL (")
    expect(list.sql).not.toContain("search_score")
    expect(list.values).toEqual(["%minecraft%", CAP, 12, 0])
  })

  it("tekil urun (id) isteginde sayim onbelleklenmez", async () => {
    const h = harness([{ rows: [{ total: 1 }] }, { rows: [{ id: "prod_a", price: 1299 }] }])
    const result = await h.call({ id: "prod_a", limit: "1" })

    expect(result.status).toBe(200)
    expect(result.body.products).toHaveLength(1)
    expect(result.cache).toBeUndefined()
    expect(h.calls[0].values).toEqual(["prod_a"])
  })
})
