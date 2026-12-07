import type { MedusaRequest, MedusaResponse} from '@medusajs/framework/http'
import { cachedJson, sendCachedJson } from '../../../utils/api-response-cache'

// Ayarlar herkese acik ve musteriden bagimsiz oldugundan yanit 60 sn surec
// belleiginde tutulur (bkz. utils/api-response-cache.ts); admin panelinden
// yapilan degisiklik onbellegi aninda bosaltilir.
const CACHE_TTL_MS = 60 * 1000

/**
 * Get public store settings (theme, currencies, etc.)
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  try {
    const result = await cachedJson(`store:settings:${req.originalUrl}`, CACHE_TTL_MS, () =>
      loadSettings(req)
    )
    sendCachedJson(res, result)
  } catch (error: any) {
    console.error('Settings GET error:', error)
    // Return default settings if error
    res.json({
      theme: {
        preset: 'gaming-dark',
        mode: 'dark',
        headerBgColor: '#15171c',
        primaryColor: '#ff6b35',
        secondaryColor: '#f7931e',
        bgColor: '#0a0b0d',
        surfaceColor: '#15171c',
        cardColor: '#1a1d24',
        textColor: '#f3f4f6',
      },
      currencies: {
        enabled: ['USD'],
        default: 'USD',
        display: 'USD',
      },
      store: {
        name: 'Digital Game Store',
        description: 'Your trusted marketplace for digital game keys',
        support_email: 'support@digitalgamestore.com',
        logo_url: '',
        whatsapp_number: '',
        whatsapp_message: '',
        social: {
          facebook: '',
          instagram: '',
          x: '',
          linkedin: '',
          youtube: '',
        },
      },
      taxes: {
        rate: 0,
      },
      catalog: {
        max_price_eur: 100,
      },
      cart: {
        max_total_eur: 0,
      },
      payments: {
        stripe_publishable_key: '',
        bank_transfer: {
          bank_name: 'Barclays Bank UK',
          account_name: 'Digital Game Store Ltd',
          iban: 'GB29NWBK60161331926819',
          account_number: '12345678',
          sort_code: '20-00-00',
          swift: 'BARCGB22',
          note: 'Please include the reference number in your payment description',
        },
      },
    })
  }
}

/** Ayarlari okuyup public yanit govdesini olusturur (onbelleklenir). */
async function loadSettings(req: MedusaRequest) {
  // CORS: STORE_CORS listesindeki origin'ler (global middleware). Istekteki
  // Origin'i yansitmak baska sitelere oturumlu okuma izni verirdi.
  const storeSettingsModule = req.scope.resolve('storeSettings') as any

  const themeSettings = await storeSettingsModule.getThemeSettings()
  const enabledCurrencies = await storeSettingsModule.getSettingValue('currencies.enabled', ['USD', 'EUR', 'GBP'])
  const defaultCurrency = await storeSettingsModule.getSettingValue('currencies.default', 'USD')
  const displayCurrency = await storeSettingsModule.getSettingValue('store.display_currency', defaultCurrency)
  const taxRate = await storeSettingsModule.getSettingValue('tax.rate', 20)
  const storeName = await storeSettingsModule.getSettingValue('store.name', 'Digital Game Store')
  const storeDescription = await storeSettingsModule.getSettingValue(
    'store.description',
    'Your trusted marketplace for digital game keys'
  )
  const whatsappNumber = await storeSettingsModule.getSettingValue('store.whatsapp_number', '')
  const whatsappMessage = await storeSettingsModule.getSettingValue(
    'store.whatsapp_message',
    'Merhaba, bir urun hakkinda bilgi almak istiyorum.'
  )
  // Listeleme ust fiyat limiti (EUR). 0 = sinirsiz. Varsayilan 100 EUR.
  const maxPriceEur = await storeSettingsModule.getSettingValue('catalog.max_price_eur', 100)
  const cartMaxTotalEur = await storeSettingsModule.getSettingValue('cart.max_total_eur', 0)
  const supportEmail = await storeSettingsModule.getSettingValue(
    'store.support_email',
    process.env.SMTP_FROM_EMAIL || 'info@hupiplay.uk'
  )
  const logoUrl = await storeSettingsModule.getSettingValue('store.logo_url', '')

  // Google Analytics olcum kimligi (admin panelden yonetilir; bos = kapali)
  const gaMeasurementId = await storeSettingsModule.getSettingValue(
    'analytics.google_measurement_id',
    ''
  )

  // Sosyal medya baglantilari (admin panelden yonetilir, bos olanlar gizlenir)
  const socialValue = async (key: string) => {
    const value = await storeSettingsModule.getSettingValue(key, '')
    return typeof value === 'string' ? value.trim() : ''
  }
  const social = {
    facebook: await socialValue('store.social.facebook'),
    instagram: await socialValue('store.social.instagram'),
    x: await socialValue('store.social.x'),
    linkedin: await socialValue('store.social.linkedin'),
    youtube: await socialValue('store.social.youtube'),
  }

  // Ust duyuru seridi: admin panelden duzenlenir, kapatilirsa hic gosterilmez.
  const announcementEnabled = await storeSettingsModule.getSettingValue(
    'store.announcement.enabled',
    true
  )
  const announcementText = async (key: string) => {
    const value = await storeSettingsModule.getSettingValue(key, '')
    return typeof value === 'string' ? value.trim() : ''
  }
  const announcement = {
    enabled: announcementEnabled !== false,
    texts: {
      en: await announcementText('store.announcement.en'),
      tr: await announcementText('store.announcement.tr'),
      de: await announcementText('store.announcement.de'),
      fr: await announcementText('store.announcement.fr'),
      ar: await announcementText('store.announcement.ar'),
    },
  }

  // Odeme saglayici ayarlari (admin panelden yonetilir)
  const settingsValue = async (key: string, fallback = '') => {
    const value = await storeSettingsModule.getSettingValue(key, fallback)
    return value ?? fallback
  }

  // Sadece publishable (pk_) anahtari disari verilir. DB'ye yanlislikla secret
  // (sk_) yazilmissa bile bu uctan ASLA donmez — bu uc herkese acik.
  const stripeKeyCandidates = [
    await settingsValue('payment.stripe.publishable_key', ''),
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || '',
  ]
  const stripePublishableKey =
    stripeKeyCandidates.find(
      (k) => typeof k === 'string' && k.trim().startsWith('pk_')
    ) || ''

  // DIKKAT: Burada uydurma hesap numarasi/IBAN varsayilani OLMAZ — musteri
  // gercek olmayan bir hesaba para gondermemeli. Ayarlar bossa alan bos kalir
  // ve arayuz "hesap bilgileri tanimlanmamis" uyarisi gosterir.
  const bankTransfer = {
    bank_name: await settingsValue('payment.bank_transfer.bank_name', ''),
    account_name: await settingsValue('payment.bank_transfer.account_name', ''),
    iban: await settingsValue('payment.bank_transfer.iban', ''),
    account_number: await settingsValue('payment.bank_transfer.account_number', ''),
    sort_code: await settingsValue('payment.bank_transfer.sort_code', ''),
    swift: await settingsValue('payment.bank_transfer.swift', ''),
    note: await settingsValue('payment.bank_transfer.note', ''),
  }

  // Checkout kapisi: siparis icin dogrulanmis hesap zorunlu mu?
  // (order-guard orders.require_verified_customer ayarini okur; storefront
  // bu bayrakla giris/dogrulama ekranini gosterir.)
  const requireVerifiedCustomerRaw = await storeSettingsModule.getSettingValue(
    'orders.require_verified_customer',
    true
  )
  const requireVerifiedCustomer =
    requireVerifiedCustomerRaw !== false && requireVerifiedCustomerRaw !== 'false'

  return {
    theme: themeSettings,
    currencies: {
      enabled: enabledCurrencies,
      default: defaultCurrency,
      display: displayCurrency,
    },
    store: {
      name: storeName,
      description: storeDescription,
      support_email: supportEmail,
      logo_url: logoUrl || '',
      whatsapp_number: whatsappNumber || '',
      whatsapp_message: whatsappMessage || '',
      social,
      announcement,
    },
    analytics: {
      google_measurement_id: (gaMeasurementId || '').trim(),
    },
    taxes: {
      rate: typeof taxRate === 'number' ? taxRate : parseFloat(taxRate) || 0,
    },
    catalog: {
      max_price_eur: Number(maxPriceEur) || 0,
    },
    cart: {
      max_total_eur: Number(cartMaxTotalEur) || 0,
    },
    checkout: {
      requires_verified_customer: requireVerifiedCustomer,
    },
    payments: {
      stripe_publishable_key: stripePublishableKey,
      bank_transfer: bankTransfer,
    },
  }
}
