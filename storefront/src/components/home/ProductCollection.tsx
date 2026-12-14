"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Swiper, SwiperSlide } from "swiper/react"
import { Navigation } from "swiper/modules"
import ProductCard from "@/components/products/ProductCard"
import { api } from "@/lib/api"
import "swiper/css"
import "swiper/css/navigation"
import { useT } from "@/components/useT"

interface Product {
  id: string
  title: string
  handle?: string
  thumbnail: string
  variants: Array<{
    id: string
    prices: Array<{
      amount: number
      currency_code: string
    }>
  }>
  metadata?: {
    platform?: string
    region?: string
    featured?: boolean
    bestseller?: boolean
  }
  created_at?: string
}

// Backend istegi bu kadar surede bitmezse kesilir.
const REQUEST_TIMEOUT_MS = 10000
// Backend'in gecici hatalarinda (eszamanli sorgu cakismasi) bir kez yeniden dener.
const RETRY_DELAY_MS = 1500

interface ProductCollectionProps {
  title: string
  filter: "featured" | "discounted" | "bestsellers" | "new"
  viewAllLink?: string
}

export default function ProductCollection({ title, filter, viewAllLink }: ProductCollectionProps) {
  const t = useT()
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  // Bolum eskiden hata/0 urun durumunda tamamen kayboluyordu; hata artik gorunur.
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false

    const fetchProducts = async () => {
      const params: any = { limit: 12 }

      // Koleksiyon türüne göre sıralama / filtreleme
      switch (filter) {
        case "featured":
          params.sort_by = "popular"
          break
        case "discounted":
          params.sort_by = "popular"
          break
        case "bestsellers":
          params.sort_by = "popular"
          break
        case "new":
          params.sort_by = "newest"
          break
      }

      for (let retry = 0; retry <= 1; retry++) {
        try {
          // Medusa 2 çekirdek /store/products yerine yüksek performanslı /store/products/search kullanılır
          const response = await api.get("/store/products/search", { params, timeout: REQUEST_TIMEOUT_MS })

          if (!cancelled) setProducts(response.data?.products || [])
          return
        } catch (error) {
          console.error(`Failed to fetch ${filter} products (attempt ${retry + 1}):`, error)
          if (retry === 0) await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
        }
      }

      if (!cancelled) setFailed(true)
    }

    fetchProducts().finally(() => {
      if (!cancelled) setLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [filter, attempt])

  // Yeniden dene: durum burada sifirlanir, attempt degisince istek yeniden atilir
  const retry = () => {
    setLoading(true)
    setFailed(false)
    setAttempt((value) => value + 1)
  }

  if (loading) {
    return (
      <div className="py-8">
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#ff6b35]"></div>
        </div>
      </div>
    )
  }

  if (failed) {
    return (
      <section className="py-8">
        <h2 className="text-4xl font-bold text-white mb-2">{title}</h2>
        <div className="h-1 w-20 bg-gradient-to-r from-[#ff6b35] to-[#f7931e] rounded-full mb-8"></div>
        <div className="gaming-card p-8 flex flex-col items-center text-center gap-4">
          <p className="text-gray-400">{t("home.loadError")}</p>
          <button type="button" onClick={retry} className="btn-primary px-6 py-3">
            {t("error.retry")}
          </button>
        </div>
      </section>
    )
  }

  if (products.length === 0) {
    return null
  }

  const sectionId = `collection-${filter}`

  return (
    <section className="py-8">
      {/* Section Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-4xl font-bold text-white mb-2">{title}</h2>
          <div className="h-1 w-20 bg-gradient-to-r from-[#ff6b35] to-[#f7931e] rounded-full"></div>
        </div>
        {viewAllLink && (
          <Link
            href={viewAllLink}
            className="text-[#ff6b35] hover:text-[#ff7b45] font-semibold flex items-center space-x-2 group"
          >
            <span>{t("home.viewAll")}</span>
            <svg
              className="w-5 h-5 group-hover:translate-x-1 transition-transform rtl:-scale-x-100"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M17 8l4 4m0 0l-4 4m4-4H3"
              />
            </svg>
          </Link>
        )}
      </div>

      {/* Products Carousel */}
      <div className="relative">
        <Swiper
          modules={[Navigation]}
          spaceBetween={24}
          slidesPerView={1}
          navigation={{
            nextEl: `#${sectionId}-next`,
            prevEl: `#${sectionId}-prev`,
          }}
          breakpoints={{
            640: {
              slidesPerView: 2,
            },
            1024: {
              slidesPerView: 3,
            },
            1280: {
              slidesPerView: 4,
            },
          }}
        >
          {products.map((product) => (
            <SwiperSlide key={product.id}>
              <ProductCard product={product} />
            </SwiperSlide>
          ))}
        </Swiper>

        {/* Custom Navigation Buttons */}
        <button
          id={`${sectionId}-prev`}
          className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/2 z-10 w-12 h-12 bg-[#15171c] border-2 border-[#ff6b35] rounded-full flex items-center justify-center hover:bg-[#ff6b35] transition-all shadow-xl disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <button
          id={`${sectionId}-next`}
          className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 z-10 w-12 h-12 bg-[#15171c] border-2 border-[#ff6b35] rounded-full flex items-center justify-center hover:bg-[#ff6b35] transition-all shadow-xl disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>
    </section>
  )
}

