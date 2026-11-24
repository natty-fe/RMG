import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { calendarFor, calendarMonthLength, calendarMonthStart, calendarParts, dateFromISO, dateToISO, formatDate, fromEthiopian } from '../lib/dates'
import { usePrefs } from '../lib/prefs'

const LOCALE = { en: 'en-ET', am: 'am-ET', om: 'om-ET' }

function moveMonth(view, direction, calendar) {
  const months = calendar === 'ethiopian' ? 13 : 12
  const month = view.month + direction
  if (month < 1) return { year: view.year - 1, month: months }
  if (month > months) return { year: view.year + 1, month: 1 }
  return { ...view, month }
}

function dateForDay(view, day, calendar) {
  if (calendar === 'ethiopian') return fromEthiopian(view.year, view.month, day)
  return new Date(Date.UTC(view.year, view.month - 1, day, 12))
}

export default function CalendarDatePicker({ value, onChange, lang = 'en', className = '' }) {
  const [prefs] = usePrefs()
  const calendar = calendarFor(lang, prefs.calendar)
  const initialValue = /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') ? value : dateToISO(new Date())
  const root = useRef(null)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState(() => calendarParts(initialValue, calendar))

  useEffect(() => {
    if (!open) setView(calendarParts(/^\d{4}-\d{2}-\d{2}$/.test(value ?? '') ? value : dateToISO(new Date()), calendar))
  }, [value, calendar, open])

  useEffect(() => {
    setView(calendarParts(/^\d{4}-\d{2}-\d{2}$/.test(value ?? '') ? value : dateToISO(new Date()), calendar))
  }, [calendar, value])

  useEffect(() => {
    if (!open) return undefined
    const closeOnOutsideClick = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  if (calendar === 'gregorian') {
    return <input type="date" value={value} onChange={(event) => onChange(event.target.value)} className={`min-h-9 rounded-lg border border-border bg-card px-2.5 text-sm font-medium text-foreground ${className}`} />
  }

  const start = calendarMonthStart(view.year, view.month, calendar)
  const days = calendarMonthLength(view.year, view.month, calendar)
  const offset = start?.getUTCDay() ?? 0
  const monthTitle = start ? formatDate(start, lang, { month: 'long', year: 'numeric' }, calendar) : `${view.month}/${view.year}`
  const selectedLabel = value ? formatDate(dateFromISO(value), lang, { day: 'numeric', month: 'long', year: 'numeric' }, calendar) : 'Select date'
  const today = dateToISO(new Date())
  const weekday = new Intl.DateTimeFormat(LOCALE[lang] ?? LOCALE.en, { weekday: 'short', timeZone: 'UTC' })
  const weekdays = Array.from({ length: 7 }, (_, index) => weekday.format(new Date(Date.UTC(2023, 0, 1 + index, 12))))

  return (
    <div ref={root} className="relative inline-flex">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((shown) => !shown)}
        className={`inline-flex min-h-9 items-center gap-2 rounded-lg border border-border bg-card px-2.5 text-sm font-medium text-foreground hover:bg-muted ${className}`}
      >
        <span>{selectedLabel}</span>
        <CalendarDays size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
      {open && (
        <div role="dialog" aria-label={selectedLabel} className="absolute right-0 top-full z-50 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-white p-3 text-foreground shadow-xl">
          <div className="mb-2 flex items-center justify-between gap-2">
            <button type="button" aria-label="Previous month" onClick={() => setView((current) => moveMonth(current, -1, calendar))} className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg hover:bg-muted">
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <p className="min-w-0 flex-1 text-center text-sm font-bold">{monthTitle}</p>
            <button type="button" aria-label="Next month" onClick={() => setView((current) => moveMonth(current, 1, calendar))} className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg hover:bg-muted">
              <ChevronRight size={18} aria-hidden="true" />
            </button>
            <button type="button" aria-label="Close calendar" onClick={() => setOpen(false)} className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[0.65rem] font-semibold text-muted-foreground">
            {weekdays.map((day, index) => <span key={index} className="py-1">{day}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
            {Array.from({ length: days }, (_, index) => {
              const day = index + 1
              const picked = dateForDay(view, day, calendar)
              if (!picked) return <span key={day} />
              const iso = dateToISO(picked)
              const selected = iso === value
              return (
                <button
                  key={day}
                  type="button"
                  aria-label={formatDate(picked, lang, { day: 'numeric', month: 'long', year: 'numeric' }, calendar)}
                  aria-pressed={selected}
                  aria-current={iso === today ? 'date' : undefined}
                  onClick={() => { onChange(iso); setOpen(false) }}
                  className={`grid h-9 cursor-pointer place-items-center rounded-lg text-sm tabular-nums ${selected ? 'bg-primary font-bold text-white' : iso === today ? 'bg-success-soft font-semibold text-success' : 'hover:bg-muted'}`}
                >
                  {day}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
