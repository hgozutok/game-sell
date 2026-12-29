import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import ProductDetailClient from './ProductDetail'
import { stripHtmlToText } from '@/utils/description'
import { productCopy } from '@/lib/product-seo'
import Link from 'next/link'
import { relatedCards } from '@/lib/uk-gifts'

const API_URL =
  process.env.MEDUSA_BACKEND_URL_SERVER || process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || 'http://localhost:9000'
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_PUBLISHABLE_KEY || ''
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://hupiplay.uk'

// 78k urun icin SSG yerine ISR: saatte bir yenilenen sunucu tarafinda render
export const revalidate = 3600

interface ProductMeta {
  display_price?: { amount: number; currency_code: string }
  id: string
  title: string
  handle: string
  description?: string | null
  thumbnail?: string | null
  images?: Array<{ url: string; id?: string }>
  metadata?: {
    platform?: string
    region?: string
    genre?: string
    genres?: string[]
    release_date?: string
    developer?: string
    publisher?: string
    languages?: string[]
    badges?: string[]
    tags?: string[]
    provider?: string
    provider_image?: string
    provider_region_code?: string
  }
  variants?: Array<{
    id: string
    title?: string
    prices?: Array<{ amount: number; currency_code: string }>
  }>
  collection?: {
    id: string
    title: string
    handle?: string
  }
}

/** Sunucu tarafinda urunu handle veya id ile ceker (ISR cache'li). */
async function fetchProduct(slug: string): Promise<ProductMeta | null> {
  const headers = PUBLISHABLE_KEY ? { 'x-publishable-api-key': PUBLISHABLE_KEY } : undefined

  const trySearch = async (param: 'handle' | 'id', val: string) => {
    try {
      const res = await fetch(
        `${API_URL}/store/products/search?${param}=${encodeURIComponent(val)}&limit=1`,
        {
          headers,
          next: { revalidate: 3600, tags: [`product-${val}`] },
        }
      )
      if (!res.ok) return null
      const data = await res.json()
      return data?.products?.[0] || null
    } catch {
      return null
    }
  }

  // 1. Slug 'prod_' ile basliyorsa once id ile dene
  if (slug.startsWith('prod_')) {
    const byId = await trySearch('id', slug)
    if (byId) return byId
  }

  // 2. Handle ile ara
  const byHandle = await trySearch('handle', slug)
  if (byHandle) return byHandle

  // 3. Bulunamazsa id ile dene
  const byIdFallback = await trySearch('id', slug)
  if (byIdFallback) return byIdFallback

  return null
}

/** HTML aciklamasini temizleyip meta description'a uygun hale getirir. */
function toDescription(text: string, max = 160): string {
  return stripHtmlToText(text, max)
}

function initialUsdAmount(product: ProductMeta) {
  const display = product.display_price
  const amount = display?.currency_code === 'usd' && display.amount
    ? display.amount
    : product.variants?.[0]?.prices?.find(p => p.currency_code === 'usd')?.amount
  return amount && Number.isFinite(amount) && amount > 0 ? amount : 0
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  let product = await fetchProduct(slug)
  if (!product && slug.startsWith('kinguin-')) {
    const stripped = slug.replace(/^kinguin-+/, '')
    if (stripped) product = await fetchProduct(stripped)
  }

  if (!product) {
    return {
      title: 'Product not found',
      robots: { index: false, follow: false },
    }
  }

  const { title, description } = productCopy(product.title, toDescription(product.description || ''))
  const amount = initialUsdAmount(product)

  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}/products/${product.handle || product.id}` },
    openGraph: {
      title,
      description,
      type: 'website',
      url: `${SITE_URL}/products/${product.handle || product.id}`,
      images: product.thumbnail ? [{ url: product.thumbnail }] : undefined,
      siteName: 'HUPIPLAY',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: product.thumbnail ? [product.thumbnail] : undefined,
    },
    other: amount ? {
      'product:price:amount': (amount / 100).toFixed(2),
      'product:price:currency': 'USD',
    } : undefined,
  }
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const product = await fetchProduct(slug)

  if (!product) {
    if (slug.startsWith('kinguin-')) {
      const stripped = slug.replace(/^kinguin-+/, '')
      if (stripped) {
        const redirected = await fetchProduct(stripped)
        if (redirected) {
          permanentRedirect(`/products/${redirected.handle || redirected.id}`)
        }
      }
    }
    notFound()
  }

  // JSON-LD: Product schema (Google zengin sonuclar)
  const amount = initialUsdAmount(product)
  const copy = productCopy(product.title, toDescription(product.description || ''))
  const family = relatedCards(product.handle)

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: copy.title,
    description: copy.description,
    image: Array.from(new Set([
      product.metadata?.provider === 'kinguin' ? product.metadata.provider_image : undefined,
      product.thumbnail, ...(product.images || []).map(i => i.url),
    ].filter(Boolean))),
    sku: product.handle && product.handle.length <= 50 ? product.handle : product.id,
    brand: family ? { '@type': 'Brand', name: family.name } : undefined,
    category: product.metadata?.platform || undefined,
    offers: amount ? {
      '@type': 'Offer',
      url: `${SITE_URL}/products/${product.handle || product.id}`,
      priceCurrency: 'USD',
      price: (amount / 100).toFixed(2),
      seller: { '@type': 'Organization', name: 'HUPIPLAY' },
    } : undefined,
  }

  // JSON-LD: BreadcrumbList schema
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: SITE_URL,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Products',
        item: `${SITE_URL}/products`,
      },
      ...(product.metadata?.platform
        ? [
            {
              '@type': 'ListItem',
              position: 3,
              name: product.metadata.platform,
              item: `${SITE_URL}/products?platform=${encodeURIComponent(product.metadata.platform)}`,
            },
            {
              '@type': 'ListItem',
              position: 4,
              name: product.title,
              item: `${SITE_URL}/products/${product.handle || product.id}`,
            },
          ]
        : [
            {
              '@type': 'ListItem',
              position: 3,
              name: product.title,
              item: `${SITE_URL}/products/${product.handle || product.id}`,
            },
          ]),
    ],
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }}
      />
      <ProductDetailClient key={product.id} initialProduct={product as any} initialAmount={amount}
        buyingNote={copy.note} displayTitle={copy.title} />
      {family && <nav lang="en-GB" dir="ltr" aria-label="Other card values" className="container mx-auto px-4 pb-10 text-gray-200">
        <Link className="text-lg font-bold text-orange-400 underline" href={`/uk-gift-cards/${family.slug}`}>Compare {family.name} UK gift cards</Link>
        <ul className="mt-4 flex flex-wrap gap-3">{family.cards.map(card => (
          <li key={card.handle}><Link prefetch={false} className="inline-block rounded-lg border border-gray-700 p-3 hover:border-orange-400" href={`/products/${card.handle}`}>£{card.value} {family.name} Gift Card</Link></li>
        ))}</ul>
      </nav>}
    </>
  )
}
