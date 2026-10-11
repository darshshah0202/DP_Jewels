const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})

/** Normalises a signed-zero result of floating math back to plain 0 so it never prints as "-0". */
function dezero(value: number): number {
  return value === 0 ? 0 : value
}

/** 10500 -> "10.000 ct". Never prints "-0.000". */
export function formatCarats(mct: number): string {
  const ct = dezero(Number((mct / 1000).toFixed(3)))
  return `${ct.toFixed(3)} ct`
}

/** 1400000 -> "₹14,000.00" (Indian digit grouping). Never prints "-₹0.00". */
export function formatINR(paise: number): string {
  const rupees = dezero(Number((paise / 100).toFixed(2)))
  return inrFormatter.format(rupees)
}

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
]

/** "2026-10-11" -> "11 Oct 2026" */
export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return `${day} ${MONTHS[month - 1]} ${year}`
}
