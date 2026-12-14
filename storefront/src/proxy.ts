import { NextResponse, type NextRequest } from 'next/server'
import { LOCALE_COOKIE, matchAcceptLanguage } from '@/i18n/config'

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365

/**
 * Duz http ile gelen istekleri https'ye tasir. Cloudflare http adresini
 * yonlendirmiyor; http sayfadaki uygulama istekleri https API'sine CORS on
 * kontrolunda reddediliyordu (urunler, arama ve ayarlar hic yuklenmiyordu).
 *
 * Sema, Cloudflare'in her vekil istekle ekledigi CF-Visitor basligindan
 * okunur. x-forwarded-proto'ya guvenilmez: Next eksikken kendiliginden "http"
 * koyar, boylece https istegi yonlenir ve dongu olur. CF-Visitor yoksa (yerel
 * gelistirme, dogrudan erisim) dokunulmaz.
 */
function redirectToHttps(request: NextRequest): NextResponse | null {
  const visitor = request.headers.get('cf-visitor')
  if (!visitor) return null

  let scheme: unknown
  try {
    scheme = (JSON.parse(visitor) as { scheme?: unknown }).scheme
  } catch {
    return null
  }
  if (scheme !== 'http') return null

  // Sunucuya istekleri yalniz Cloudflare tuneli ulastirir; Host ziyaret edilen adrin kendisi
  const host = request.headers.get('host')
  if (!host || !/^[a-z0-9.-]+(?::\d+)?$/i.test(host)) return null

  const url = new URL(request.nextUrl.pathname + request.nextUrl.search, `https://${host.replace(/:80$/, '')}`)
  return NextResponse.redirect(url, 308)
}

/**
 * Ilk ziyarette tarayici diline gore cerez yazar; sonraki isteklerde
 * sunucu bilesenleri ayni dili render eder.
 *
 * Ayrica istek yolunu `x-pathname` istek basligi ile sunucu bilesenlerine
 * tasir: root layout headers() ile yolu edinemedigi icin canonical ve og:url
 * bu basligi izler (bkz. app/layout.tsx).
 */
export function proxy(request: NextRequest) {
  const redirect = redirectToHttps(request)
  if (redirect) return redirect

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-pathname', request.nextUrl.pathname)

  const response = NextResponse.next({ request: { headers: requestHeaders } })

  if (!request.cookies.get(LOCALE_COOKIE)) {
    const locale = matchAcceptLanguage(request.headers.get('accept-language'))
    response.cookies.set(LOCALE_COOKIE, locale, {
      path: '/',
      maxAge: ONE_YEAR_SECONDS,
      sameSite: 'lax',
    })
  }

  return response
}

export const config = {
  matcher: [
    // Statik dosyalar, sitemap/robots/llms ve Next dahili yollari disinda her istek.
    '/((?!_next/static|_next/image|favicon.ico|sitemap\\.xml|sitemap/|robots\\.txt|llms\\.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|map|woff|woff2|ttf|xml|txt)$).*)',
  ],
}
