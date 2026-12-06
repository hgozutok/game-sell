/**
 * customer-identity birim testleri: harf duyarsız yinelenen hesap araması ve
 * kimliğin e-postayla değil müşteri bağlantısıyla bulunması.
 */
import {
  findAccountByEmailCaseInsensitive,
  findEmailPassIdentityByEmail,
  findLinkedEmailPassIdentity,
} from "../customer-identity"

/** Sorgu zincirini kaydeden sahte knex; first() tablo için verilen satırı döner. */
function makeDb(rows: Record<string, any | undefined>) {
  const calls: Array<{ table: string; ops: string[][] }> = []
  const db: any = (table: string) => {
    const ops: string[][] = []
    calls.push({ table, ops })
    const record = (name: string) => (...args: any[]) => {
      ops.push([name, ...args])
      return chain
    }
    const chain: any = {
      where: record("where"),
      whereNull: record("whereNull"),
      whereRaw: record("whereRaw"),
      join: record("join"),
      leftJoin: record("leftJoin"),
      first: async (...columns: any[]) => {
        ops.push(["first", ...columns])
        return rows[table]
      },
    }
    return chain
  }
  db._calls = calls
  return db
}

function makeScope(db: any) {
  return { resolve: () => db }
}

describe("findAccountByEmailCaseInsensitive", () => {
  it("e-postayı küçültüp lower(email) ile arar", async () => {
    const db = makeDb({ customer: { id: "cus_1", email: "Info@Hupiplay.uk" } })
    const row = await findAccountByEmailCaseInsensitive(makeScope(db), " Info@Hupiplay.UK ")
    expect(row).toEqual({ id: "cus_1", email: "Info@Hupiplay.uk" })
    const ops = db._calls[0].ops
    expect(ops).toContainEqual(["whereRaw", "lower(email) = ?", ["info@hupiplay.uk"]])
    expect(ops).toContainEqual(["whereNull", "deleted_at"])
    expect(ops).toContainEqual(["where", "has_account", true])
  })

  it("eşleşme yoksa null döner; boş e-postada sorgu bile atmaz", async () => {
    const db = makeDb({ customer: undefined })
    expect(await findAccountByEmailCaseInsensitive(makeScope(db), "a@b.com")).toBeNull()
    const db2 = makeDb({ customer: { id: "cus_1" } })
    expect(await findAccountByEmailCaseInsensitive(makeScope(db2), "   ")).toBeNull()
    expect(db2._calls).toHaveLength(0)
  })
})

describe("findLinkedEmailPassIdentity", () => {
  it("bağlantıyı app_metadata.customer_id üzerinden arar, e-postaya bakmaz", async () => {
    const db = makeDb({
      "provider_identity as pi": { entity_id: "info@hupiplay.uk", auth_identity_id: "auth_1" },
    })
    const identity = await findLinkedEmailPassIdentity(makeScope(db), "cus_main")
    expect(identity).toEqual({
      entityId: "info@hupiplay.uk",
      authIdentityId: "auth_1",
      linkedCustomerId: "cus_main",
    })
    const ops = db._calls[0].ops
    expect(ops).toContainEqual(["where", "pi.provider", "emailpass"])
    expect(ops).toContainEqual(["whereRaw", "ai.app_metadata->>'customer_id' = ?", ["cus_main"]])
    expect(ops).toContainEqual(["whereNull", "ai.deleted_at"])
    expect(ops).toContainEqual(["whereNull", "pi.deleted_at"])
  })

  it("bağlı kimlik yoksa null döner", async () => {
    const db = makeDb({ "provider_identity as pi": undefined })
    expect(await findLinkedEmailPassIdentity(makeScope(db), "cus_x")).toBeNull()
  })
})

describe("findEmailPassIdentityByEmail", () => {
  it("birebir aynı (küçük harf) e-postalı kimliği bağlı müşterisiyle döner", async () => {
    const db = makeDb({
      "provider_identity as pi": {
        entity_id: "info@hupiplay.uk",
        auth_identity_id: "auth_1",
        app_metadata: { customer_id: "cus_main" },
        deleted_at: null,
      },
    })
    const identity = await findEmailPassIdentityByEmail(makeScope(db), "Info@Hupiplay.uk")
    expect(identity).toEqual({
      entityId: "info@hupiplay.uk",
      authIdentityId: "auth_1",
      linkedCustomerId: "cus_main",
    })
    // Harf varyantı bilerek aranmaz: parametre küçük harfe çevrilir
    expect(db._calls[0].ops).toContainEqual(["where", "pi.entity_id", "info@hupiplay.uk"])
  })

  it("app_metadata metin olarak gelirse ayrıştırır; bağlantı yoksa null", async () => {
    const db = makeDb({
      "provider_identity as pi": {
        entity_id: "x@y.com",
        auth_identity_id: "auth_2",
        app_metadata: '{"customer_id":"cus_9"}',
        deleted_at: null,
      },
    })
    expect((await findEmailPassIdentityByEmail(makeScope(db), "x@y.com"))?.linkedCustomerId).toBe("cus_9")

    const db2 = makeDb({
      "provider_identity as pi": {
        entity_id: "z@y.com",
        auth_identity_id: "auth_3",
        app_metadata: null,
        deleted_at: null,
      },
    })
    expect((await findEmailPassIdentityByEmail(makeScope(db2), "z@y.com"))?.linkedCustomerId).toBeNull()
  })

  it("silinmiş kimliği bağlı saymaz; kimlik yoksa null", async () => {
    const db = makeDb({
      "provider_identity as pi": {
        entity_id: "x@y.com",
        auth_identity_id: "auth_1",
        app_metadata: { customer_id: "cus_main" },
        deleted_at: "2026-12-05T00:00:00Z",
      },
    })
    expect((await findEmailPassIdentityByEmail(makeScope(db), "x@y.com"))?.linkedCustomerId).toBeNull()

    const db2 = makeDb({ "provider_identity as pi": undefined })
    expect(await findEmailPassIdentityByEmail(makeScope(db2), "x@y.com")).toBeNull()
  })
})
