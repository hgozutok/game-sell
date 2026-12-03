import type { MedusaRequest, MedusaResponse } from '@medusajs/framework/http'
import { Modules, ContainerRegistrationKeys } from '@medusajs/framework/utils'
import { getCurrencyRates, calculateMultiCurrencyPrices, convertCurrencyAmount } from '../../../../utils/currency'
import { normalizeKinguinRegion } from '../../../../utils/kinguin'
import { listKinguinProduct } from '../../../../utils/kinguin-sync'


// Helper: Get or create collection by name
async function getOrCreateCollection(productModule: any, name: string, logger: any) {
  try {
    logger.info(`🔍 Looking for collection: ${name}`)
    const existing = await productModule.listProductCollections({ title: name })
    logger.info(`   Found ${existing?.length || 0} existing collections`)
    
    if (existing && existing.length > 0) {
      logger.info(`   ✅ Using existing collection: ${name} (ID: ${existing[0].id})`)
      return existing[0]
    }

    // Create new collection
    logger.info(`   🆕 Creating new collection: ${name}`)
    const collection = await productModule.createProductCollections({
      title: name,
      handle: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    })
    logger.info(`   ✨ Created collection: ${name} (ID: ${collection.id})`)
    return collection
  } catch (error: any) {
    logger.error(`   ❌ Collection error for "${name}":`, error.message)
    logger.error(`   Stack:`, error.stack)
    return null
  }
}

// Helper: Get or create tag by value
async function getOrCreateTag(productModule: any, value: string, logger: any) {
  try {
    logger.info(`🔍 Looking for tag: ${value}`)
    const existing = await productModule.listProductTags({ value })
    logger.info(`   Found ${existing?.length || 0} existing tags`)
    
    if (existing && existing.length > 0) {
      logger.info(`   ✅ Using existing tag: ${value} (ID: ${existing[0].id})`)
      return existing[0]
    }

    // Create new tag
    logger.info(`   🆕 Creating new tag: ${value}`)
    const tag = await productModule.createProductTags({ value })
    logger.info(`   ✨ Created tag: ${value} (ID: ${tag.id})`)
    return tag
  } catch (error: any) {
    logger.error(`   ❌ Tag error for "${value}":`, error.message)
    logger.error(`   Stack:`, error.stack)
    return null
  }
}

/**
 * Start background import job
 * Returns immediately with job ID, import continues in background
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  try {
    const body = (req.body || {}) as any
    const { provider, margin_percentage } = body
    // max_products verilmezse veya 0 ise sinir yok: sarta uyan tum urunler listelenir
    const max_products = Math.max(0, Number(body.max_products ?? 0))

    if (!provider) {
      return res.status(400).json({
        message: 'Missing required field: provider',
      })
    }

    if (provider !== 'codeswholesale' && provider !== 'kinguin') {
      return res.status(400).json({
        message: 'Invalid provider. Must be "codeswholesale" or "kinguin"',
      })
    }

    const logger = req.scope.resolve('logger') as any
    const backgroundJobs = req.scope.resolve('backgroundJobs') as any

    // Create background job
    const job = await backgroundJobs.createJob({
      type: 'product_import',
      metadata: {
        provider,
        margin_percentage: margin_percentage || 15,
        max_products,
      },
    })

    logger.info(`🚀 Background import job created: ${job.id}`)

    // Start import in background (don't await!)
    runImportInBackground(req.scope, job.id, provider, margin_percentage, max_products).catch((error) => {
      logger.error(`Background import failed for job ${job.id}:`, error)
    })

    // Return immediately
    res.status(202).json({
      message: 'Import started in background',
      job_id: job.id,
      status: 'running',
    })
  } catch (error: any) {
    console.error('Background import error:', error)
    res.status(500).json({
      message: 'Failed to start background import',
      error: error.message,
    })
  }
}

/**
 * Kinguin ozel import: Kinguin API'sinin "son 100 urun" siniri yerine, lokal
 * kinguin_product dump'indan HENUZ LISTELENMEMIS (store_listed=false) stoklu
 * urunleri listeler. Fiyat/marj motoru listKinguinProduct icinde calisir.
 */
