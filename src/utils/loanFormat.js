import { formatDate } from "./dateUtils"
import { appLocale } from "./locale"
import { parseDateOnly } from "./recurrence"

let formatter = null
let formatterLocale = ""

// Bank figures always show the paisa, unlike everyday amounts.
export function loanMoney(value) {
  if (!formatter || formatterLocale !== appLocale.value) {
    formatterLocale = appLocale.value
    formatter = new Intl.NumberFormat(formatterLocale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
  return formatter.format(Number(value) || 0)
}

export function ratePercent(value) {
  if (value === null || value === undefined) return "-"
  return `${new Intl.NumberFormat(appLocale.value, { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(value)}%`
}

// Loans run on Nepali months, so both calendars are shown side by side whatever
// the display setting is.
export function bsDate(value) {
  return value ? formatDate(parseDateOnly(value), { calendar: "bs", weekday: undefined }) : ""
}

export function adDate(value, options = {}) {
  return value ? formatDate(parseDateOnly(value), { calendar: "ad", weekday: undefined, ...options }) : ""
}

// Days of a month, a quarter or a whole schedule. Only the one running today
// shows progress ("17/29"); past and future ones show their total.
export function dayCount({ days, passedDays, status, months }) {
  const running = months ? months.some((month) => month.status === "current") : status === "current"
  return running ? `${passedDays}/${days}` : String(days)
}

export function dayCountLabel(period) {
  return `${dayCount(period)} ${period.days === 1 ? "day" : "days"}`
}
