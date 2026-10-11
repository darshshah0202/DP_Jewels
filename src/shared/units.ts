const CARATS_PATTERN = /^\d+(\.\d{1,3})?$/
const RUPEES_PATTERN = /^\d+(\.\d{1,2})?$/

/** "10.5" -> 10500 (milli-carats). Accepts up to 3 decimal places. */
export function parseCarats(input: string): number {
  const trimmed = input.trim()
  if (!CARATS_PATTERN.test(trimmed)) {
    throw new Error('Enter carats as a number with up to 3 decimal places')
  }
  const [whole, frac = ''] = trimmed.split('.')
  return Number(whole) * 1000 + Number(frac.padEnd(3, '0'))
}

/** "2000" -> 200000 (paise). Accepts up to 2 decimal places. */
export function parseRupees(input: string): number {
  const trimmed = input.trim()
  if (!RUPEES_PATTERN.test(trimmed)) {
    throw new Error('Enter an amount with up to 2 decimal places')
  }
  const [whole, frac = ''] = trimmed.split('.')
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'))
}

/** amount(mct, ratePaise) — the one formula used everywhere an amount is computed. */
export function amount(mct: number, ratePaise: number): number {
  return Math.round((mct * ratePaise) / 1000)
}
