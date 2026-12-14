/**
 * product-search birim testleri: aranan ifadenin sozcuklere ayrilmasi, asamali
 * arama kosullarinin metni/parametre sirasi ve kisaltma karsiliklari.
 */
import {
  MAX_SEARCH_WORDS,
  SEARCH_ALIASES,
  SEARCH_TITLE,
  buildSearchStages,
  parseSearchWords,
} from "../product-search"

function placeholders(sql: string): number {
  return (sql.match(/\?/g) || []).length
}

describe("parseSearchWords", () => {
  it("ifadeyi kucuk harf sozcuklere ayirir", () => {
    expect(parseSearchWords("Grand Theft Auto")).toEqual(["grand", "theft", "auto"])
    expect(parseSearchWords("  FIFA   25 ")).toEqual(["fifa", "25"])
  })

  it("kesme isareti ve tire ayirici/isaret olarak normallesir", () => {
    // "assassin's" -> "assassins": basliktaki "Assassin's Creed" ile eslesir
    expect(parseSearchWords("Assassin's Creed")).toEqual(["assassins", "creed"])
    expect(parseSearchWords("assassin’s creed")).toEqual(["assassins", "creed"])
    expect(parseSearchWords("counter-strike")).toEqual(["counter", "strike"])
    expect(parseSearchWords("elden-ring")).toEqual(["elden", "ring"])
  })

  it("turkce harfleri ve rakamlari korur, isaretleri atar", () => {
    expect(parseSearchWords("NBA 2K25")).toEqual(["nba", "2k25"])
    expect(parseSearchWords("%100_")).toEqual(["100"])
    expect(parseSearchWords("ıışğüöç ĞÜÖÇ")).toEqual(["ıışğüöç", "ğüöç"])
  })

  it("yinelemeleri atar ve en fazla MAX_SEARCH_WORDS sozcuk alir", () => {
    expect(parseSearchWords("minecraft java minecraft")).toEqual(["minecraft", "java"])
    const many = parseSearchWords("w1 w2 w3 w4 w5 w6 w7 w8 w9 w10")
    expect(many).toHaveLength(MAX_SEARCH_WORDS)
    expect(many.slice(-1)).toEqual(["w8"])
  })

  it("bosa dusen ifadeler sozcuk vermez", () => {
    expect(parseSearchWords("")).toEqual([])
    expect(parseSearchWords("   ")).toEqual([])
    expect(parseSearchWords("---")).toEqual([])
  })
})

describe("buildSearchStages", () => {
  it("once tum sozcukler, sonra herhangi biri olmak uzere iki asama doner", () => {
    const stages = buildSearchStages("minecraft java")
    expect(stages.map((stage) => stage.name)).toEqual(["all", "any"])

    expect(stages[0].where).toBe(`(${SEARCH_TITLE} ILIKE ?) AND (${SEARCH_TITLE} ILIKE ?)`)
    expect(stages[1].where).toBe(`(${SEARCH_TITLE} ILIKE ?) OR (${SEARCH_TITLE} ILIKE ?)`)
    expect(stages[0].params).toEqual(["%minecraft%", "%java%"])
    expect(stages[1].params).toEqual(["%minecraft%", "%java%"])
  })

  it("sozcukler basligin kesme isaretlerinden arindirilmis halinde aranir", () => {
    expect(SEARCH_TITLE).toBe("REPLACE(REPLACE(p.title, '''', ''), '’', '')")
  })

  it("puan baslikta gecen her ifadenin uzunlugu toplamidir", () => {
    const [stage] = buildSearchStages("minecraft java")
    expect(stage.score).toBe(
      [
        `((CASE WHEN ${SEARCH_TITLE} ILIKE ? THEN 9 ELSE 0 END))`,
        `((CASE WHEN ${SEARCH_TITLE} ILIKE ? THEN 4 ELSE 0 END))`,
      ].join(" + ")
    )
    expect(stage.scoreParams).toEqual(["%minecraft%", "%java%"])
  })

  it("kisaltma hem kendisi hem tam adiyla eslesir", () => {
    const [stage] = buildSearchStages("gta 5")
    expect(stage.where).toBe(
      `(${SEARCH_TITLE} ILIKE ? OR ${SEARCH_TITLE} ILIKE ?) AND (${SEARCH_TITLE} ILIKE ?)`
    )
    expect(stage.params).toEqual(["%gta%", "%grand theft auto%", "%5%"])
    expect(stage.scoreParams).toEqual(stage.params)
    // "Grand Theft Auto" (16 karakter) tek basina "5" (1) icerenlerden onde
    expect(stage.score).toContain("THEN 16 ELSE 0")
    expect(stage.score).toContain("THEN 1 ELSE 0")
  })

  it("yalniz isaretlerden olusan arama hicbir urunle eslesmez", () => {
    expect(buildSearchStages("---")).toEqual([
      { name: "all", where: "1 = 0", params: [], score: "0", scoreParams: [] },
    ])
  })

  it("kosul ve puan ifadelerindeki bag sayisi parametre sayisina esittir", () => {
    for (const query of ["gta 5", "assassin's creed", "counter-strike", "the last of us part 2 ps5"]) {
      for (const stage of buildSearchStages(query)) {
        expect(placeholders(stage.where)).toBe(stage.params.length)
        expect(placeholders(stage.score)).toBe(stage.scoreParams.length)
        // Sozcukler yalniz harf/rakam: LIKE jokeri bag degerine sizamaz
        expect(stage.params.every((param) => !String(param).slice(1, -1).match(/[%_]/))).toBe(true)
      }
    }
  })

  it("kisaltma tablosundaki her madde tek ve gecerli bir sozcuktur", () => {
    for (const [word, aliases] of Object.entries(SEARCH_ALIASES)) {
      expect(parseSearchWords(word)).toEqual([word])
      for (const alias of aliases) expect(parseSearchWords(alias).join(" ")).toBe(alias)
    }
  })
})
