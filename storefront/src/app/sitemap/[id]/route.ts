import { SITE_URL, sitemapChildPath } from '@/lib/sitemap-server'

/**
 * Eski adres /sitemap/{id}.xml — parcalar kok dizine tasindi
 * (/sitemap-{id}.xml, bkz. sitemap-server.ts); kalici yonlendirme.
 * Gecersiz id 404 kalir.
 */
export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // Dinamik segment uzantiyi da icerir: /sitemap/3.xml -> id = "3.xml"
  const match = /^(\d{1,6})\.xml$/.exec(id)
  if (!match) {
    return new Response('Not Found', { status: 404 })
  }

  return Response.redirect(`${SITE_URL}${sitemapChildPath(Number(match[1]))}`, 301)
}
