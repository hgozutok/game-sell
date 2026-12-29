const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const root = path.resolve(__dirname, '../src')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')
const detail = 'app/products/[slug]/ProductDetail.tsx'
const page = 'app/products/[slug]/page.tsx'
const item = {id:'p',handle:'the-dining-out-gbp-5-gift-card-uk',title:'The Dining Out GBP 5 Gift Card UK',variants:[{prices:[{currency_code:'usd',amount:899}]}]}
function load(file, product=item) {
  const { outputText } = ts.transpileModule(read(file), {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}})
  const exports = {}
  const resolve = name => {
    if (name === '@/lib/product-seo') return load('lib/product-seo.ts')
    if (name === '@/lib/uk-gifts') return load('lib/uk-gifts.ts')
    if (name === '@/utils/description') return {stripHtmlToText: s=>s}
    if (name.startsWith('react')) return require(name)
    return {}
  }
  new Function('exports','require','fetch',outputText)(exports,resolve,async()=>({ok:true,json:async()=>({products:[product]})}))
  return exports
}
const params = Promise.resolve({slug:item.handle})
test('only the server owns the Product schema and document metadata',()=>{
  assert.equal(/document\.title|product-jsonld|document\.querySelector\('meta/.test(read(detail)),false)
})
test('initial amount and offer agree and unknown stock is not promised',async()=>{
  const output = await load(page).default({params})
  const children = output.props.children
  const schema = JSON.parse(children[0].props.dangerouslySetInnerHTML.__html)
  assert.equal(children[2].props.initialAmount,899)
  assert.equal(schema.offers.price,'8.99')
  assert.equal(schema.offers.availability,undefined)
  assert.equal(schema.brand.name,'The Dining Out')
  assert.ok(read(detail).includes('useState(initialAmount)'))
})
test('no zero-price offer or meta tags when no price is known',async()=>{
  const route=load(page,{...item,variants:[]})
  assert.equal((await route.generateMetadata({params})).other,undefined)
  const html=(await route.default({params})).props.children[0].props.dangerouslySetInnerHTML.__html
  assert.equal(JSON.parse(html).offers,undefined)
})
test('UK denominations are not confused with the selling price; copy is shared with the page',async()=>{
  for (const [title,expected] of [[item.title,'The Dining Out Gift Card £5 (UK)'],['Steam Wallet GBP 35 Gift Card UK','Steam Wallet Gift Card £35 (UK)'],['National Book Tokens £25 Gift Card UK','National Book Tokens Gift Card £25 (UK)']]) {
    const route=load(page,{...item,title})
    const meta=await route.generateMetadata({params})
    assert.equal(meta.title,expected)
    assert.ok(meta.description.includes('£') && meta.description.length<=160)
    assert.equal(meta.other['product:price:amount'],'8.99')
    const children=(await route.default({params})).props.children
    assert.equal(children[2].props.buyingNote,meta.description)
    assert.equal(JSON.parse(children[0].props.dangerouslySetInnerHTML.__html).description,meta.description)
  }
})
test('preserve other regions and distinguish Steam gifts from keys',async()=>{
  const title='Steam Wallet EUR 35 Gift Card EU'
  const meta=await load(page,{...item,title}).generateMetadata({params})
  assert.equal(meta.title,title)
  assert.doesNotMatch(meta.description,/game key|£/)
  const gift=await load(page,{...item,title:'DungeonBox PC Steam Altergift'}).generateMetadata({params})
  assert.match(gift.description,/gift/i)
  assert.doesNotMatch(gift.description,/game key/)
})
test('merchant data uses stable short IDs for long slugs and never invents a brand',async()=>{
  const route=load(page,{...item,title:'Example',handle:'product-'.repeat(12),id:'prod_123',metadata:{provider:'kinguin',provider_image:'https://example.org/photo.jpg'}})
  const html=(await route.default({params})).props.children[0].props.dangerouslySetInnerHTML.__html
  const data=JSON.parse(html)
  assert.equal(data.sku,'prod_123')
  assert.equal(data.brand,undefined)
  assert.deepEqual(data.image,['https://example.org/photo.jpg'])
})
test('gift card guides and titles match every featured UK family',()=>{
  const {productCopy}=load('lib/product-seo.ts')
  for(const name of ['Jo Malone London','Hoseasons by Inspire','Steam Wallet']){
    const result=productCopy(`${name} GBP 50 Gift Card UK  `,'')
    assert.equal(result.title,`${name} Gift Card £50 (UK)`)
    assert.ok(result.note.length<=160)
  }
  for(const guide of ['choosing-a-uk-gift-card','steam-wallet-code-or-game-key']) assert.ok(read('lib/blog-posts.ts').includes(`slug: '${guide}'`))
})
test('catalogue cards do not prefetch the entire grid',()=>{
  assert.match(read('components/products/ProductCard.tsx'),/prefetch=\{false\}/)
  assert.ok(read(detail).includes('fetchPriority="low"'))
})
test('only layout supplies the brand; page 406 keeps its canonical',async()=>{
  const meta=await load('app/products/page.tsx').generateMetadata({searchParams:Promise.resolve({page:'406'})})
  assert.ok(meta.alternates.canonical.endsWith('/products?page=406'))
  assert.doesNotMatch(meta.title,/HUPIPLAY/)
  assert.equal(read('app/categories/[slug]/page.tsx').includes('| HUPIPLAY'),false)
})
