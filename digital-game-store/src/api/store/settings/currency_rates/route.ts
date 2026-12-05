import type { MedusaRequest, MedusaResponse } from '@medusajs/framework/http'
import { cachedJson, sendCachedJson } from '../../../../utils/api-response-cache'

// Kur ayarlari admin/cron tarafindan guncellenir; 30 sn surec belleiginde
// tutulur (bkz. utils/api-response-cache.ts), admin yazisi aninda bosaltilir.
const CACHE_TTL_MS = 30 * 1000

/**
 * Get currency rates for storefront
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  try {
    const result = await cachedJson(`store:currency_rates:${req.originalUrl}`, CACHE_TTL_MS, () =>
      loadCurrencyRates(req)
    )
    sendCachedJson(res, result)
  } catch (error: any) {
    console.error('Currency rates GET error:', error)
    
    // Return default rates on error (onbelleklenmez)
    res.json({
      key: 'currency_rates',
      value: JSON.stringify(DEFAULT_RATES),
    })
  }
}

const DEFAULT_RATES = [
  { code: 'usd', symbol: '$', name: 'US Dollar', rate: 1.00 },
  { code: 'eur', symbol: '€', name: 'Euro', rate: 0.92 },
  { code: 'gbp', symbol: '£', name: 'British Pound', rate: 0.79 },
  { code: 'try', symbol: '₺', name: 'Turkish Lira', rate: 34.50 },
]

/** Kayitli kur ayarini okuyup public yanit govdesini olusturur (onbelleklenir). */
async function loadCurrencyRates(req: MedusaRequest) {
  const storeSettings = req.scope.resolve('storeSettings') as any

  const currencyRatesSetting = await storeSettings.getSetting('currency_rates')

  return {
    key: 'currency_rates',
    // Return default rates if not configured
    value: currencyRatesSetting ? currencyRatesSetting.value : JSON.stringify(DEFAULT_RATES),
  }
}
