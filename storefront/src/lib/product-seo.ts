// A card's face value is not its selling price. Only interpret explicit UK denominations.
export function productCopy(title: string, summary: string) {
  const card = /^(The Dining Out|Steam Wallet|National Book Tokens|Jo Malone London|Hoseasons by Inspire) (?:GBP |£)(\d+(?:\.\d{1,2})?) Gift Card UK$/i.exec(title.trim())
  let note: string | undefined
  if (card) {
    const [, brand, amount] = card
    title = `${brand} Gift Card £${amount} (UK)`
    switch (brand.toLowerCase()) {
      case 'jo malone london':
        note = `Choose a £${amount} Jo Malone London UK gift card for fragrance or home scents. Check whether the recipient’s preferred shop accepts this card.`
        break
      case 'hoseasons by inspire':
        note = `Put £${amount} towards a UK break with a Hoseasons by Inspire gift card. Check the booking instructions and eligible dates before choosing a stay.`
        break
      case 'the dining out':
        note = `Give £${amount} towards a meal with The Dining Out Gift Card. Check that the UK pub or restaurant you have in mind accepts the card before you buy.`
        break
      case 'steam wallet':
        note = `Add £${amount} to a UK Steam Wallet for games or add-ons. Check that the recipient’s Steam account uses GBP before choosing this gift card.`
        break
      case 'national book tokens':
        note = `Give a reader £${amount} to spend on books with National Book Tokens. Check whether their preferred UK bookshop accepts this gift card online or in store.`
        break
    }
  } else if (/^DungeonBox PC Steam Altergift$/i.test(title)) {
    note = 'Play DungeonBox on PC with up to eight players using their phones. This Steam Altergift is delivered as a gift, not as a redeemable key.'
  }
  const description = note || summary || `View ${title}. Check the product details and redemption requirements before buying.`
  return { title, description, note }
}
