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

  it("staleIfError ile sureci dolmus kopya varsa hata yerine o gonderilir", async () => {
    const build = jest
      .fn()
      .mockResolvedValueOnce({ n: 1 })
      .mockRejectedValueOnce(new Error("shared memory dolu"))
    await cachedJson("k", 1000, build, { staleIfError: true })
    now += 1001
    expect(await cachedJson("k", 1000, build, { staleIfError: true })).toEqual({
      body: '{"n":1}',
      hit: false,
      stale: true,
    })
  })

  it("staleIfError aciksa da eski kopya yoksa hata yayilir", async () => {
    const build = jest.fn().mockRejectedValue(new Error("db yok"))
    await expect(cachedJson("k", 1000, build, { staleIfError: true })).rejects.toThrow("db yok")
  })

  it("secenek verilmeyince sureci dolmus kopya hata durumunda kullanilmaz", async () => {
    const build = jest
      .fn()
      .mockResolvedValueOnce({ n: 1 })
      .mockRejectedValueOnce(new Error("db yok"))
    await cachedJson("k", 1000, build)
    now += 1001
    await expect(cachedJson("k", 1000, build)).rejects.toThrow("db yok")
  })

  it("toplam govde boyutu asilinca en uzak zamanda kullanilan girdi atilir", async () => {
    const MiB = 1024 * 1024
    const doldur = (key: string) => cachedJson(key, 1000, async () => ({ pad: "x".repeat(MiB) }))
    const taze = (key: string) => cachedJson(key, 1000, async () => ({ taze: true }))

    for (let i = 0; i < 31; i++) await doldur(`k${i}`)
    // k0'i en son kullanilan yap; sonra tasma yaratacak bir girdi ekle
    expect((await cachedJson("k0", 1000, async () => ({}))).hit).toBe(true)
    await doldur("yeni")

    expect((await taze("k0")).hit).toBe(true)
    expect((await taze("yeni")).hit).toBe(true)
    expect(await taze("k1")).toEqual({ body: '{"taze":true}', hit: false })
  })

  it("asilma durumunda en eski kullanilan olsa bile taze girdi kalir, sureci gecen atilir", async () => {
    const MiB = 1024 * 1024
    const doldur = (key: string, ttl: number) =>
      cachedJson(key, ttl, async () => ({ pad: "x".repeat(MiB) }))

    await doldur("kalici", 100000)
    for (let i = 0; i < 30; i++) await doldur(`surecek${i}`, 1000)
    now += 1001
    await doldur("yeni", 1000)

    expect((await cachedJson("kalici", 1000, async () => ({ taze: true }))).hit).toBe(true)
    expect((await cachedJson("yeni", 1000, async () => ({ taze: true }))).hit).toBe(true)
  })

  it("girdi sayisi asilinca en eski girdiler atilir", async () => {
    for (let i = 0; i < 2005; i++) await cachedJson(`e${i}`, 1000, async () => ({ i }))
    const taze = (key: string) => cachedJson(key, 1000, async () => ({ taze: true }))
    expect(await taze("e0")).toEqual({ body: '{"taze":true}', hit: false })
    expect((await taze("e2004")).hit).toBe(true)
  })

  it("bosalatma sonrasi boyut sayaci sifirdan baslar", async () => {
    const MiB = 1024 * 1024
    for (let i = 0; i < 40; i++) await cachedJson(`k${i}`, 1000, async () => ({ pad: "x".repeat(MiB) }))
    clearApiResponseCache()
    await cachedJson("sonraki", 1000, async () => ({ pad: "x".repeat(MiB) }))
    expect((await cachedJson("sonraki", 1000, async () => ({}))).hit).toBe(true)
  })
})
