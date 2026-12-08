/**
 * Mevcut Kinguin urunlerinin Medusa product.description ve metadata alanlarini
 * (activation_details, languages, developer, publisher, release_date)
 * kinguin_product uzerinden gunceller.
 *
 * Calistirma: npx medusa exec ./src/scripts/backfill-kinguin-descriptions.ts
 */
import { Modules } from "@medusajs/framework/utils"
import { cleanKinguinDescription } from "../utils/kinguin-sync"

export default async function ({ container }: any) {
  const kinguin = container.resolve("kinguin")
  const productModule = container.resolve(Modules.PRODUCT)
  const logger = container.resolve("logger")

  const batchSize = 500
  let offset = 0
  let updated = 0
  let skipped = 0
  let failed = 0

  while (true) {
    const rows = await kinguin.listKinguinProducts(
      { store_listed: true },
      { take: batchSize, skip: offset }
    )
    if (!rows?.length) break

    for (const kp of rows) {
      const productId = kp.medusa_product_id
      const raw = (kp.raw_payload || {}) as Record<string, any>
      const rawDesc = kp.description || raw.description
      const formatted = cleanKinguinDescription(rawDesc)
      const activationDetails = cleanKinguinDescription(raw.activationDetails)
      const languages = Array.isArray(raw.languages)
        ? raw.languages.map((l: any) => String(l).trim()).filter(Boolean)
        : []
      const developer =
        Array.isArray(raw.developers) && raw.developers.length
          ? raw.developers.join(", ")
          : undefined
      const publisher =
        Array.isArray(raw.publishers) && raw.publishers.length
          ? raw.publishers.join(", ")
          : undefined
      const releaseDate = kp.release_date
        ? new Date(kp.release_date).toISOString().slice(0, 10)
        : raw.releaseDate || undefined

      if (!productId || (!formatted && !activationDetails && !languages.length)) {
        skipped++
        continue
      }

      try {
        const existing = await productModule.listProducts({ id: productId }, { take: 1 })
        const currentMeta = (existing?.[0]?.metadata || {}) as Record<string, any>
        const nextMeta: Record<string, any> = {
          ...currentMeta,
          ...(languages.length ? { languages } : {}),
          ...(activationDetails ? { activation_details: activationDetails } : {}),
          ...(developer ? { developer } : {}),
          ...(publisher ? { publisher } : {}),
          ...(releaseDate ? { release_date: releaseDate } : {}),
        }

        await productModule.updateProducts(productId, {
          ...(formatted ? { description: formatted } : {}),
          metadata: nextMeta,
        })
        updated++
      } catch (err: any) {
        failed++
        logger.warn(`[backfill-descriptions] ${productId} failed: ${err?.message}`)
      }
    }

    if (rows.length < batchSize) break
    offset += batchSize
  }

  logger.info(
    `[backfill-descriptions] done: updated=${updated}, skipped=${skipped}, failed=${failed}`
  )
}
