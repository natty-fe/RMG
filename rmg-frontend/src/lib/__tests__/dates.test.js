import { describe, expect, it } from 'vitest'
import { calendarFor, ethiopianHour, formatDate, formatTime, toEthiopian } from '../dates'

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
  it('is Ethiopian in every language unless Gregorian is chosen', () => {
    expect(calendarFor('am', 'auto')).toBe('ethiopian')
    expect(calendarFor('en', 'auto')).toBe('ethiopian')
    expect(calendarFor('om', 'ethiopian')).toBe('ethiopian')
    expect(calendarFor('am', 'gregorian')).toBe('gregorian')
  })

  it('converts to the Ethiopian calendar', () => {
    // 11 September 2026 is 1 Meskerem 2019; 6 November 2026 is 27 Tikimt 2019
    expect(toEthiopian(new Date(2026, 8, 11, 12))).toEqual({ day: 1, month: 1, year: 2019 })
    expect(toEthiopian(new Date(2026, 10, 6, 12))).toEqual({ day: 27, month: 2, year: 2019 })
  })

  it('names the Ethiopian months in each language', () => {
    const at = new Date(2026, 10, 6, 12)
    const long = { day: 'numeric', month: 'long', year: 'numeric' }
    expect(formatDate(at, 'en', long, 'ethiopian')).toBe('27 Tikimt 2019')
    expect(formatDate(at, 'am', long, 'ethiopian')).toBe('ጥቅምት 27, 2019')
    expect(formatDate(at, 'om', long, 'ethiopian')).toBe('Onkoloolessa 27, 2019')
    expect(formatDate(at, 'en', { day: 'numeric', month: 'short' }, 'ethiopian')).toBe('27 Tik')
    expect(formatDate(at, 'en', { year: 'numeric', month: 'numeric', day: 'numeric' }, 'ethiopian')).toBe('27/2/2019')
  })

  it('still gives Gregorian dates when chosen', () => {
    expect(formatDate(new Date(2026, 10, 6, 12), 'en', { day: 'numeric', month: 'long', year: 'numeric' }, 'gregorian')).toBe('6 November 2026')
  })
})
