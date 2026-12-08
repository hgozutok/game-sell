import type { Metadata } from 'next'
import { cookies, headers } from 'next/headers'
import { Inter } from 'next/font/google'
import './globals.css'
import { Providers } from './providers'
import SiteChrome from '@/components/layout/SiteChrome'
import GoogleAnalytics from '@/components/analytics/GoogleAnalytics'
import {
  DEFAULT_THEME,
  normalizeTheme,
  resolveEffectiveTheme,
  THEME_MODE_COOKIE,
  themeToCssVars,
  type ResolvedThemeMode,
  type ThemeSettings,
} from '@/lib/theme'
import {
  INTL_LOCALE,
  LOCALE_COOKIE,
  localeDir,
  matchAcceptLanguage,
  resolveLocale,
  translate,
  type Locale,
} from '@/i18n'

const inter = Inter({ subsets: ['latin'], display: 'swap' })

// Server-side istekler icin backend adresi (konteynerde compose agi)
const SERVER_API_URL =
  process.env.MEDUSA_BACKEND_URL_SERVER ||
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ||
  'http://localhost:9000'
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_PUBLISHABLE_KEY || ''

/** Admin paneldeki analytics ve tema ayarlarini tek istekte okur (60 sn cache). */
async function getPublicSiteConfig(): Promise<{
  gaMeasurementId: string
  theme: ThemeSettings
}> {
  try {
    const res = await fetch(`${SERVER_API_URL}/store/settings`, {
      headers: PUBLISHABLE_KEY ? { 'x-publishable-api-key': PUBLISHABLE_KEY } : {},
      // Kisa cache: build-time'da yakalanan bos deger hizla tazelenir,
      // admin panel degisikligi ~1 dk icinde yayina girer.
      next: { revalidate: 60 },
    })
    if (!res.ok) return { gaMeasurementId: '', theme: DEFAULT_THEME }
    const data = await res.json()
    return {
      gaMeasurementId: String(data?.analytics?.google_measurement_id || '').trim(),
      theme: normalizeTheme(data?.theme),
    }
  } catch {
    return { gaMeasurementId: '', theme: DEFAULT_THEME }
  }
}

/** Aktif dili cerezden, yoksa tarayici dilinden cozer. */
async function resolveRequestLocale(): Promise<Locale> {
  const cookieStore = await cookies()
  const cookieLocale = cookieStore.get(LOCALE_COOKIE)?.value
  if (cookieLocale) return resolveLocale(cookieLocale)
  const headerStore = await headers()
  return matchAcceptLanguage(headerStore.get('accept-language'))
}

// Next layout'ta tanimli disa aktarim listesi disina cikmamak icin const kalir
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'

/**
 * Istek yapilan sayfanin yolu; middleware `x-pathname` istek basligi ile tasir
 * (headers() yolu vermez). Sorgu dizisi eklenmez: filtre/siralama parametreleri
 * ayni sayfanin kopyasi. Sayfalama yapan sayfalar kendi canonical'ini verir.
 * Yol yoksa null doner ki yanlis bir ana sayfa canonical'i yazilmasin.
 */
async function resolveRequestPathname(): Promise<string | null> {
  const pathname = (await headers()).get('x-pathname')
  if (!pathname || !pathname.startsWith('/') || pathname.startsWith('//')) return null
  return pathname
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await resolveRequestLocale()
  const title = translate(locale, 'meta.title')
  const description = translate(locale, 'meta.description')

  const pathname = await resolveRequestPathname()
  const pageUrl =
    pathname && pathname !== '/' ? `${SITE_URL.replace(/\/+$/, '')}${pathname}` : SITE_URL

  return {
    // Alt sayfalarda sadece kendi basligini verir; %s yerine genisletilir
    title: {
      default: title,
      template: '%s | HUPIPLAY',
    },
    description,
    metadataBase: new URL(SITE_URL),
    // Canonical ve og:url istek yapilan sayfadir. Sabit "/" verilirse alternates
    // tanimlamayan her alt sayfaya ana sayfa olarak miras kalir ve arama
    // motorlari o sayfalari ana sayfanin kopyasi sayar.
    alternates: pathname ? { canonical: pageUrl } : undefined,
    openGraph: {
      title,
      description,
      type: 'website',
      locale: INTL_LOCALE[locale].replace('-', '_'),
      siteName: 'HUPIPLAY',
      ...(pathname ? { url: pageUrl } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
    other: {
      'content-language': locale,
    },
  }
}

/** Site geneli yapisal veri: Organization + WebSite (arama eylemi ile) */
function SiteJsonLd() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: 'HUPIPLAY',
        url: SITE_URL,
        description: 'Digital game key marketplace with instant delivery',
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: SITE_URL,
        name: 'HUPIPLAY',
        publisher: { '@id': `${SITE_URL}/#organization` },
        potentialAction: {
          '@type': 'SearchAction',
          target: `${SITE_URL}/search?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  }
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  )
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await resolveRequestLocale()
  const dir = localeDir(locale)
  const cookieStore = await cookies()
  const rawUserMode = cookieStore.get(THEME_MODE_COOKIE)?.value
  const userModeOverride: ResolvedThemeMode | null =
    rawUserMode === 'light' || rawUserMode === 'dark' ? rawUserMode : null
  const { gaMeasurementId, theme } = await getPublicSiteConfig()
  const effectiveInitial = resolveEffectiveTheme(theme, false, userModeOverride)
  const themeStyle = themeToCssVars(theme, false, userModeOverride) as React.CSSProperties

  // Otomatik modda (ve kullanici manuel secim yapmadiysa) ilk boyamadan once sistem temasini algila
  const autoThemeBootScript =
    theme.mode === 'auto' && !userModeOverride
      ? `(function(){try{var s=null;try{s=localStorage.getItem('${THEME_MODE_COOKIE}')}catch(e){}var l=s==='light'?true:s==='dark'?false:(window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches);var r=document.documentElement;var darkVars=${JSON.stringify(
          themeToCssVars(theme, false)
        )};var lightVars=${JSON.stringify(
          themeToCssVars(theme, true)
        )};var vars=l?lightVars:darkVars;r.setAttribute('data-theme-mode',l?'light':'dark');for(var k in vars){r.style.setProperty(k,vars[k]);}}catch(e){}})();`
      : null

  return (
    <html
      lang={locale}
      dir={dir}
      data-theme-mode={effectiveInitial.resolvedMode}
      style={themeStyle}
      className="scroll-smooth"
      suppressHydrationWarning
    >
      {autoThemeBootScript ? (
        <head>
          <script dangerouslySetInnerHTML={{ __html: autoThemeBootScript }} />
        </head>
      ) : null}
      <body className={`${inter.className} antialiased`}>
        <Providers initialLocale={locale} initialTheme={theme} initialUserMode={userModeOverride}>
          <SiteChrome>{children}</SiteChrome>
        </Providers>
        <SiteJsonLd />
        <GoogleAnalytics measurementId={gaMeasurementId} />
      </body>
    </html>
  )
}
