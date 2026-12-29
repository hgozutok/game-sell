import Link from 'next/link'
import { families } from '@/lib/uk-gifts'

const title = 'UK Gift Cards: Steam, Dining, Books, Fragrance & Travel'
const description = 'Compare UK gift cards in pounds. Choose a brand, check where the card works and compare face values before viewing the current selling price.'
export const metadata = {title, description, alternates:{canonical:'/uk-gift-cards'},openGraph:{title,description,url:'/uk-gift-cards'}}

export default function GiftCards() {
  return <section lang="en-GB" dir="ltr" className="mx-auto max-w-5xl px-5 py-12 text-white">
    <Link className="text-sm text-orange-400 hover:underline" href="/products">All products</Link>
    <h1 className="mt-5 text-4xl font-black">UK gift cards</h1>
    <p className="mt-4 max-w-2xl leading-7 text-gray-300">Start with where the recipient wants to spend their gift. The amounts below are the value on each card in pounds, not the price you pay.</p>
    <div className="my-8 grid gap-5 sm:grid-cols-2">
      {families.map(f => <Link key={f.slug} href={`/uk-gift-cards/${f.slug}`} className="rounded-xl border border-gray-700 bg-[#15171c] p-6 hover:border-orange-400 focus-visible:outline-orange-400">
        <span className="text-xs font-bold uppercase tracking-widest text-orange-400">{f.tag}</span>
        <h2 className="mt-2 text-2xl font-bold">{f.name}</h2>
        <p className="my-3 leading-6 text-gray-300">{f.intro}</p>
        <span className="font-semibold">{f.cards.map(c=>`£${c.value}`).join(' · ')} →</span>
      </Link>)}
    </div>
    <Link className="text-orange-400 underline" href="/blog/choosing-a-uk-gift-card">How to check a gift card before you buy</Link>
  </section>
}
