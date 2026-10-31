import { describe, expect, it } from 'vitest'
import { calendarFor, ethiopianHour, formatDate, formatTime } from '../dates'

describe('Ethiopian clock', () => {
  it('starts the day at 6', () => {
    expect(ethiopianHour(7)).toBe(1)
    expect(ethiopianHour(6)).toBe(12)
    expect(ethiopianHour(12)).toBe(6)
    expect(ethiopianHour(13)).toBe(7)
    expect(ethiopianHour(0)).toBe(6)
  })

  it('formats both clocks', () => {
    const at = new Date(2026, 9, 31, 8, 5)
    expect(formatTime(at, 'en', '24h')).toBe('08:05')
    expect(formatTime(at, 'en', 'ethiopian')).toBe('2:05 morning')
  })
})

describe('calendar', () => {
  it('defaults by language and follows a chosen preference', () => {
    expect(calendarFor('am', 'auto')).toBe('ethiopian')
    expect(calendarFor('en', 'auto')).toBe('gregorian')
    expect(calendarFor('am', 'gregorian')).toBe('gregorian')
  })

  it('gives an Ethiopian date', () => {
    // 11 September 2026 (Gregorian) is 1 Meskerem 2019
    const text = formatDate(new Date(2026, 8, 11, 12), 'en', { year: 'numeric', month: 'numeric', day: 'numeric' }, 'ethiopian')
    expect(text).toContain('2019')
  })
})