async function runKinguinDumpImport(
  scope: any,
  jobId: string,
  margin_percentage: number | undefined,
  max_products: number
) {
  const logger = scope.resolve('logger') as any
  const backgroundJobs = scope.resolve('backgroundJobs') as any
  const kinguin = scope.resolve('kinguin') as any

  await backgroundJobs.updateBackgroundJobs({ id: jobId, status: 'running' })

  // Batch'li (keyset) tarama: 134k+ kayitta tum listeyi tek seferde cekmek
  // (take'siz listKinguinProducts) bellegi sisirir. Her turda id > lastId
  // ile ilerlenir; listelenen kayitlar zaten filtreden dustugu icin atlama olmaz,
  // basarisizlar da bir sonraki turda geride kalir.
  const BATCH = 200
  const filter = { store_listed: false, qty: { $gt: 0 }, price: { $gt: 0 } }

  try {
    let total = 0
    try {
      if (typeof kinguin.listAndCountKinguinProducts === 'function') {
        const [, count] = await kinguin.listAndCountKinguinProducts(filter, { take: 1 })
        total = Number(count) || 0
      }
    } catch {
      total = 0
    }

    if (total === 0) {
      await backgroundJobs.completeJob(jobId, {
        message: 'Listelenecek yeni ürün yok (tüm stoklu ürünler listelenmiş)',
        imported_count: 0,
      })
      return
    }

    const limit = max_products > 0 ? Math.min(max_products, total) : total
    const target = total
    logger.info(
      `🚀 [kinguin-dump-import] aday=${total}, hedef=${limit}, batch=${BATCH}`
    )

    let processed = 0
    let imported = 0
    let negative = 0
    let failed = 0
    const errors: string[] = []
    let lastId: string | null = null

    while (processed < limit) {
      const take = Math.min(BATCH, limit - processed)
      if (take <= 0) break

      const rows = await kinguin.listKinguinProducts(
        { ...filter, ...(lastId ? { id: { $gt: lastId } } : {}) },
        { take, order: { id: 'ASC' } } as any
      )
      if (!rows?.length) break

      for (const kp of rows) {
        try {
          const result = await listKinguinProduct(scope, kp, {
            marginOverridePct: margin_percentage,
            publish: true,
          })
          if (result.ok) imported++
          else if (result.negative) negative++
          else {
            failed++
            if (errors.length < 10) errors.push(`${kp.name}: ${result.error || 'bilinmeyen'}`)
          }
        } catch (e: any) {
          failed++
          if (errors.length < 10) errors.push(`${kp.name}: ${e?.message}`)
        }
        processed++
      }

      lastId = rows[rows.length - 1].id

      const progress = target ? Math.min(95, 5 + Math.round((90 * processed) / target)) : 50
      await backgroundJobs
        .updateJobProgress(jobId, progress, processed, target)
        .catch(() => null)
      logger.info(
        `[kinguin-dump-import] ${processed}/${target} — imported=${imported}, negative=${negative}, failed=${failed}`
      )
    }

    logger.info(`✅ [kinguin-dump-import] tamamlandi: imported=${imported}, negative=${negative}, failed=${failed}`)
    await backgroundJobs.completeJob(jobId, {
      message: `İçe aktarma tamamlandı: ${imported} ürün listelendi, ${negative} zararına (marih atlandı), ${failed} hatalı`,
      imported_count: imported,
      skipped_negative: negative,
      failed_count: failed,
      errors,
    })
  } catch (error: any) {
    logger.error(`[kinguin-dump-import] hata: ${error?.message}`)
    await backgroundJobs.completeJob(jobId, { message: 'İçe aktarma hatası', error: error?.message }).catch(() => null)
  }
}

/**
 * Run import process in background
 */
