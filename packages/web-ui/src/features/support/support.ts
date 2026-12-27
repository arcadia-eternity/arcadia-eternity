import credits from './credits.txt?raw'

// Fill in only after the corresponding channel is live. The Toy SDK expects fen.
export const toyChargeMinPrice: number | null = null
export const webPaymentCodes = [
  { label: '支付宝', file: 'alipay.jpg' },
  { label: '微信支付', file: 'wechat.jpg' },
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
