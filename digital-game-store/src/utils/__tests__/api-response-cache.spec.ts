/**
 * api-response-cache birim testleri: isabet, ttl, eszamanli build paylasimi,
 * hatanin onbellenmemesi ve bosalatma.
 */
import {
  cachedJson,
  clearApiResponseCache,
  resetApiResponseCache,
} from "../api-response-cache"

describe("api-response-cache", () => {
  let now = 1_000_000
  let spy: jest.SpyInstance

  beforeEach(() => {
    resetApiResponseCache()
    spy = jest.spyOn(Date, "now").mockImplementation(() => now)
  })

  afterEach(() => spy.mockRestore())

  it("ayni anahtardan ikinci istek onbellekten doner", async () => {
    const build = jest.fn(async () => ({ a: 1 }))
    const first = await cachedJson("k", 1000, build)
    const second = await cachedJson("k", 1000, build)
    expect(first).toEqual({ body: '{"a":1}', hit: false })
    expect(second).toEqual({ body: '{"a":1}', hit: true })
    expect(build).toHaveBeenCalledTimes(1)
  })

  it("ttl dolunca yeniden olusturulur", async () => {
    const value = { n: 1 }
    const build = jest.fn(async () => ({ ...value }))
    await cachedJson("k", 1000, build)
    now += 999
    expect((await cachedJson("k", 1000, build)).hit).toBe(true)
    now += 1
    value.n = 2
    expect(await cachedJson("k", 1000, build)).toEqual({ body: '{"n":2}', hit: false })
    expect(build).toHaveBeenCalledTimes(2)
  })

  it("farkli anahtarlar ayri tutulur", async () => {
    const build = jest.fn(async (k: string) => ({ k }))
    await cachedJson("a", 1000, () => build("a"))
    expect(await cachedJson("b", 1000, () => build("b"))).toEqual({ body: '{"k":"b"}', hit: false })
  })

  it("eszamanli istekler tek build'i paylasir", async () => {
    let finish!: (v: unknown) => void
    const build = jest.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    const p1 = cachedJson("k", 1000, build)
    const p2 = cachedJson("k", 1000, build)
    finish({ ok: true })
    expect((await p1).body).toBe('{"ok":true}')
    expect((await p2).body).toBe('{"ok":true}')
    expect(build).toHaveBeenCalledTimes(1)
  })

  it("hata firlatan build onbelleklenmez", async () => {
    const build = jest
      .fn()
      .mockRejectedValueOnce(new Error("db yok"))
      .mockResolvedValue({ a: 1 })
    await expect(cachedJson("k", 1000, build)).rejects.toThrow("db yok")
    expect(await cachedJson("k", 1000, build)).toEqual({ body: '{"a":1}', hit: false })
  })

  it("clear prefix ile kismi, argumentsiz tamamen bosalatir", async () => {
    await cachedJson("store:settings", 1000, async () => ({}))
    await cachedJson("store:rates", 1000, async () => ({}))
    clearApiResponseCache("store:settings")
    expect((await cachedJson("store:rates", 1000, async () => ({}))).hit).toBe(true)
    expect((await cachedJson("store:settings", 1000, async () => ({ x: 1 }))).body).toBe('{"x":1}')
    clearApiResponseCache()
    expect((await cachedJson("store:rates", 1000, async () => ({ y: 2 }))).body).toBe('{"y":2}')
  })
})
