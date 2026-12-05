// Date helpers for recurring transactions. Dates are kept as date-only strings
// ("YYYY-MM-DD") so a rule keeps its calendar day regardless of time zone.
//
// A rule can be scheduled on the Gregorian (AD) or Nepali (BS) calendar. Both
// store AD dates (start_date, next_due_date), so reminders, the badge and the
// transaction form never need to know which calendar a rule uses. Only the
// step from one due date to the next is calculated in that calendar.

import { formatDate, getNepalDate } from "./dateUtils"
import { adToBs, bsDaysInMonth, bsMonthName, bsToAd, bsWeekdayName } from "./bikramSambat"

export const FREQUENCIES = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "month-start", label: "Start of month" },
  { value: "month-end", label: "End of month" },
  { value: "yearly", label: "Yearly" },
  { value: "custom", label: "Custom…" },
]

// Building blocks for frequency "custom".
export const CUSTOM_UNITS = [
  { value: "day", label: "Days" },
  { value: "week", label: "Weeks" },
  { value: "month", label: "Months" },
  { value: "year", label: "Years" },
]

export const NTH_OPTIONS = [
  { value: 1, label: "1st" },
  { value: 2, label: "2nd" },
  { value: 3, label: "3rd" },
  { value: 4, label: "4th" },
  { value: -1, label: "Last" },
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
  const calendar = normalizeCalendar(rule?.calendar)
  const startDate = rule?.start_date || ""

  return {
    calendar,
    startDate,
    custom: rule?.frequency === "custom" ? normalizeCustom(rule.custom, startDate, calendar) : null,
  }
}

// ---- Calendar-neutral month helpers. Months are 1-based in both calendars.

function partsOf(dateOnly, calendar) {
  if (calendar === "bs") {
    const bs = adToBs(parseDateOnly(dateOnly))
    return bs ? { year: bs.year, month: bs.month, day: bs.day } : null
  }

  const [year, month, day] = toDateOnly(dateOnly).split("-").map(Number)
  return { year, month, day }
}

function daysIn(year, month, calendar) {
  return calendar === "bs" ? bsDaysInMonth(year, month) : new Date(year, month, 0).getDate()
}

function fromParts(year, month, day, calendar) {
  if (calendar === "bs") {
    const date = bsToAd(year, month, day)
    return date ? toDateOnly(date) : null
  }

  return `${year}-${pad(month)}-${pad(day)}`
}

