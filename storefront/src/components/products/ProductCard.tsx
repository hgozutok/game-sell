'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useCurrencyStore } from '@/store/currencyStore'
import { useCartStore } from '@/store/cartStore'
import { useWishlistStore } from '@/store/wishlistStore'
import { getCurrencySymbol, convertAmount } from '@/utils/currency'
import { useT } from '@/components/useT'
import { stripHtmlToText } from '@/utils/description'

interface ProductCardProps {
  product: {
    id: string
    title: string
    handle?: string
    description?: string
    thumbnail?: string
    variants?: Array<{
      id?: string
      calculated_price?: {
        calculated_amount?: number
        currency_code?: string
      }
      prices?: Array<{
        amount: number
        currency_code: string
      }>
    }>
    metadata?: {
      platform?: string
      region?: string
      provider?: string
      provider_image?: string
    }
    display_price?: {
      amount: number
      amount_with_tax?: number
      currency_code: string
      tax_rate?: number
    }
  }
}

export default function ProductCard({ product }: ProductCardProps) {
  const t = useT()
  const selectedCurrency = useCurrencyStore((state) => state.selectedCurrency)
  const currencies = useCurrencyStore((state) => state.currencies)
  const addItem = useCartStore((state) => state.addItem)
  const wishlistToggle = useWishlistStore((state) => state.toggle)
  const isWishlisted = useWishlistStore((state) => state.productIds.includes(product.id))
  const [amount, setAmount] = useState(0)
  const [currencyCode, setCurrencyCode] = useState(selectedCurrency.code)
  const [addingToCart, setAddingToCart] = useState(false)
  const providerImage = product.metadata?.provider === 'kinguin' ? product.metadata?.provider_image : undefined

  // Use handle/slug for SEO-friendly URLs, fallback to ID
  const productUrl = product.handle || product.id

  // Get first variant ID
  const firstVariant = product.variants?.[0]
  const variantId = firstVariant?.id || product.id

  // Update price when currency changes
  useEffect(() => {
    const rates = currencies || []

    if (product.display_price?.amount) {
      const baseCode = product.display_price.currency_code || selectedCurrency.code
      const convertedAmount = convertAmount(
        product.display_price.amount,
        baseCode,
        selectedCurrency.code,
        rates
      )
      setAmount(convertedAmount)
      setCurrencyCode(selectedCurrency.code)
      return
    }

    const variantPrices = product.variants?.[0]?.prices || []
    const currencyPrice = variantPrices.find(
      (p: any) => p.currency_code === selectedCurrency.code.toLowerCase()
    )
    const defaultPrice = variantPrices.find((p: any) => p.currency_code === 'usd')

    if (currencyPrice) {
      setAmount(currencyPrice.amount)
      setCurrencyCode(currencyPrice.currency_code || selectedCurrency.code)
      return
    }

    if (defaultPrice) {
      const converted = convertAmount(
        defaultPrice.amount,
        defaultPrice.currency_code || 'usd',
        selectedCurrency.code,
        rates
      )
      setAmount(converted)
      setCurrencyCode(selectedCurrency.code)
      return
    }

    setAmount(0)
    setCurrencyCode(selectedCurrency.code)
  }, [selectedCurrency.code, product.variants, product.display_price, currencies])

  // Gercek indirim verisi: compare_at / original_amount / metadata.compare_at_price.
  // Hicbiri yoksa compareAtAmount 0 kalir ve eski fiyat hic gosterilmez.
  const compareAtRaw = (() => {
    const fromDisplay = Number((product.display_price as any)?.compare_at_price || 0)
    if (fromDisplay > 0) return fromDisplay
    const calc: any = product.variants?.[0]?.calculated_price
    const original = Number(calc?.original_amount || 0)
    if (original > 0) return original
    const meta = Number((product.metadata as any)?.compare_at_price || 0)
    return meta > 0 ? meta : 0
  })()

  const compareAtAmount =
    compareAtRaw > 0 && amount > 0
      ? convertAmount(
          compareAtRaw,
          product.display_price?.currency_code || 'usd',
          currencyCode,
          currencies || []
        )
      : 0

  const handleAddToCart = (e: React.MouseEvent) => {    e.preventDefault()
    e.stopPropagation()
    
    if (!variantId) {
      alert(t('productCard.cannotAdd'))
      return
    }

    setAddingToCart(true)
    
    addItem({
      id: product.id,
      variantId,
      productId: product.id,
      title: product.title,
      handle: product.handle || product.id,
      thumbnail: product.thumbnail || '',
      price: amount,
      currency: currencyCode,
      metadata: product.metadata,
    })
    
    setTimeout(() => {
      setAddingToCart(false)
    }, 300)
  }

  return (
    <Link href={`/products/${productUrl}`} prefetch={false} className="group block h-full">
      <div className="gaming-card h-full flex flex-col">
        {/* Image Container */}
        <div className="relative h-64 bg-gradient-to-br from-gray-800 to-gray-900 overflow-hidden flex-shrink-0">
          {providerImage || product.thumbnail ? (
            <Image
              src={providerImage || product.thumbnail || ''}
              alt={product.title || 'Product thumbnail'}
              fill
              className="object-cover group-hover:scale-110 transition-transform duration-500"
              unoptimized
            />
          ) : (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <div className="text-7xl mb-2 opacity-50">🎮</div>
                <p className="text-gray-600 text-sm">{t('productCard.noImage')}</p>
              </div>
            </div>
          )}
          
          {/* Gradient Overlay */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#15171c] via-transparent to-transparent opacity-60"></div>
          
          {/* Badges */}
          <div className="absolute top-3 start-3 flex flex-col gap-2">
            <span className="bg-gradient-to-r from-[#ff6b35] to-[#f7931e] text-white text-xs font-bold px-3 py-1 rounded-full shadow-lg">
              {t('productCard.instantDelivery')}
            </span>
          </div>

          {/* Wishlist kalbi */}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              wishlistToggle(product.id)
            }}
            title={isWishlisted ? 'Favorilerden çıkar' : 'Favorilere ekle'}
            className="absolute top-3 end-3 z-10 w-9 h-9 flex items-center justify-center rounded-full bg-black/50 backdrop-blur-sm border border-white/20 hover:border-[#ff6b35] transition"
          >
            <span className={isWishlisted ? 'text-[#ff6b35] text-lg' : 'text-white text-lg'}>
              {isWishlisted ? '❤️' : '🤍'}
            </span>
          </button>
          
          {/* Platform Badge */}
          {product.metadata?.platform && (
            <div className="absolute bottom-3 start-3 z-10">
              <span className="inline-flex items-center px-3 py-1 rounded-md text-xs font-bold bg-black/80 backdrop-blur-sm text-white border border-white/20 shadow-lg">
                {product.metadata.platform}
              </span>
            </div>
          )}

        </div>

        {/* Content */}
        <div className="p-5 flex flex-col flex-grow">
          <h3 className="font-black text-white text-lg leading-snug mb-3 line-clamp-2 group-hover:text-[#ff6b35] transition-colors">
            {product.title }
          </h3>
          
          <p className="text-sm text-gray-400 mb-4 line-clamp-2 min-h-[40px] leading-relaxed">
            {stripHtmlToText(product.description) || t('productCard.defaultDescription')}
          </p>

          {/* Price and Action */}
          <div className="flex items-center justify-between pt-4 border-t border-gray-800 mt-auto">
            <div className="flex flex-col">
              {amount ? (
                <>
                  <div className="text-2xl font-black text-white leading-none">
                    {getCurrencySymbol(currencyCode)}
                    {(amount / 100).toFixed(2)}
                  </div>
                  {/* Eski fiyat SADECE gercek bir indirim verisi varsa gosterilir.
                      (compare_at / original_amount / metadata.compare_at_price)
                      Veri yoksa uydurma fiyat basilmiyor. */}
                  {compareAtAmount > amount && (
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs text-gray-500 line-through">
                        {getCurrencySymbol(currencyCode)}
                        {(compareAtAmount / 100).toFixed(2)}
                      </span>
                      <span className="text-[10px] font-bold text-green-400">
                        %{Math.round((1 - amount / compareAtAmount) * 100)}
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <span className="text-gray-500 text-sm">{t('productCard.priceUnavailable')}</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {/* Add to Cart Icon */}
              <button
                onClick={handleAddToCart}
                disabled={addingToCart || !variantId}
                className={`w-10 h-10 rounded-full flex items-center justify-center text-white shadow-lg transition-all duration-200 ${
                  addingToCart
                    ? 'bg-green-500 scale-95 cursor-wait'
                    : 'bg-gradient-to-r from-[#ff6b35] to-[#f7931e] hover:scale-110'
                }`}
                title={addingToCart ? t('productCard.adding') : t('productCard.addToCart')}
              >
                {addingToCart ? (
                  <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 00-16.536-1.84M7.5 14.25L5.106 5.272M6 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm12.75 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z" />
                  </svg>
                )}
              </button>
              <button className="bg-gradient-to-r from-[#ff6b35] to-[#f7931e] text-white px-5 py-2 rounded-md text-sm font-bold hover:shadow-lg hover:shadow-[#ff6b35]/50 transition-all uppercase group-hover:scale-105">
                {t('productCard.buyNow')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Link>
  )
}
