import credits from './credits.txt?raw'

// Fill in only after the corresponding channel is live. The Toy SDK expects fen.
export const toyChargeMinPrice: number | null = null
// Frame the QR and payee on each poster. Saving still returns the complete original.
export const webPaymentCodes = [
  { label: '支付宝', file: 'alipay.jpg', frame: { width: '160%', margin: '-58% -30% -80%' } },
  { label: '微信支付', file: 'wechat.jpg', frame: { width: '150%', margin: '-33% -25% -59%' } },
]

export function readCredits(text: string) {
  const sponsors = new Set<string>()
  const thanks = new Set<string>()
  let section: Set<string> | undefined
  for (const line of text.split(/\r?\n/)) {
    const name = line.trim()
    if (name === '# 赞助名单') section = sponsors
    else if (name === '# 特别感谢') section = thanks
    else if (name && !line.includes('\t')) section?.add(name)
  }
  return { sponsors: [...sponsors], thanks: [...thanks] }
}

export const { sponsors, thanks } = readCredits(credits)
