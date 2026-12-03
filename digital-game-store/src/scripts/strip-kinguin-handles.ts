import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/**
 * Removes the `kinguin-` prefix from existing product handles in PostgreSQL
 * so product URLs and sitemap URLs do not expose the internal provider name.
 *
 * Usage:
 *   npx medusa exec ./src/scripts/strip-kinguin-handles.ts
 */
export default async function ({ container }: any) {
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as any
  const logger = container.resolve("logger")

  const rowsRes = await db.raw(
    `SELECT id, handle
     FROM product
     WHERE deleted_at IS NULL AND handle LIKE 'kinguin-%'
     ORDER BY created_at ASC`
  )
  const rows: Array<{ id: string; handle: string }> = rowsRes.rows || []
  logger.info(`[strip-kinguin-handles] Found ${rows.length} products with 'kinguin-' handle prefix`)

  if (!rows.length) {
    process.exit(0)
  }

  let updated = 0
  let collisions = 0

  for (const row of rows) {
    const stripped = row.handle.replace(/^kinguin-+/, "").replace(/^-+|-+$/g, "")
    const base = stripped || `game-${row.id.replace(/[^a-z0-9]+/gi, "").slice(-8).toLowerCase()}`

    let candidate = base.slice(0, 100).replace(/-+$/g, "")
    let suffix = 2

    while (true) {
      const existing = await db.raw(
        `SELECT id FROM product WHERE handle = ? AND id <> ? AND deleted_at IS NULL LIMIT 1`,
        [candidate, row.id]
      )
      if (!existing.rows?.length) break

      collisions++
      const tag = `-${suffix++}`
      candidate = `${base.slice(0, 100 - tag.length).replace(/-+$/g, "")}${tag}`
    }

    await db.raw(
      `UPDATE product SET handle = ?, updated_at = NOW() WHERE id = ?`,
      [candidate, row.id]
    )
    updated++
  }

  logger.info(
    `[strip-kinguin-handles] Completed: updated=${updated}, collisions_resolved=${collisions}`
  )
  process.exit(0)
}
