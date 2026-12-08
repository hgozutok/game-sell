'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useCartStore } from '@/store/cartStore'
import { useCurrencyStore } from '@/store/currencyStore'
import { convertAmount, getCurrencySymbol } from '@/utils/currency'
import toast from 'react-hot-toast'
import { useT } from '@/components/useT'
import { useLocale } from '@/i18n/LocaleProvider'
import { usePriceCap } from '@/hooks/usePriceCap'
import {
  formatProductDescriptionHtml,
  resolveLocalizedDescription,
  stripHtmlToText,
} from '@/utils/description'

interface Product {
  id: string
  title: string
  handle: string
  description: string
  thumbnail?: string
  images?: Array<{ url: string; id: string }>
  variants: Array<{
    id: string
    title?: string
    calculated_price?: {
      calculated_amount: number
      currency_code: string
    }
    prices?: Array<{
      amount: number
      currency_code: string
    }>
  }>
  metadata?: {
    platform?: string
    region?: string
    genre?: string
    release_date?: string
    developer?: string
    publisher?: string
    languages?: string[]
    badges?: string[]
    tags?: string[]
    provider?: string
    provider_image?: string
    provider_region_code?: string
    activation_details?: string
    translations?: Record<string, { description?: string }>
  }
  display_price?: {
    amount: number
    amount_with_tax?: number
    currency_code: string
    tax_rate?: number
  }
  collection?: {
    title: string
    handle: string
  }
}

