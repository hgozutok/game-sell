/**
 * /store/products/search icin arama kosullari. Aranan ifade tek parca olarak
 * degil sozcukler halinde baslikta aranir. Hepsi saf fonksiyon: uretilen sorgu
 * metni ve parametre sirasi birim testleriyle (bkz. __tests__) denetlenir.
 *
 * Neden: eski sorgu ifadenin baslikta bitisik ve birebir gecmesini istiyordu.
 * "counter strike" (baslikta "Counter-Strike"), "assassins creed" ("Assassin's
 * Creed"), "elden-ring" ve "gta 5" gibi yaygin aramalar bos donuyordu.
 */

export type SearchStage = {
  /** Onbellek anahtarlarinda asamayi ayirt eden ek */
  name: "all" | "any"
  /** Urun tablosuna iliskin arama kosulu (bag degerleri params'ta) */
  where: string
  params: unknown[]
  /** Alaka puani ifadesi (SELECT icin; bag degerleri scoreParams'ta) */
  score: string
  scoreParams: unknown[]
}

/** Baslikta kesin olarak aranacak en fazla sozcuk (sorgu ve parametre siniri) */
export const MAX_SEARCH_WORDS = 8

/**
 * Basligin kesme isaretlerinden arindirilmis hali: "assassin's" yazildiginda da
 * "assassins" yazildiginda da "Assassin's Creed" eslesir.
 */
export const SEARCH_TITLE = "REPLACE(REPLACE(p.title, '''', ''), '’', '')"

/**
 * Yaygin kisaltmalar ve baslikta gecen tam adlari. Bir sozcuk hem kendisi hem
 * karsiliklariyla eslesir; ornek "gta 5" -> "Grand Theft Auto V" bulur.
 * Liste bilincli olarak kisa: her madde yalniz o sozcuk arandiginda devreye
 * girer ve sonucu genisletir.
 */
export const SEARCH_ALIASES: Record<string, string[]> = {
  gta: ["grand theft auto"],
  cod: ["call of duty"],
  csgo: ["counter strike"],
  cs2: ["counter strike"],
  wow: ["world of warcraft"],
  nfs: ["need for speed"],
  rdr: ["red dead redemption"],
  rdr2: ["red dead redemption 2"],
  gow: ["god of war"],
  fifa: ["ea sports fc"],
  psn: ["playstation network"],
}

/** Aranan ifadeyi kucuk harf sozcuklere ayirir; kesme isareti ayirici degildir. */
export function parseSearchWords(search: string): string[] {
  const words: string[] = []
  for (const word of String(search || "")
    .replace(/['’`]/g, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)) {
    if (!word || words.includes(word)) continue
    words.push(word)
    if (words.length === MAX_SEARCH_WORDS) break
  }
  return words
}

/** Sozcugun kendisi ve kisaltma karsiliklari */
function variants(word: string): string[] {
  return [word, ...(SEARCH_ALIASES[word] || []).filter((alias) => alias !== word)]
}

/**
 * Aramanin asamalari:
 *   1) "all" — arananin tum sozcukleri basliginda gecen urunler,
 *   2) "any" — hicbiri bulunamazsa, sozcuklerden en cogunu basliginda tasiyanlar.
 *
 * Puan, baslikta gecen her ifadenin uzunlugu toplamidir: "gta 5" aramasinda
 * "Grand Theft Auto" icerenler tek basina "5" icerenlerden onde durur.
 * Sozcuk cikmayan bir arama (yalniz isaret) hicbir urunle eslesmez.
 */
export function buildSearchStages(search: string): SearchStage[] {
  const words = parseSearchWords(search)
  if (!words.length) {
    return [{ name: "all", where: "1 = 0", params: [], score: "0", scoreParams: [] }]
  }

  // Her sozcuk bir grup: kendisi VEYA kisaltma karsiligi
  const groups = words.map((word) => {
    const options = variants(word)
    return {
      condition: options.map(() => `${SEARCH_TITLE} ILIKE ?`).join(" OR "),
      params: options.map((option) => `%${option}%`),
      score: options
        .map((option) => `(CASE WHEN ${SEARCH_TITLE} ILIKE ? THEN ${option.length} ELSE 0 END)`)
        .join(" + "),
      scoreParams: options.map((option) => `%${option}%`),
    }
  })

  const build = (name: "all" | "any", joiner: " AND " | " OR "): SearchStage => ({
    name,
    where: groups.map((group) => `(${group.condition})`).join(joiner),
    params: groups.flatMap((group) => group.params),
    score: groups.map((group) => `(${group.score})`).join(" + "),
    scoreParams: groups.flatMap((group) => group.scoreParams),
  })

  return [build("all", " AND "), build("any", " OR ")]
}
