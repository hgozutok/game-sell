/**
 * Mevcut Kinguin urunlerinin Medusa product.description alanlarini
 * kinguin_product.description (ham HTML) uzerinden guvenli formatla gunceller.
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
      const rawDesc = kp.description || kp.raw_payload?.description
      const formatted = cleanKinguinDescription(rawDesc)
      if (!productId || !formatted) {
        skipped++
        continue
      }

      try {
        await productModule.updateProducts(productId, { description: formatted })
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
