/**
 * Çekirdek (stock) müşteri uçlarına ait yol kuralları — api/middlewares.ts
 * güvenlik kapılarında kullanılır.
 *
 * 2026-11-29 olayı: çekirdek `/auth/:actor_type/:auth_provider/register` yalnız
 * hız sınırına tabiydi ve ardından çağrılan çekirdek `POST /store/customers`
 * hiç denetimsizdi. İkisi birlikte bizim /store/auth/register korumalarını
 * (küçük harf, tekrar kontrolü, kara liste, IP izi) atlayıp mağaza sahibinin
 * e-postasının büyük/küçük harf varyantıyla hesap açtı.
 *
 * Express yönlendirmesi büyük/küçük harfe duyarsızdır ve yol segmentlerini
 * çözer; bu yüzden karşılaştırmalar her zaman çözülmüş + küçük harfli yol
 * üzerinden yapılır.
 */

/** İsteğin yol kısmını çözer (percent-encoding) ve küçük harfe çevirir. */
export function normalizeRequestPath(rawUrl: string): string {
  const raw = String(rawUrl || "").trim()
  const questionMark = raw.indexOf("?")
  const rawPath = questionMark === -1 ? raw : raw.slice(0, questionMark)
  try {
    return decodeURIComponent(rawPath).toLowerCase()
  } catch {
    return rawPath.toLowerCase()
  }
}

// İlk segmenti bu olan yollar çekirdek müşteri-auth ucu değildir:
//   user         -> admin girişi (storefront /admin paneli, /auth/user/emailpass)
//   oauth        -> bizim sosyal giriş akışımız (/auth/oauth/:provider[/callback])
//   session/token/mfa/verification -> çekirdek oturum araçları (müşteri kaydı açmaz)
const RESERVED_AUTH_PREFIXES = new Set([
  "user",
  "oauth",
  "session",
  "token",
  "mfa",
  "verification",
])

/**
 * Çekirdek auth ucu: `/auth/:actor_type/:auth_provider[/(register|callback|
 * reset-password|update)]` ve `/auth/:auth_provider/user` (kimlikle admin
 * hesabı açma). Actor tipi ne olursa olsun (customer ya da başka bir değer)
 * kapatılır — kayıt rotası actor tipini doğrulamadan çalışır.
 * `/auth/user/*` (admin girişi) ve `/auth/oauth/*` (kendi akışımız) açık kalır.
 */
export function isCoreCustomerAuthPath(rawUrl: string): boolean {
  const segments = normalizeRequestPath(rawUrl).split("/").filter(Boolean)
  if (segments[0] !== "auth" || segments.length < 3) return false
  return !RESERVED_AUTH_PREFIXES.has(segments[1])
}

/**
 * Çekirdek müşteri oluşturma: `POST /store/customers` (sondaki / ve sorgu
 * dizisi dahil). `/store/customers/me*` (profil, siparişler, anahtarlar)
 * müşterinin kendi uçlarıdır — kapsanmaz.
 */
export function isCoreCustomerCreateRequest(method: string, rawUrl: string): boolean {
  if (String(method || "").toUpperCase() !== "POST") return false
  return /^\/store\/customers\/?$/.test(normalizeRequestPath(rawUrl))
}
