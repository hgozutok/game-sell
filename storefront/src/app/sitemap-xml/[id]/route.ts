import { sitemapChunkResponse } from '@/lib/sitemap-server'

/**
 * GET /sitemap-{id}.xml — id 0: statik sayfalar, koleksiyonlar ve blog;
 * id >= 1: urunler (her parca PRODUCT_CHUNK_SIZE urun, bkz. sitemap-server.ts).
 *
 * Parcalar kok dizinde yayimlanir (/sitemap-3.xml): bir klasor altindaki sitemap
 * (/sitemap/3.xml) protokol geregi yalniz o klasorun altindaki URL'leri
 * listeleyebilir ve Google kok dizindeki urun URL'leri icin bu parcalari
 * "Couldn't fetch" diye reddeder.
 *
 * Rota /sitemap-xml/[id] altindadir; /sitemap-{id}.xml adresi next.config.js
 * -> rewrites ile buraya baglanir. Neden dogrudan app/sitemap-[id].xml degil:
 * Next.js uretim derlemesinde rota manifesti yalniz tam segment kaplayan dinamik
 * segmentleri (/sitemap-xml/[id] gibi) dinamik sayar; onek ya da ek tasiyan
 * segment (sitemap-[id].xml, sitemap-[id]) statik rota olarak kaydedilir ve
 * istekler 404 doner. next dev'de calistigi icin fark edilmez.
 *
 * Gecersiz id 404; backend'e ulasilamiyorsa ve onbellekte kopya yoksa 503
 * (arama motoru bos urlset gormez). robots.txt ve /sitemap.xml indeksi
 * /sitemap-{id}.xml adreslerini listeler; eski /sitemap/{id}.xml kalici
 * yonlendirmeye tabi.
 */
export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return sitemapChunkResponse(id)
}
