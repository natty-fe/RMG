import { addisDateTimeParts, calendarClockToISO, ethiopianHour } from '../lib/dates'
import { read } from '../lib/prefs'
import CalendarDatePicker from './CalendarDatePicker'

const pad = (value) => String(value).padStart(2, '0')

export default function CalendarDateTimePicker({
  value, onChange, lang, dateLabel, timeLabel, hourLabel, minuteLabel, dayLabel, nightLabel,
}) {
  const clock = read().clock
  const parts = addisDateTimeParts(value)
  const ethiopian = clock === 'ethiopian'
  const hour = ethiopian ? ethiopianHour(parts.hour) : parts.hour
  const minute = pad(parts.minute)
  const period = parts.hour >= 6 && parts.hour < 18 ? 'day' : 'night'

  const update = (date = parts.date, time = ethiopian ? { hour, minute: Number(minute) } : `${pad(hour)}:${minute}`, nextPeriod = period) => {
    const iso = calendarClockToISO(date, time, nextPeriod, clock)
    if (iso) onChange(iso)
  }

  return <div className="grid gap-3 sm:grid-cols-2">
    <div className="min-w-0">
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{dateLabel}</span>
      <CalendarDatePicker value={parts.date} onChange={(date) => update(date)} lang={lang} className="min-h-11 w-full justify-between" />
    </div>
    <div className="min-w-0">
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{timeLabel}</span>
      {ethiopian ? <div className="grid grid-cols-[1fr_1fr_1.3fr] gap-2">
        <select aria-label={hourLabel} value={hour} onChange={(event) => update(parts.date, { hour: Number(event.target.value), minute: Number(minute) })} className="clay-inset min-h-11 min-w-0 rounded-lg border-0 px-2">
          {Array.from({ length: 12 }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
        <input aria-label={minuteLabel} type="number" inputMode="numeric" min="0" max="59" step="1" value={minute} onChange={(event) => update(parts.date, { hour, minute: Number(event.target.value) })} className="clay-inset min-h-11 min-w-0 rounded-lg border-0 px-2 text-center tabular-nums" />
        <select aria-label={timeLabel} value={period} onChange={(event) => update(parts.date, { hour, minute: Number(minute) }, event.target.value)} className="clay-inset min-h-11 min-w-0 rounded-lg border-0 px-2">
          <option value="day">{dayLabel} · AM</option>
          <option value="night">{nightLabel} · PM</option>
        </select>
      </div> : <input aria-label={timeLabel} type="time" value={`${pad(hour)}:${minute}`} onChange={(event) => update(parts.date, event.target.value)} className="clay-inset min-h-11 w-full rounded-lg border-0 px-3" />}
    </div>
  </div>
}