async function runImportInBackground(
  scope: any,
  jobId: string,
  provider: string,
  margin_percentage: number | undefined,
  max_products: number
) {
  // Kinguin: yerel dump'tan listeleme (API limiti yok, binlerce urun listelenebilir)
  if (provider === 'kinguin') {
    return runKinguinDumpImport(scope, jobId, margin_percentage, max_products)
  }
  const logger = scope.resolve('logger') as any
  const backgroundJobs = scope.resolve('backgroundJobs') as any
  const providerModuleName = provider === 'codeswholesale' ? 'codesWholesale' : 'kinguin'
  const providerService = scope.resolve(providerModuleName) as any
  const productModule = scope.resolve('product') as any
  const pricingModule = scope.resolve(Modules.PRICING) as any
  const salesChannelModule = scope.resolve(Modules.SALES_CHANNEL) as any
  const remoteLink = scope.resolve(ContainerRegistrationKeys.REMOTE_LINK) as any
  const storeSettings = scope.resolve('storeSettings') as any

  try {
    // Update job to running
    await backgroundJobs.updateBackgroundJobs({
      id: jobId,
      status: 'running',
    })

    logger.info(`🚀 Starting background import for job ${jobId}`)

    // Get currency rates and sales channel
    const currencyRates = await getCurrencyRates(storeSettings)
    const providerCurrencyKey = provider === 'kinguin'
      ? 'provider.currency.kinguin'
      : 'provider.currency.codeswholesale'
    const providerCurrency = await storeSettings.getSettingValue(
      providerCurrencyKey,
      provider === 'kinguin' ? 'eur' : 'usd'
    )
    const salesChannels = await salesChannelModule.listSalesChannels({ name: 'Default Sales Channel' })
    const defaultChannel = salesChannels?.[0]

    // Fetch products from provider
    const availableProducts = await providerService.listAllProducts(max_products || undefined)

    if (!availableProducts || availableProducts.length === 0) {
      await backgroundJobs.completeJob(jobId, { message: 'No products available', imported_count: 0 })
      return
    }

    await backgroundJobs.updateJobProgress(jobId, 5, 0, availableProducts.length)

    const importedProducts = []
    let processed = 0
    let batchCount = 0

    // Import each product
    for (const externalProduct of availableProducts) {
      try {
        // Debug first product
        if (processed === 0) {
          logger.info(`🔍 First product data:`)
          logger.info(`  Name: ${externalProduct.name}`)
          logger.info(`  Price: ${externalProduct.price}`)
          logger.info(`  Qty: ${externalProduct.qty}`)
          logger.info(`  ProductId: ${externalProduct.productId}`)
          logger.info(`  Full object keys:`, Object.keys(externalProduct))
        }

        // Skip if no stock
        const stock = externalProduct.quantity || externalProduct.qty || 0
        if (stock <= 0) {
          logger.info(`⏭️ Skipping ${externalProduct.name} - out of stock (${stock})`)
          processed++
          continue
        }

        // Skip full product info for CodesWholesale to reduce API calls
        // Use basic info from list (has everything we need)
        const productData = externalProduct

        const basePrice = parseFloat(externalProduct.price) || parseFloat(productData.price) || 0
        if (basePrice <= 0) {
          logger.info(`⏭️ Skipping ${externalProduct.name} - invalid price (${basePrice})`)
          processed++
          continue
        }

        const productName = productData.name || 'Imported Product'
        const rawRegion =
          productData.region ||
          productData.regionalLimitations ||
          productData.regionId ||
          productData.region_id ||
          productData.regions?.[0] ||
          'GLOBAL'
        const normalizedRegion =
          provider === 'kinguin' ? normalizeKinguinRegion(rawRegion) : rawRegion || 'GLOBAL'

        const margin = margin_percentage !== undefined ? margin_percentage : 15
        const providerPriceWithMargin = basePrice + (basePrice * margin / 100)
        const providerPriceWithMarginMinor = Math.round(providerPriceWithMargin * 100)

        let finalPriceUsd = providerPriceWithMarginMinor
        try {
          finalPriceUsd = convertCurrencyAmount(
            providerPriceWithMarginMinor,
            providerCurrency,
            'usd',
            currencyRates
          )
        } catch (conversionError: any) {
          logger.warn(`⚠️ Currency conversion failed for ${productName}:`, conversionError.message)
        }

        
        // Generate unique handle (without exposing internal provider name for Kinguin)
        const providerPrefix = provider === 'kinguin' ? '' : 'cws-'
        const handle = (providerPrefix + productName.toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''))
          .substring(0, 100)
          .replace(/-+$/g, '')

        // Thumbnail handling (provider-specific)
        const thumbnailUrl = provider === 'kinguin'
          ? (productData.image || externalProduct.image || 'https://placehold.co/600x400/1a1d24/ff6b35?text=No+Image')
          : `https://api.codeswholesale.com/v1/products/${productData.productId}/image?format=MEDIUM`

        // Prepare collections and tags (for both UPDATE and CREATE)
        const collections = []
        const tags = []
        
        // Debug: Log productData fields for first product
        if (processed === 0) {
          logger.info(`🔍 Product data fields:`, {
            hasGenres: !!productData.genres,
            genres: productData.genres,
            hasTags: !!productData.tags,
            tags: productData.tags,
            hasPlatform: !!productData.platform,
            platform: productData.platform,
          })
        }
        
        // Add genre as collection (Kinguin)
        if (productData.genres && Array.isArray(productData.genres) && productData.genres.length > 0) {
          if (processed === 0) logger.info(`📚 Adding ${productData.genres.length} genres as collections`)
          for (const genre of productData.genres) {
            const collection = await getOrCreateCollection(productModule, genre, logger)
            if (collection) collections.push(collection.id)
          }
        }
        
        // Add platform as collection
        if (productData.platform) {
          if (processed === 0) logger.info(`🎮 Adding platform as collection: ${productData.platform}`)
          const platformCollection = await getOrCreateCollection(productModule, productData.platform, logger)
          if (platformCollection) collections.push(platformCollection.id)
        }
        
        // Add provider as tag
        if (processed === 0) logger.info(`🏷️ Adding provider tag: ${provider}`)
        const providerTag = await getOrCreateTag(productModule, provider, logger)
        if (providerTag) tags.push(providerTag.id)
        
        // Add custom tags (Kinguin)
        if (productData.tags && Array.isArray(productData.tags) && productData.tags.length > 0) {
          if (processed === 0) logger.info(`🏷️ Adding ${productData.tags.length} custom tags`)
          for (const tagValue of productData.tags) {
            const tag = await getOrCreateTag(productModule, tagValue, logger)
            if (tag) tags.push(tag.id)
          }
        }
        
        if (processed === 0) {
          logger.info(`✅ Prepared ${collections.length} collections and ${tags.length} tags for ${productName}`)
        }

        // Check if exists - UPDATE instead of skip
        const existingProducts = await productModule.listProducts({ handle })
        let productToUse
        
        if (existingProducts && existingProducts.length > 0) {
          // UPDATE existing product (with collections and tags)
          const existingProduct = existingProducts[0]
          if (processed < 3) {
            logger.info(`🔄 Updating ${productName} (handle: ${handle})`)
          }
          
          await productModule.updateProducts(existingProduct.id, {
            title: productName.substring(0, 255),
            thumbnail: thumbnailUrl,
            images: [{ url: thumbnailUrl }],
            collection_ids: collections.length > 0 ? collections : undefined,
            tag_ids: tags.length > 0 ? tags : undefined,
            metadata: {
              provider: provider,
              provider_product_id: productData.productId,
              platform: productData.platform || 'PC',
              region: normalizedRegion || 'GLOBAL',
              provider_region_code: provider === 'kinguin' ? String(rawRegion) : undefined,
              provider_image: provider === 'kinguin' ? thumbnailUrl : undefined,
              original_price: basePrice,
              provider_currency: providerCurrency,
              margin_applied: margin,
              imported_at: new Date().toISOString(),
              genres: productData.genres || [],
              tags: productData.tags || [],
              developers: productData.developers || [],
              publishers: productData.publishers || [],
              languages: productData.languages || [],
              badges: productData.badges || [],
            },
          })
          
          productToUse = existingProduct
        } else {
          // CREATE new product
          if (importedProducts.length === 0) {
            logger.info(`✨ Creating first product: ${productName}`)
            logger.info(`  Handle: ${handle}`)
            logger.info(`  Thumbnail: ${thumbnailUrl}`)
            logger.info(`  Base Price: $${basePrice}`)
            logger.info(`  Final Price (USD): $${(finalPriceUsd / 100).toFixed(2)}`)
          }
          
          productToUse = await productModule.createProducts({
            title: productName.substring(0, 255),
            handle,
            status: 'published',
            description: productData.description || `${productName} - Digital game key delivered instantly`,
            thumbnail: thumbnailUrl,
            images: [{ url: thumbnailUrl }],
            collection_ids: collections.length > 0 ? collections : undefined,
            tag_ids: tags.length > 0 ? tags : undefined,
            metadata: {
              provider,
              provider_product_id: productData.productId,
              platform: productData.platform || 'PC',
              region: normalizedRegion || 'GLOBAL',
              provider_region_code: provider === 'kinguin' ? String(rawRegion) : undefined,
              provider_image: provider === 'kinguin' ? thumbnailUrl : undefined,
              original_price: basePrice,
              provider_currency: providerCurrency,
              margin_applied: margin,
              imported_at: new Date().toISOString(),
              genres: productData.genres || [],
              tags: productData.tags || [],
              developers: productData.developers || [],
              publishers: productData.publishers || [],
              languages: productData.languages || [],
              badges: productData.badges || [],
            },
          })
        }

        // Create/Update variant with multi-currency pricing
        if (productToUse?.id) {
          const variantSku = `${provider.toUpperCase()}-${productData.productId}`.substring(0, 100)
          const multiCurrencyPrices = calculateMultiCurrencyPrices(finalPriceUsd, currencyRates)
          
          // Check if variant with this SKU already exists
          const existingVariants = await productModule.listProductVariants({ sku: variantSku })
          
          let variant
          
          if (existingVariants && existingVariants.length > 0) {
            // Variant already exists - skip price update (complex operation)
            variant = existingVariants[0]
            if (importedProducts.length < 3) {
              logger.info(`ℹ️ Variant exists for ${productName}, product metadata updated`)
            }
          } else {
            // CREATE new variant
            const priceSet = await pricingModule.createPriceSets({ prices: multiCurrencyPrices })
            const variants = await productModule.createProductVariants([{
              product_id: productToUse.id,
              title: 'Standard Edition',
              sku: variantSku,
              manage_inventory: false,
            }])

            variant = variants[0]

            await remoteLink.create([{
              [Modules.PRODUCT]: { variant_id: variant.id },
              [Modules.PRICING]: { price_set_id: priceSet.id },
            }])
          }

          // Link to sales channel
          if (defaultChannel) {
            try {
              await remoteLink.create([{
                [Modules.PRODUCT]: { product_id: productToUse.id },
                [Modules.SALES_CHANNEL]: { sales_channel_id: defaultChannel.id },
              }])
            } catch (linkError) {
              // Ignore link errors
            }
          }

          importedProducts.push(productToUse)
        }

        processed++

        // Update progress every 10 items
        if (processed % 10 === 0) {
          const progress = Math.round((processed / availableProducts.length) * 100)
          await backgroundJobs.updateJobProgress(jobId, progress, processed, availableProducts.length)
          logger.info(`📊 Progress: ${processed}/${availableProducts.length} (${progress}%)`)
        }

        // Extra delay every 50 items to prevent rate limiting
        if (processed % 50 === 0) {
          logger.info(`⏸️ Brief pause to respect API rate limits...`)
          await new Promise(resolve => setTimeout(resolve, 5000)) // 5 second pause
        }

      } catch (error: any) {
        logger.error(`Failed to import ${externalProduct.name}:`, error.message)
        processed++
      }

      // Delay to prevent rate limiting (200ms - reduced since we removed getFullProductInfo)
      await new Promise(resolve => setTimeout(resolve, 200))
    }

    // Complete job
    await backgroundJobs.completeJob(jobId, {
      message: `Successfully imported ${importedProducts.length} products`,
      imported_count: importedProducts.length,
      total_attempted: processed,
    })

    logger.info(`🎉 Background import completed: ${importedProducts.length}/${processed} products`)

  } catch (error: any) {
    logger.error(`Background import job ${jobId} failed:`, error)
    await backgroundJobs.failJob(jobId, error.message)
  }
}

