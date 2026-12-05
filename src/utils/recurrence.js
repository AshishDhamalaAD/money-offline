// Date helpers for recurring transactions. Dates are kept as date-only strings
// ("YYYY-MM-DD") so a rule keeps its calendar day regardless of time zone.
//
// A rule can be scheduled on the Gregorian (AD) or Nepali (BS) calendar. Both
// store AD dates (start_date, next_due_date), so reminders, the badge and the
// transaction form never need to know which calendar a rule uses. Only the
// step from one due date to the next is calculated in that calendar.

import { formatDate, getNepalDate } from "./dateUtils"
import { adToBs, bsDaysInMonth, bsToAd } from "./bikramSambat"

export const FREQUENCIES = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "month-start", label: "Start of month" },
  { value: "month-end", label: "End of month" },
  { value: "yearly", label: "Yearly" },
]

export const CALENDARS = [
  { value: "ad", label: "English (AD)" },
  { value: "bs", label: "Nepali (BS)" },
]

const pad = (value) => String(value).padStart(2, "0")

export function toDateOnly(value) {
  if (typeof value === "string") {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (match) return `${match[1]}-${match[2]}-${match[3]}`
  }

  const date = value instanceof Date ? value : new Date(value)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function todayDateOnly() {
  return toDateOnly(getNepalDate())
}

export function parseDateOnly(value) {
  const [year, month, day] = toDateOnly(value).split("-").map(Number)
  return new Date(year, month - 1, day)
}

export function normalizeCalendar(value) {
  return value === "bs" ? "bs" : "ad"
}

// What addPeriod needs to know about a rule beyond its frequency.
export function ruleSchedule(rule) {
  return { calendar: normalizeCalendar(rule?.calendar), startDate: rule?.start_date || "" }
}

function addMonths(date, months) {
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1)
  // Clamp to the last day of the target month (31 Jan -> 28/29 Feb).
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(date.getDate(), lastDay))
  return target
}

function addPeriodAd(dateOnly, frequency) {
  const date = parseDateOnly(dateOnly)

  switch (frequency) {
    case "daily":
      date.setDate(date.getDate() + 1)
      return toDateOnly(date)
    case "weekly":
      date.setDate(date.getDate() + 7)
      return toDateOnly(date)
    case "month-start": {
      const next = addMonths(date, 1)
      return toDateOnly(new Date(next.getFullYear(), next.getMonth(), 1))
    }
    case "month-end": {
      const next = addMonths(date, 1)
      return toDateOnly(new Date(next.getFullYear(), next.getMonth() + 1, 0))
    }
    case "yearly":
      return toDateOnly(addMonths(date, 12))
    case "monthly":
    default:
      return toDateOnly(addMonths(date, 1))
  }
}

// The BS date `months` after { year, month }, on `day` clamped to that month's
// length. Returns an AD date-only string, or null outside the BS table.
function bsShift(bs, months, day) {
  const index = bs.year * 12 + (bs.month - 1) + months
  const year = Math.floor(index / 12)
  const month = (index % 12) + 1
  const length = bsDaysInMonth(year, month)
  if (!length) return null

  const target = day === "last" ? length : Math.min(day, length)
  const date = bsToAd(year, month, target)
  return date ? toDateOnly(date) : null
}

function addPeriodBs(dateOnly, frequency, startDate) {
  // Daily and weekly are the same in both calendars.
  if (frequency === "daily" || frequency === "weekly") return addPeriodAd(dateOnly, frequency)

  const current = adToBs(parseDateOnly(dateOnly))
  if (!current) return null

  // The repeat day comes from the start date, so a day clamped in a short
  // month (32 -> 30) goes back to 32 when the next month is long enough.
  const anchor = (startDate && adToBs(parseDateOnly(startDate))) || current

  switch (frequency) {
    case "month-start":
      return bsShift(current, 1, 1)
    case "month-end":
      return bsShift(current, 1, "last")
    case "yearly":
      return bsShift({ year: current.year, month: anchor.month }, 12, anchor.day)
    case "monthly":
    default:
      return bsShift(current, 1, anchor.day)
  }
}

export function addPeriod(dateOnly, frequency, schedule = {}) {
  if (normalizeCalendar(schedule.calendar) === "bs") {
    const next = addPeriodBs(dateOnly, frequency, schedule.startDate)
    // Outside the BS table (after 2090 BS) fall back to AD maths.
    if (next) return next
  }

  return addPeriodAd(dateOnly, frequency)
}

// First occurrence for a new rule. "Start of month" and "End of month" snap to
// the nearest boundary on or after the chosen start date.
export function firstDueDate(startDate, frequency, calendar = "ad") {
  const date = parseDateOnly(startDate)

  if (normalizeCalendar(calendar) === "bs" && (frequency === "month-start" || frequency === "month-end")) {
    const bs = adToBs(date)
    if (bs) {
      const length = bsDaysInMonth(bs.year, bs.month)
      const snapped = frequency === "month-start"
        ? (bs.day === 1 ? toDateOnly(date) : bsShift(bs, 1, 1))
        : bsShift(bs, 0, length)
      if (snapped) return snapped
    }
  }

  if (frequency === "month-start") {
    if (date.getDate() === 1) return toDateOnly(date)
    return toDateOnly(new Date(date.getFullYear(), date.getMonth() + 1, 1))
  }

  if (frequency === "month-end") {
    const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
    if (date.getDate() === lastDay) return toDateOnly(date)
    return toDateOnly(new Date(date.getFullYear(), date.getMonth(), lastDay))
  }

  return toDateOnly(date)
}

// Every period that has come due, oldest first, plus the first future date.
// The cap stops a long-dormant rule from creating an unbounded pile of entries.
export function collectDueDates(nextDueDate, frequency, today = todayDateOnly(), limit = 24, schedule = {}) {
  const dates = []
  let cursor = toDateOnly(nextDueDate)

  while (cursor && cursor <= today && dates.length < limit) {
    dates.push(cursor)
    cursor = addPeriod(cursor, frequency, schedule)
  }

  return { dates, nextDue: cursor }
}

export function frequencyLabel(value, calendar = "ad") {
  const label = FREQUENCIES.find((item) => item.value === value)?.label || "Monthly"
  return normalizeCalendar(calendar) === "bs" ? `${label} (Nepali)` : label
}

// Pass { calendar: "bs" } to show a BS rule's dates in BS whatever the app's
// display setting is; omit it to follow the setting.
export function formatDateOnly(value, { calendar } = {}) {
  if (!value) return ""
  const options = { weekday: undefined }
  if (calendar === "bs") options.calendar = "bs"
  return formatDate(parseDateOnly(value), options)
}
