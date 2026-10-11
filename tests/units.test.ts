import { describe, it, expect } from 'vitest'
import { parseCarats, parseRupees, amount } from '../src/shared/units'
import { formatCarats, formatINR, formatDate } from '../src/shared/format'

describe('parseCarats', () => {
  it('parses whole numbers', () => {
    expect(parseCarats('10')).toBe(10000)
  })
  it('parses up to 3 decimals', () => {
    expect(parseCarats('10.5')).toBe(10500)
    expect(parseCarats('10.50')).toBe(10500)
    expect(parseCarats('10.505')).toBe(10505)
  })
  it('trims whitespace', () => {
    expect(parseCarats('  7.25  ')).toBe(7250)
  })
  it('rejects more than 3 decimals', () => {
    expect(() => parseCarats('10.5055')).toThrow()
  })
  it('rejects non-numeric input', () => {
    expect(() => parseCarats('abc')).toThrow()
    expect(() => parseCarats('-5')).toThrow()
  })
})

describe('parseRupees', () => {
  it('parses whole numbers', () => {
    expect(parseRupees('2000')).toBe(200000)
  })
  it('parses up to 2 decimals', () => {
    expect(parseRupees('2000.5')).toBe(200050)
    expect(parseRupees('2000.55')).toBe(200055)
  })
  it('rejects more than 2 decimals', () => {
    expect(() => parseRupees('2000.555')).toThrow()
  })
})

describe('amount', () => {
  it('computes carats x rate / 1000', () => {
    expect(amount(10000, 450000)).toBe(4500000) // 10ct x Rs4500/ct = Rs45,000 = 4,500,000 paise
  })
  it('rounds to the nearest paisa', () => {
    expect(amount(3330, 500000)).toBe(1665000) // 3.330ct x Rs5000/ct = Rs16,650 = 1,665,000 paise
    expect(amount(51670, 500000)).toBe(25835000)
  })
})

describe('formatCarats', () => {
  it('formats with 3 decimals and a ct suffix', () => {
    expect(formatCarats(10500)).toBe('10.500 ct')
    expect(formatCarats(10000)).toBe('10.000 ct')
  })
  it('never prints -0.000', () => {
    expect(formatCarats(0)).toBe('0.000 ct')
    expect(formatCarats(-0)).toBe('0.000 ct')
    expect(formatCarats(-0.0001)).toBe('0.000 ct')
  })
})

describe('formatINR', () => {
  it('formats with Indian digit grouping and 2 decimals', () => {
    expect(formatINR(1400000)).toBe('₹14,000.00')
    expect(formatINR(12345600)).toBe('₹1,23,456.00')
  })
  it('never prints a negative-zero amount', () => {
    expect(formatINR(0)).toBe('₹0.00')
    expect(formatINR(-0)).toBe('₹0.00')
  })
})

describe('formatDate', () => {
  it('formats ISO dates as "D Mon YYYY"', () => {
    expect(formatDate('2026-10-11')).toBe('11 Oct 2026')
    expect(formatDate('2026-01-05')).toBe('5 Jan 2026')
  })
})
