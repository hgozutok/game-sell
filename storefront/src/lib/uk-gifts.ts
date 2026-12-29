// Curated GBP face values, not sale prices. Resolve the price on the product page.
const groups = [
  { slug: 'steam-wallet', name: 'Steam Wallet', tag: 'Gaming', values: [10,20,35,50],
    intro: 'Choose a UK Steam Wallet gift card for games or add-ons. Match the currency to the recipient’s wallet, not just their address.',
    question: 'Does this buy a particular game?',
    answer: 'No. A wallet top-up gives the player credit to spend. If you want to give a specific game, compare its Steam edition and price first. Check the wallet currency with the recipient before buying a GBP card.',
    guide: 'steam-wallet-code-or-game-key' },
  { slug: 'the-dining-out', name: 'The Dining Out', tag: 'Restaurants', values: [5,25,50,100],
    intro: 'Compare UK Dining Out gift cards for a pub lunch or an evening meal. Check the exact restaurant before choosing a value.',
    question: 'How much should I put towards a meal?',
    answer: 'Look up a menu at the intended branch and add up the dishes you want to cover. For a contribution rather than a full meal, check whether the venue allows the remainder to be paid separately. A restaurant with a similar name may use a different voucher scheme.' },
  { slug: 'national-book-tokens', name: 'National Book Tokens', tag: 'Books', values: [5,25,150],
    intro: 'Compare National Book Tokens gift cards for UK readers. Check the bookshop and whether the recipient prefers to shop online or in person.',
    question: 'Do I need a physical book token?',
    answer: 'If you plan to put a card in an envelope, check the delivery format before you order. For an online purchase, first check that the bookshop accepts the supplied token format at checkout. Do not assume that acceptance in a shop also covers its website.' },
  { slug: 'jo-malone-london', name: 'Jo Malone London', tag: 'Fragrance', values: [20,50,100],
    intro: 'Compare Jo Malone London UK gift cards by value. Check where the recipient wants to shop before picking a fragrance gift.',
    question: 'Can the recipient use it at a department store counter?',
    answer: 'Ask the specific counter whether it accepts the brand’s gift card rather than only its own store vouchers. If you have a scent in mind, compare the price of the right bottle size with the card value.' },
  { slug: 'hoseasons-by-inspire', name: 'Hoseasons by Inspire', tag: 'Travel', values: [25,50,100],
    intro: 'Compare UK Hoseasons by Inspire gift cards for a holiday contribution. Check the booking route and redemption terms before committing to dates.',
    question: 'Can I use it against a booking I have already made?',
    answer: 'Check that the booking provider accepts this particular Inspire voucher for an existing reservation. For a new stay, compare the dates, deposit deadline and voucher expiry before paying. A gift card is not a reservation.' },
]
export const families = groups.map(({values,...group}) => {
  const prefix = group.slug + (group.slug === 'national-book-tokens' ? '-' : '-gbp-')
  return {...group, prefix, cards: values.map(value=>({value, handle:`${prefix}${value}-gift-card-uk`}))}
})
export function relatedCards(handle: string) {
  const group = families.find(g => handle.startsWith(g.prefix) && /^\d+-gift-card-uk$/.test(handle.slice(g.prefix.length)))
  if (!group) return undefined
  return {...group, cards:group.cards.filter(c=>c.handle!==handle)}
}
