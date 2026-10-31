// Dates and times as Ethiopia reads them. The calendar and clock are per-device preferences: by
// default Amharic screens use the Ethiopian calendar and the others the Gregorian one, and everyone
// starts on the 24-hour clock. In the Ethiopian clock the day starts at 6: 7:00 is 1 o'clock.
import { read } from './prefs'

const LOCALE = { am: 'am-ET', om: 'om-ET', en: 'en-GB' }

export function calendarFor(lang, pref = read().calendar) {
  if (pref === 'ethiopian' || pref === 'gregorian') return pref
  return lang === 'am' ? 'ethiopian' : 'gregorian'
}

function locale(lang, calendar) {
  const base = LOCALE[lang] ?? LOCALE.en
  return calendar === 'ethiopian' ? `${base}-u-ca-ethiopic` : base
}

export function formatDate(when, lang, options = { day: 'numeric', month: 'short', year: 'numeric' }, pref) {
  return new Intl.DateTimeFormat(locale(lang, calendarFor(lang, pref)), options).format(new Date(when))
}

const PERIODS = {
  am: ['ሌሊት', 'ጠዋት', 'ከሰዓት', 'ማታ'],
  om: ['halkan', 'ganama', 'guyyaa', 'galgala'],
  en: ['night', 'morning', 'afternoon', 'evening'],
}

export function ethiopianHour(hour) {
  return (hour + 6) % 12 || 12
}

export function formatTime(when, lang, clock = read().clock) {
  const d = new Date(when)
  const minutes = String(d.getMinutes()).padStart(2, '0')
  if (clock === 'ethiopian') {
    const period = (PERIODS[lang] ?? PERIODS.en)[Math.floor(d.getHours() / 6)]
    return `${ethiopianHour(d.getHours())}:${minutes} ${period}`
  }
  return `${String(d.getHours()).padStart(2, '0')}:${minutes}`
}

export const formatDateTime = (when, lang, prefs = {}) => `${formatDate(when, lang, undefined, prefs.calendar)} ${formatTime(when, lang, prefs.clock)}`