function shiftMonth({ year, month }, months) {
  const index = year * 12 + (month - 1) + months
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

// `day` in the given month, clamped to the month's length.
function onDay({ year, month }, day, calendar) {
  const length = daysIn(year, month, calendar)
  if (!length) return null
  return fromParts(year, month, Math.min(day, length), calendar)
}

// The nth (1-4, or -1 for last) `weekday` (0 = Sunday) of the given month.
function nthWeekdayOf({ year, month }, nth, weekday, calendar) {
  const length = daysIn(year, month, calendar)
  if (!length) return null

  if (nth === -1) {
    const last = fromParts(year, month, length, calendar)
    if (!last) return null
    return fromParts(year, month, length - ((parseDateOnly(last).getDay() - weekday + 7) % 7), calendar)
  }

  const first = fromParts(year, month, 1, calendar)
  if (!first) return null
  return fromParts(year, month, 1 + ((weekday - parseDateOnly(first).getDay() + 7) % 7) + (nth - 1) * 7, calendar)
}

function addDays(dateOnly, days) {
  const date = parseDateOnly(dateOnly)
  date.setDate(date.getDate() + days)
  return toDateOnly(date)
}

// Day and month of the start date in the rule's calendar ("on day 17").
export function anchorParts(startDate, calendar = "ad") {
  const value = startDate || todayDateOnly()
  return partsOf(value, normalizeCalendar(calendar)) || partsOf(value, "ad")
}

// Which weekday of its month a date is, e.g. the 2nd Saturday. Days after the
// 28th count as "last".
function weekdayPosition(dateOnly, calendar) {
  const day = anchorParts(dateOnly, calendar).day
  return { nth: day > 28 ? -1 : Math.ceil(day / 7), weekday: parseDateOnly(dateOnly).getDay() }
}

function clampInt(value, min, max, fallback) {
  const number = parseInt(value, 10)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

const isWeekday = (value) => Number.isInteger(value) && value >= 0 && value <= 6

// Fills defaults for a custom repeat and drops invalid values. Defaults follow
// the start date, so a start on the 2nd Saturday suggests "2nd Saturday".
export function normalizeCustom(value, startDate, calendar = "ad") {
  const start = startDate ? toDateOnly(startDate) : todayDateOnly()
  const position = weekdayPosition(start, normalizeCalendar(calendar))
  const source = value || {}

  const weekdays = [...new Set((Array.isArray(source.weekdays) ? source.weekdays : []).map(Number).filter(isWeekday))]
    .sort((a, b) => a - b)
  const nth = Number(source.nth)
  const weekday = Number(source.weekday)

  return {
    every: clampInt(source.every, 1, 99, 1),
    unit: CUSTOM_UNITS.some((unit) => unit.value === source.unit) ? source.unit : "month",
    // An empty set would never come due, so it falls back to the start weekday.
    weekdays: weekdays.length ? weekdays : [position.weekday],
    month_mode: source.month_mode === "date" ? "date" : "weekday",
    nth: NTH_OPTIONS.some((option) => option.value === nth) ? nth : position.nth,
    weekday: isWeekday(weekday) ? weekday : position.weekday,
  }
}

function addCustomIn(dateOnly, custom, calendar, startDate) {
  switch (custom.unit) {
    case "day":
      return addDays(dateOnly, custom.every)
    case "week": {
      // Weeks run Sunday to Saturday. Finish this week's selected days, then
      // jump `every` weeks ahead to the first selected day.
      const weekday = parseDateOnly(dateOnly).getDay()
      const later = custom.weekdays.find((day) => day > weekday)
      if (later !== undefined) return addDays(dateOnly, later - weekday)
      return addDays(dateOnly, 7 * custom.every - weekday + custom.weekdays[0])
    }
    case "year": {
      const current = partsOf(dateOnly, calendar)
      if (!current) return null
      const anchor = (startDate && partsOf(startDate, calendar)) || current
      return onDay(shiftMonth({ year: current.year, month: anchor.month }, 12 * custom.every), anchor.day, calendar)
    }
    case "month":
    default: {
      const current = partsOf(dateOnly, calendar)
      if (!current) return null
      const target = shiftMonth(current, custom.every)
      if (custom.month_mode === "weekday") return nthWeekdayOf(target, custom.nth, custom.weekday, calendar)
      const anchor = (startDate && partsOf(startDate, calendar)) || current
      return onDay(target, anchor.day, calendar)
    }
  }
}

function addCustomPeriod(dateOnly, schedule) {
  const calendar = normalizeCalendar(schedule.calendar)
  const custom = schedule.custom || normalizeCustom(null, schedule.startDate || dateOnly, calendar)
  // Outside the BS table (after 2090 BS) fall back to AD maths.
  return addCustomIn(dateOnly, custom, calendar, schedule.startDate) || addCustomIn(dateOnly, custom, "ad", schedule.startDate)
}

function firstCustomIn(start, custom, calendar) {
  if (custom.unit === "week") {
    const weekday = parseDateOnly(start).getDay()
    const day = custom.weekdays.find((value) => value >= weekday)
    return day !== undefined ? addDays(start, day - weekday) : addDays(start, 7 - weekday + custom.weekdays[0])
  }

  if (custom.unit === "month" && custom.month_mode === "weekday") {
    const current = partsOf(start, calendar)
    if (!current) return null
    const candidate = nthWeekdayOf(current, custom.nth, custom.weekday, calendar)
    if (candidate && candidate >= start) return candidate
    return nthWeekdayOf(shiftMonth(current, 1), custom.nth, custom.weekday, calendar)
  }

  return start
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
  return onDay(shiftMonth(bs, months), day === "last" ? 32 : day, "bs")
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
  if (frequency === "custom") return addCustomPeriod(dateOnly, schedule)

  if (normalizeCalendar(schedule.calendar) === "bs") {
    const next = addPeriodBs(dateOnly, frequency, schedule.startDate)
    // Outside the BS table (after 2090 BS) fall back to AD maths.
    if (next) return next
  }

  return addPeriodAd(dateOnly, frequency)
}

// First occurrence for a new rule. "Start of month" and "End of month" snap to
// the nearest boundary on or after the chosen start date.
// Pass a schedule from ruleSchedule(), or just a calendar ("ad" / "bs").
export function firstDueDate(startDate, frequency, scheduleOrCalendar = "ad") {
  const schedule = scheduleOrCalendar && typeof scheduleOrCalendar === "object" ? scheduleOrCalendar : { calendar: scheduleOrCalendar }
  const calendar = normalizeCalendar(schedule.calendar)
  const date = parseDateOnly(startDate)

  if (frequency === "custom") {
    const start = toDateOnly(startDate)
    const custom = schedule.custom || normalizeCustom(null, start, calendar)
    return firstCustomIn(start, custom, calendar) || firstCustomIn(start, custom, "ad")
  }

  if (calendar === "bs" && (frequency === "month-start" || frequency === "month-end")) {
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

const plural = (count, word) => (count === 1 ? `every ${word}` : `every ${count} ${word}s`)
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1)

// A readable label for a rule's schedule, e.g. "2nd Saturday of every month".
export function describeRepeat(rule) {
  const calendar = normalizeCalendar(rule?.calendar)
  if (rule?.frequency !== "custom") return frequencyLabel(rule?.frequency, calendar)

  const custom = normalizeCustom(rule.custom, rule.start_date, calendar)
  // The calendar only matters for month and year steps.
  const suffix = calendar === "bs" ? " (Nepali)" : ""

  switch (custom.unit) {
    case "day":
      return capitalize(plural(custom.every, "day"))
    case "week": {
      const days = custom.weekdays.map((day) => bsWeekdayName(day, { short: true })).join(", ")
      return `${capitalize(plural(custom.every, "week"))} on ${days}`
    }
    case "year": {
      const anchor = anchorParts(rule.start_date, calendar)
      const month = calendar === "bs"
        ? bsMonthName(anchor.month)
        : new Date(2000, anchor.month - 1, 1).toLocaleDateString("en", { month: "long" })
      return `${capitalize(plural(custom.every, "year"))} on ${anchor.day} ${month}${suffix}`
    }
    case "month":
    default: {
      if (custom.month_mode === "weekday") {
        const ordinal = NTH_OPTIONS.find((option) => option.value === custom.nth)?.label
        const months = custom.every === 1 ? "of every month" : `every ${custom.every} months`
        return `${ordinal} ${bsWeekdayName(custom.weekday)} ${months}${suffix}`
      }
      return `${capitalize(plural(custom.every, "month"))} on day ${anchorParts(rule.start_date, calendar).day}${suffix}`
    }
  }
}

// Pass { calendar: "bs" } to show a BS rule's dates in BS whatever the app's
// display setting is; omit it to follow the setting.
export function formatDateOnly(value, { calendar } = {}) {
  if (!value) return ""
  const options = { weekday: undefined }
  if (calendar === "bs") options.calendar = "bs"
  return formatDate(parseDateOnly(value), options)
}
