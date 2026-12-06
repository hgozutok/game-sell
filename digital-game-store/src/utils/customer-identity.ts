/**
 * Müşteri ↔ auth kimliği eşleşmesi için sorgular.
 *
 * Müşteri listesi sorguları harfe duyarlıdır (`Info@x.uk` ile `info@x.uk`
 * farklı satırlardır) ve kimlik bağlantısı `provider_identity` +
 * `auth_identity.app_metadata.customer_id` üzerinde tutulur. Kimliğe
 * e-postayla ulaşmak yerine bu bağlantı kullanılır; aksi halde e-postası
 * harf varyantı olan yinelenen bir hesap, başka bir hesabın kimliğine takılır.
 */
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

function pgConnection(scope: any): any {
  return scope.resolve(ContainerRegistrationKeys.PG_CONNECTION) as any
}

export interface EmailPassIdentity {
  /** Sağlayıcıdaki e-posta anahtarı (entity_id) — olduğu gibi, harf çevrimsiz */
  entityId: string
  authIdentityId: string
  /** Bu kimliğin bağlı olduğu müşteri; bağlanmamışsa null */
  linkedCustomerId: string | null
}

/** E-postası büyük/küçük harf farkıyla aynı olan hesap sahibi müşteri. */
export async function findAccountByEmailCaseInsensitive(
  scope: any,
  email: string
): Promise<{ id: string; email: string } | null> {
  const normalized = String(email || "").trim().toLowerCase()
  if (!normalized) return null

  const row = await pgConnection(scope)("customer")
    .whereNull("deleted_at")
    .where("has_account", true)
    .whereRaw("lower(email) = ?", [normalized])
    .first("id", "email")
  return row || null
}

/** Müşteriye bağlı emailpass kimliği (varsa). */
export async function findLinkedEmailPassIdentity(
  scope: any,
  customerId: string
): Promise<EmailPassIdentity | null> {
  const row = await pgConnection(scope)("provider_identity as pi")
    .join("auth_identity as ai", "ai.id", "pi.auth_identity_id")
    .where("pi.provider", "emailpass")
    .whereRaw("ai.app_metadata->>'customer_id' = ?", [customerId])
    .whereNull("ai.deleted_at")
    .whereNull("pi.deleted_at")
    .first("pi.entity_id", "pi.auth_identity_id")
  if (!row) return null
  return {
    entityId: row.entity_id,
    authIdentityId: row.auth_identity_id,
    linkedCustomerId: customerId,
  }
}

/**
 * E-postası birebir aynı (küçük harfle) emailpass kimliği — bağlı olduğu
 * müşteriyle birlikte. Harf varyantı (Info@…) bilerek aranmaz.
 */
export async function findEmailPassIdentityByEmail(
  scope: any,
  email: string
): Promise<EmailPassIdentity | null> {
  const normalized = String(email || "").trim().toLowerCase()
  if (!normalized) return null

  const row = await pgConnection(scope)("provider_identity as pi")
    .leftJoin("auth_identity as ai", "ai.id", "pi.auth_identity_id")
    .where("pi.provider", "emailpass")
    .where("pi.entity_id", normalized)
    .whereNull("pi.deleted_at")
    .first("pi.entity_id", "pi.auth_identity_id", "ai.app_metadata", "ai.deleted_at")
  if (!row) return null

  let linkedCustomerId: string | null = null
  try {
    const metadata = typeof row.app_metadata === "string" ? JSON.parse(row.app_metadata) : row.app_metadata
    if (metadata && typeof metadata.customer_id === "string") {
      linkedCustomerId = metadata.customer_id
    }
  } catch {
    linkedCustomerId = null
  }
  // Kimlik satırı silinmişse bağlı sayılmaz.
  if (row.deleted_at) linkedCustomerId = null
  return {
    entityId: row.entity_id,
    authIdentityId: row.auth_identity_id,
    linkedCustomerId,
  }
}
