// Dates and times as Ethiopia reads them. The calendar and clock are per-device preferences (Settings
// → This device): every language uses the Ethiopian calendar unless someone picks Gregorian, and
// everyone starts on the 24-hour clock. In the Ethiopian clock the day starts at 6: 7:00 is 1 o'clock.
import { read } from './prefs'

const LOCALE = { am: 'am-ET', om: 'om-ET', en: 'en-GB' }

// 'auto' was the old default; it now means Ethiopian too
export function calendarFor(lang, pref = read().calendar) {
  return pref === 'gregorian' ? 'gregorian' : 'ethiopian'
}

// The thirteen Ethiopian months. The browser's own names are wrong in Afaan Oromo (it gives the
// Gregorian months) and add an "AM" era that reads like a time, so RMG writes the date itself.
const MONTHS = {
  en: ['Meskerem', 'Tikimt', 'Hidar', 'Tahsas', 'Tir', 'Yekatit', 'Megabit', 'Miyazya', 'Ginbot', 'Sene', 'Hamle', 'Nehase', 'Pagume'],
  am: ['መስከረም', 'ጥቅምት', 'ኅዳር', 'ታኅሣሥ', 'ጥር', 'የካቲት', 'መጋቢት', 'ሚያዝያ', 'ግንቦት', 'ሰኔ', 'ሐምሌ', 'ነሐሴ', 'ጳጉሜን'],
  om: ['Fulbaana', 'Onkoloolessa', 'Sadaasa', 'Muddee', 'Amajjii', 'Guraandhala', 'Bitootessa', 'Eebila', 'Caamsaa', 'Waxabajjii', 'Adoolessa', 'Hagayya', 'Qaammee'],
}

const ethiopicParts = new Intl.DateTimeFormat('en-u-ca-ethiopic', { timeZone: 'Africa/Addis_Ababa', day: 'numeric', month: 'numeric', year: 'numeric' })

// Day, month (1-13) and year of a moment in the Ethiopian calendar
export function toEthiopian(when) {
  const parts = Object.fromEntries(ethiopicParts.formatToParts(new Date(when)).map((p) => [p.type, p.value]))
  return { day: Number(parts.day), month: Number(parts.month), year: Number(parts.year ?? parts.relatedYear) }
}

export function dateFromISO(value) {
  const [year, month, day] = String(value).split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day, 12))
}

export function dateToISO(when) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Addis_Ababa', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(when)
}

// Ethiopian new year falls around 11 September. Search nearby days so the Intl calendar
// implementation handles the leap-year boundary instead of duplicating its calendar rules.
export function fromEthiopian(year, month, day) {
  const estimate = Date.UTC(year + 7, 8, 11 + ((month - 1) * 30) + day - 1, 12)
  for (let offset = -2; offset <= 2; offset += 1) {
    const candidate = new Date(estimate + offset * 86400000)
    const parts = toEthiopian(candidate)
    if (parts.year === year && parts.month === month && parts.day === day) return candidate
  }
  return null
}

export function calendarParts(iso, calendar) {
  const date = dateFromISO(iso)
  if (calendar === 'ethiopian') return toEthiopian(date)
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() }
}

export function calendarMonthLength(year, month, calendar) {
  if (calendar === 'ethiopian') {
    if (month < 13) return 30
    return fromEthiopian(year, month, 6) ? 6 : 5
  }
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function calendarMonthStart(year, month, calendar) {
  if (calendar === 'ethiopian') return fromEthiopian(year, month, 1)
  return new Date(Date.UTC(year, month - 1, 1, 12))
}

function formatEthiopian(when, lang, options) {
  const { day, month, year } = toEthiopian(when)
  const names = MONTHS[lang] ?? MONTHS.en
  if (options.month === 'numeric' || options.month === '2-digit') {
    return [options.day && day, month, options.year && year].filter(Boolean).join('/')
  }
  const full = names[month - 1]
  // English has short forms; Amharic and Oromo month names are kept whole
  const name = options.month === 'short' && (lang === 'en' || !MONTHS[lang]) ? full.slice(0, 3) : full
  const weekday = options.weekday ? new Intl.DateTimeFormat(LOCALE[lang] ?? LOCALE.en, { weekday: options.weekday }).format(new Date(when)) : ''
  const dayMonth = !options.month ? String(day) : !options.day ? name : lang === 'en' || !MONTHS[lang] ? `${day} ${name}` : `${name} ${day}`
  const withYear = options.year ? `${dayMonth}${lang === 'en' || !MONTHS[lang] ? ' ' : ', '}${year}` : dayMonth
  return weekday ? `${weekday}, ${withYear}` : withYear
}

export function formatDate(when, lang, options = { day: 'numeric', month: 'short', year: 'numeric' }, pref) {
  if (calendarFor(lang, pref) === 'ethiopian' && (options.day || options.month)) return formatEthiopian(when, lang, options)
  return new Intl.DateTimeFormat(LOCALE[lang] ?? LOCALE.en, options).format(new Date(when))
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
