import Link from 'next/link'
import {notFound} from 'next/navigation'
import {families} from '@/lib/uk-gifts'

type Props = {params:Promise<{brand:string}>}
function family(slug:string) {
  return families.find(f=>f.slug===slug) ?? notFound()
}
export async function generateMetadata({params}:Props) {
  const f=family((await params).brand)
  const title=`${f.name} Gift Cards UK – Compare GBP Values`
  const url=`/uk-gift-cards/${f.slug}`
  return {title, description:f.intro, alternates:{canonical:url},openGraph:{title,description:f.intro,url}}
}
export default async function GiftFamily({params}:Props) {
  const f=family((await params).brand)
  return <article lang="en-GB" dir="ltr" className="mx-auto max-w-4xl px-5 py-12 text-white">
    <Link className="text-sm text-orange-400 hover:underline" href="/uk-gift-cards">← All UK gift cards</Link>
    <h1 className="mt-6 text-3xl font-black sm:text-4xl">{f.name} Gift Cards UK</h1>
    <p className="mt-4 max-w-2xl text-lg leading-7 text-gray-300">{f.intro}</p>
    <h2 className="mt-9 text-xl font-bold">Choose a card value</h2>
    <p className="mt-2 text-gray-300">These are face values in GBP. Open a card to see its selling price and activation details.</p>
    <ul className="my-5 grid gap-3 sm:grid-cols-2">
      {f.cards.map(c=><li key={c.handle}><Link prefetch={false} href={`/products/${c.handle}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-700 bg-[#15171c] p-5 hover:border-orange-400">
        <strong className="text-2xl text-orange-400">£{c.value}</strong><span>{f.name} Gift Card</span><span aria-hidden className="ml-auto">→</span>
      </Link></li>)}
    </ul>
    <h2 className="mt-9 text-xl font-bold">{f.question}</h2>
    <p className="mb-5 mt-3 max-w-2xl leading-7 text-gray-300">{f.answer}</p>
    <Link href={`/blog/${f.guide || 'choosing-a-uk-gift-card'}`} className="text-orange-400 underline">{f.guide ? 'Steam Wallet code or game key?' : 'What to check before buying a UK gift card'}</Link>
  </article>
}