export default function ProductDetailClient({
  initialProduct = null,
}: {
  initialProduct?: Product | null
}) {
  const t = useT()
  const locale = useLocale()
  const { isOverCap } = usePriceCap()
  const params = useParams()
  const slug = (params?.slug as string) || ''
  const [product, setProduct] = useState<Product | null>(initialProduct)
  const [loading, setLoading] = useState(!initialProduct)
  const [selectedVariant, setSelectedVariant] = useState(0)
  const [selectedImage, setSelectedImage] = useState(0)
  const [activeInfoTab, setActiveInfoTab] = useState<'description' | 'activation' | 'languages'>('description')
  const [amount, setAmount] = useState(0)
  const currencies = useCurrencyStore((state) => state.currencies)
  const addItem = useCartStore((state) => state.addItem)
  const selectedCurrency = useCurrencyStore((state) => state.selectedCurrency)

  useEffect(() => {
    if (initialProduct && (initialProduct.handle === slug || initialProduct.id === slug)) {
      setProduct(initialProduct)
      setLoading(false)
      return
    }

    const fetchProduct = async () => {
      setLoading(true)
      try {
        if (slug.startsWith('prod_')) {
          try {
            const idRes = await api.get('/store/products/search', { params: { id: slug, limit: 1 } })
            if (idRes.data?.products?.[0]) {
              setProduct(idRes.data.products[0])
              return
            }
          } catch {
            // fallback
          }
        }

        // Try to fetch by handle first
        const handleRes = await api.get('/store/products/search', {
          params: { handle: slug, limit: 1 },
        })

        if (handleRes.data?.products?.[0]) {
          setProduct(handleRes.data.products[0])
          return
        }

        // Fallback to fetch by ID
        const idRes = await api.get('/store/products/search', {
          params: { id: slug, limit: 1 },
        })
        if (idRes.data?.products?.[0]) {
          setProduct(idRes.data.products[0])
          return
        }

        setProduct(null)
      } catch (error) {
        console.error('Failed to fetch product:', error)
        toast.error(t('product.loadFailed'))
        setProduct(null)
      } finally {
        setLoading(false)
      }
    }

    if (slug) {
      fetchProduct()
    }
  }, [slug, initialProduct])

  // SEO: dinamik title, meta description ve JSON-LD (client-side)
  useEffect(() => {
    if (!product) return
    const title = product.title || product.handle
    const plainDesc = stripHtmlToText(resolveLocalizedDescription(product, locale))
    document.title = `${title} | GameStore`
    const metaDesc = document.querySelector('meta[name="description"]')
    if (metaDesc) {
      metaDesc.setAttribute('content', (plainDesc || title).slice(0, 160))
    }

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: title,
      description: plainDesc.slice(0, 5000) || undefined,
      image: images.map((img) => img.url).filter(Boolean),
      sku: product.variants?.[0]?.id,
      brand: product.metadata?.publisher ? { '@type': 'Brand', name: product.metadata.publisher } : undefined,
      offers: {
        '@type': 'Offer',
        url: `${window.location.origin}/products/${product.handle}`,
        priceCurrency: selectedCurrency.code,
        price: (amount / 100).toFixed(2),
        availability: 'https://schema.org/InStock',
        itemCondition: 'https://schema.org/NewCondition',
      },
    }

    const id = 'product-jsonld'
    let script = document.getElementById(id) as HTMLScriptElement | null
    if (!script) {
      script = document.createElement('script')
      script.id = id
      script.type = 'application/ld+json'
      document.head.appendChild(script)
    }
    script.textContent = JSON.stringify(jsonLd)

    return () => {
      document.getElementById(id)?.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, amount, selectedCurrency.code, locale])

  // Update price when currency or variant changes
  useEffect(() => {
    if (!product) return
    
    const currentVariant = product.variants?.[selectedVariant]
    if (!currentVariant) return
    
    const variantPrices = currentVariant.prices || []
    const currencyPrice = variantPrices.find((p: any) => p.currency_code === selectedCurrency.code.toLowerCase())
    const defaultPrice = variantPrices.find((p: any) => p.currency_code === 'usd')

    if (product.display_price?.amount) {
      const converted = convertAmount(
        product.display_price.amount,
        product.display_price.currency_code || selectedCurrency.code,
        selectedCurrency.code,
        currencies
      )
      setAmount(converted)
      return
    }

    if (currencyPrice) {
      setAmount(currencyPrice.amount)
      return
    }

    if (defaultPrice) {
      const converted = convertAmount(
        defaultPrice.amount,
        defaultPrice.currency_code || 'usd',
        selectedCurrency.code,
        currencies
      )
      setAmount(converted)
      return
    }
    
    setAmount(0)
  }, [selectedCurrency.code, product, selectedVariant, currencies])

  // Gercek indirim verisi (compare_at / original_amount / metadata.compare_at_price).
  // Yoksa indirim blogu hic gosterilmez.
  const detailCompareAtRaw = (() => {
    const fromDisplay = Number((product?.display_price as any)?.compare_at_price || 0)
    if (fromDisplay > 0) return fromDisplay
    const calc: any = (product?.variants?.[selectedVariant] as any)?.calculated_price
    const original = Number(calc?.original_amount || 0)
    if (original > 0) return original
    const meta = Number((product?.metadata as any)?.compare_at_price || 0)
    return meta > 0 ? meta : 0
  })()

  const detailCompareAt =
    detailCompareAtRaw > 0 && amount > 0
      ? convertAmount(
          detailCompareAtRaw,
          product?.display_price?.currency_code || 'usd',
          selectedCurrency.code,
          currencies
        )
      : 0

  const handleAddToCart = () => {
    if (!product) return
    if (isOverCap(product)) return

    const currentVariant = product.variants?.[selectedVariant] || product.variants?.[0] || { id: product.id }

    addItem({
      id: `${product.id}-${currentVariant.id}`,
      variantId: currentVariant.id,
      productId: product.id,
      title: product.title,
      handle: product.handle,
      thumbnail: product.thumbnail || '',
      price: amount, // Use the amount from state
      currency: selectedCurrency.code,
      metadata: product.metadata,
    })

    toast.success(t('product.addedToCart'), {
      icon: '🎮',
      style: {
        background: '#15171c',
        color: '#fff',
        border: '1px solid #ff6b35',
      },
    })
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0b0d] flex items-center justify-center">
        <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-[#ff6b35]"></div>
      </div>
    )
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-[#0a0b0d] flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-4xl font-black text-white mb-4">{t('product.notFound')}</h1>
          <Link href="/products" className="btn-primary">
            {t('product.browse')}
          </Link>
        </div>
      </div>
    )
  }

  const variant = product.variants?.[selectedVariant] || product.variants?.[0] || { id: product.id, title: product.title }
  const productTitle = product.title || product.handle || 'Game'
  const metadataImage =
    product.metadata?.provider === 'kinguin'
      ? product.metadata?.provider_image
      : undefined
  const baseImages =
    product.images && product.images.length > 0
      ? product.images
      : [{ url: product.thumbnail || '', id: '0' }]
  const images =
    metadataImage && product.metadata?.provider === 'kinguin'
      ? [{ url: metadataImage, id: 'provider-image' }, ...baseImages.filter((img) => img.url !== metadataImage)]
      : baseImages
  const regionKeyMap: Record<string, string> = {
    'global': 'product.region.global',
    'region free': 'product.region.global',
    'region-free': 'product.region.global',
    'worldwide': 'product.region.worldwide',
    '1': 'product.region.1',
    'region 1': 'product.region.1',
    '2': 'product.region.2',
    'region 2': 'product.region.2',
    '3': 'product.region.3',
    'region 3': 'product.region.3',
    '4': 'product.region.4',
    'region 4': 'product.region.4',
    '5': 'product.region.5',
    'region 5': 'product.region.5',
  }

  const getReadableRegion = (region?: string) => {
    if (!region || typeof region !== 'string') {
      return region
    }
    const key = regionKeyMap[region.toLowerCase()]
    return key ? t(key) : region
  }

  return (
    <div className="min-h-screen bg-[#0a0b0d]">

      {/* Breadcrumb */}
      <div className="bg-[#15171c] border-b border-gray-800">
        <div className="container mx-auto px-4 py-6">
          <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2 text-sm text-gray-400">
              <Link href="/" className="hover:text-[#ff6b35] transition">
                {t('common.home')}
              </Link>
              <span className="text-gray-600">/</span>
              <Link href="/products" className="hover:text-[#ff6b35] transition">
                {t('product.breadcrumbProducts')}
              </Link>
              {product.collection && (
                <>
                  <span className="text-gray-600">/</span>
                  <Link
                    href={`/categories/${product.collection.handle}`}
                    className="hover:text-[#ff6b35] transition"
                  >
                    {product.collection.title}
                  </Link>
                </>
              )}
              <span className="text-gray-600">/</span>
              <span className="text-white font-semibold">{productTitle}</span>
            </div>
            <h1 className="text-3xl md:text-4xl font-black text-white">{productTitle}</h1>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-12">
        <div className="grid lg:grid-cols-2 gap-12">
          {/* Image Gallery */}
          <div>
            <div className="gaming-card mb-4 overflow-hidden">
              <div className="relative h-[340px] sm:h-[500px] bg-[#1a1d24]">
                {images[selectedImage]?.url ? (
                  <Image
                    src={images[selectedImage].url}
                    alt={product.title || 'Product image'}
                    fill
                    className="object-cover"
                    priority
                    unoptimized
                    onError={(e) => console.error('Image load error:', images[selectedImage].url)}
                  />
                ) : (
                  <div className="flex items-center justify-center h-full">
                    <div className="text-9xl opacity-30">🎮</div>
                  </div>
                )}
              </div>
            </div>

            {/* Thumbnail Gallery */}
            {images.length > 1 && (
              <div className="grid grid-cols-4 gap-4">
                {images.map((image, index) => (
                  <button
                    key={image.id}
                    onClick={() => setSelectedImage(index)}
                    className={`gaming-card overflow-hidden ${
                      selectedImage === index ? 'ring-2 ring-[#ff6b35]' : ''
                    }`}
                  >
                    <div className="relative h-24">
                      {image.url ? (
                        <Image
                          src={image.url}
                          alt={`${product.title || 'Product image'} ${index + 1}`}
                          fill
                          className="object-cover"
                          unoptimized
                        />
                      ) : (
                        <div className="flex items-center justify-center h-full text-4xl opacity-30">🎮</div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Info */}
          <div>
            <div className="mb-6">
              <h2 className="text-3xl md:text-4xl font-black text-white mb-4">{productTitle}</h2>

              {/* Badges */}
              <div className="flex flex-wrap gap-2 mb-6">
                <span className="bg-gradient-to-r from-[#ff6b35] to-[#f7931e] text-white text-sm font-bold px-4 py-1 rounded-full">
                  {t('product.instantDelivery')}
                </span>
                {product.metadata?.platform && (
                  <span className="bg-[#1a1d24] border border-gray-700 text-white text-sm font-semibold px-4 py-1 rounded-full">
                    {product.metadata.platform}
                  </span>
                )}
                {product.metadata?.region && (
                  <span className="bg-[#1a1d24] border border-gray-700 text-white text-sm font-semibold px-4 py-1 rounded-full">
                    {getReadableRegion(product.metadata.region)}
                  </span>
                )}
                {product.metadata?.genre && (
                  <span className="bg-[#1a1d24] border border-gray-700 text-gray-300 text-sm px-4 py-1 rounded-full">
                    {product.metadata.genre}
                  </span>
                )}
              </div>
            </div>

            {/* Price */}
            <div className="gaming-card p-6 mb-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <div className="text-sm text-gray-500 mb-1">{t('product.price')}</div>
                  <div className="text-4xl font-black text-white">
                    {getCurrencySymbol(selectedCurrency.code)}
                    {(amount / 100).toFixed(2)}
                  </div>
                  {detailCompareAt > amount && (
                    <div className="text-sm text-gray-600 line-through">
                      {getCurrencySymbol(selectedCurrency.code)}
                      {(detailCompareAt / 100).toFixed(2)}
                    </div>
                  )}
                </div>
                {detailCompareAt > amount && (
                  <div className="text-right">
                    <div className="text-green-500 font-bold text-xl mb-1">
                      -%{Math.round((1 - amount / detailCompareAt) * 100)}
                    </div>
                    <div className="text-xs text-gray-500">
                      {t('product.youSave')} {getCurrencySymbol(selectedCurrency.code)}
                      {((detailCompareAt - amount) / 100).toFixed(2)}
                    </div>
                  </div>
                )}
              </div>

              {/* Variant Selection */}
              {(product.variants?.length || 0) > 1 && (
                <div className="mb-4">
                  <div className="text-sm text-gray-400 mb-2">{t('product.selectEdition')}</div>
                  <div className="flex flex-wrap gap-2">
                    {product.variants.map((variant, index) => (
                      <button
                        key={variant.id}
                        onClick={() => setSelectedVariant(index)}
                        className={`px-4 py-2 rounded-lg font-semibold text-sm transition ${
                          selectedVariant === index
                            ? 'bg-[#ff6b35] text-white'
                            : 'bg-[#1a1d24] text-gray-300 hover:bg-[#ff6b35]/20'
                        }`}
                      >
                        {variant.title || t('product.option', { n: index + 1 })}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Add to Cart Button */}
              {isOverCap(product) ? (
                <div className="rounded-lg border border-yellow-500/40 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-300">
                  {t('product.priceCapNotice')}
                </div>
              ) : (
                <button onClick={handleAddToCart} className="w-full btn-primary text-lg py-4">
                  {t('product.addToCart')}
                </button>
              )}
            </div>

            {/* Provider Metadata */}
            {(product.metadata?.platform ||
              product.metadata?.region ||
              (product.metadata?.languages && product.metadata.languages.length > 0) ||
              (product.metadata?.badges && product.metadata.badges.length > 0) ||
              (product.metadata?.tags && product.metadata.tags.length > 0)) && (
              <div className="gaming-card p-6 mb-6">
                <h3 className="text-xl font-bold text-white mb-4">{t('product.gameDetails')}</h3>

                <div className="space-y-4 text-sm">
                  {product.metadata?.platform && (
                    <div>
                      <div className="text-gray-500 uppercase tracking-wider text-xs mb-1">{t('product.platform')}</div>
                      <div className="text-white font-semibold">{product.metadata.platform}</div>
                    </div>
                  )}

                  {product.metadata?.region && (
                    <div>
                      <div className="text-gray-500 uppercase tracking-wider text-xs mb-1">{t('product.region')}</div>
                      <div className="text-white font-semibold">{getReadableRegion(product.metadata.region)}</div>
                    </div>
                  )}

                  {product.metadata?.languages && product.metadata.languages.length > 0 && (
                    <div>
                      <div className="text-gray-500 uppercase tracking-wider text-xs mb-1">{t('product.languages')}</div>
                      <div className="flex flex-wrap gap-2">
                        {product.metadata.languages.map((language: string) => (
                          <span key={language} className="px-3 py-1 bg-[#1a1d24] text-gray-200 rounded-full border border-gray-700 text-xs font-semibold">
                            {language}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {product.metadata?.badges && product.metadata.badges.length > 0 && (
                    <div>
                      <div className="text-gray-500 uppercase tracking-wider text-xs mb-1">{t('product.badges')}</div>
                      <div className="flex flex-wrap gap-2">
                        {product.metadata.badges.map((badge: string) => (
                          <span key={badge} className="px-3 py-1 bg-gradient-to-r from-[#ff6b35] to-[#f7931e] text-white rounded-full text-xs font-bold">
                            {badge}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {product.metadata?.tags && product.metadata.tags.length > 0 && (
                    <div>
                      <div className="text-gray-500 uppercase tracking-wider text-xs mb-1">{t('product.tags')}</div>
                      <div className="flex flex-wrap gap-2">
                        {product.metadata.tags.map((tag: string) => (
                          <span key={tag} className="px-3 py-1 bg-[#15171c] border border-gray-700 text-gray-300 rounded-full text-xs font-semibold">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Additional Info */}
            {(product.metadata?.developer || product.metadata?.publisher || product.metadata?.release_date) && (
              <div className="gaming-card p-6">
                <h3 className="text-xl font-bold text-white mb-4">{t('product.details')}</h3>
                <div className="space-y-2 text-sm">
                  {product.metadata?.developer && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">{t('product.developer')}</span>
                      <span className="text-white font-semibold">{product.metadata.developer}</span>
                    </div>
                  )}
                  {product.metadata?.publisher && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">{t('product.publisher')}</span>
                      <span className="text-white font-semibold">{product.metadata.publisher}</span>
                    </div>
                  )}
                  {product.metadata?.release_date && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">{t('product.releaseDate')}</span>
                      <span className="text-white font-semibold">{product.metadata.release_date}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Description / Key Activation / Languages Tabs */}
        {(() => {
          const formattedHtml = formatProductDescriptionHtml(
            resolveLocalizedDescription(product, locale)
          )
          const activationHtml = formatProductDescriptionHtml(
            product.metadata?.activation_details
          )
          const languagesList = product.metadata?.languages || []
          const hasDescription = Boolean(formattedHtml)
          const hasActivation = Boolean(activationHtml)
          const hasLanguages = languagesList.length > 0

          if (!hasDescription && !hasActivation && !hasLanguages) return null

          const currentTab: 'description' | 'activation' | 'languages' =
            activeInfoTab === 'activation' && hasActivation
              ? 'activation'
              : activeInfoTab === 'languages' && hasLanguages
                ? 'languages'
                : hasDescription
                  ? 'description'
                  : hasActivation
                    ? 'activation'
                    : 'languages'

          const proseClasses =
            'text-[var(--theme-text)] leading-relaxed space-y-4 [&_p]:mb-4 [&_p:last-child]:mb-0 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-[var(--theme-text)] [&_h1]:mt-6 [&_h1]:mb-3 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-[var(--theme-text)] [&_h2]:mt-6 [&_h2]:mb-3 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-[var(--theme-text)] [&_h3]:mt-5 [&_h3]:mb-2 [&_h4]:text-base [&_h4]:font-bold [&_h4]:text-[var(--theme-text)] [&_h4]:mt-4 [&_h4]:mb-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1.5 [&_ul]:mb-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:space-y-1.5 [&_ol]:mb-4 [&_li]:text-[var(--theme-text)] [&_strong]:text-[var(--theme-text)] [&_strong]:font-semibold [&_b]:text-[var(--theme-text)] [&_b]:font-semibold [&_a]:text-[var(--theme-primary)] [&_a]:underline hover:[&_a]:text-[var(--theme-secondary)] [&_blockquote]:border-l-4 [&_blockquote]:border-[var(--theme-primary)] [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-[var(--theme-muted)] [&_hr]:border-[var(--theme-border)] [&_hr]:my-6 [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-xl [&_img]:my-4 [&_img]:border [&_img]:border-[var(--theme-border)]'

          return (
            <div className="mt-12">
              <div className="gaming-card p-6 sm:p-8">
                <div className="flex flex-wrap items-center gap-2 border-b border-gray-800 pb-4 mb-6">
                  {hasDescription && (
                    <button
                      type="button"
                      onClick={() => setActiveInfoTab('description')}
                      className={`px-4 py-2 rounded-lg text-sm font-bold transition ${
                        currentTab === 'description'
                          ? 'bg-[#ff6b35] text-white'
                          : 'bg-[#1a1d24] text-gray-300 hover:text-white border border-gray-700'
                      }`}
                    >
                      📖 {t('product.tabDescription')}
                    </button>
                  )}
                  {hasActivation && (
                    <button
                      type="button"
                      onClick={() => setActiveInfoTab('activation')}
                      className={`px-4 py-2 rounded-lg text-sm font-bold transition ${
                        currentTab === 'activation'
                          ? 'bg-[#ff6b35] text-white'
                          : 'bg-[#1a1d24] text-gray-300 hover:text-white border border-gray-700'
                      }`}
                    >
                      🔑 {t('product.tabActivation')}
                    </button>
                  )}
                  {hasLanguages && (
                    <button
                      type="button"
                      onClick={() => setActiveInfoTab('languages')}
                      className={`px-4 py-2 rounded-lg text-sm font-bold transition ${
                        currentTab === 'languages'
                          ? 'bg-[#ff6b35] text-white'
                          : 'bg-[#1a1d24] text-gray-300 hover:text-white border border-gray-700'
                      }`}
                    >
                      🌐 {t('product.tabLanguages')} ({languagesList.length})
                    </button>
                  )}
                </div>

                {currentTab === 'description' && hasDescription && (
                  <div
                    className={proseClasses}
                    dangerouslySetInnerHTML={{ __html: formattedHtml }}
                  />
                )}

                {currentTab === 'activation' && hasActivation && (
                  <div
                    className={proseClasses}
                    dangerouslySetInnerHTML={{ __html: activationHtml }}
                  />
                )}

                {currentTab === 'languages' && hasLanguages && (
                  <div className="flex flex-wrap gap-2.5">
                    {languagesList.map((language: string) => (
                      <span
                        key={language}
                        className="px-4 py-2 bg-[#1a1d24] text-gray-200 rounded-lg border border-gray-700 text-sm font-semibold"
                      >
                        {language}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        })()}
      </div>
    </div>
  )
}
