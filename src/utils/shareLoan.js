// Share loan rules: schedule, quarters, totals and alerts.
//
// Everything here is pure. Dates are AD date-only strings ("YYYY-MM-DD") and
// "today" is always passed in. Interest is charged per Nepali month on the
// month's own rate, over a 365-day year, counting both the first and last day.
// Amounts stay unrounded until they are displayed or recorded as a payment.

import { BS_END, BS_START, adToBs, bsDaysInMonth, bsMonthKey, bsMonthName, bsNumber, bsToAd } from "./bikramSambat"
import { roundAmount } from "./dateUtils"
import { isNepaliLocale } from "./locale"
import { formatDateOnly, parseDateOnly, toDateOnly } from "./recurrence"

export const SHARE_LOAN = "share_loan"
export const DAYS_IN_YEAR = 365
export const QUARTER_NOTICE_DAYS = 7
export const MATURITY_NOTICE_DAYS = 30
export const MATURITY_FINAL_DAYS = 7

export const MANAGEMENT_FEE_PERCENT = { new: 0.75, renewal: 0.15 }

// These three fees have fixed ids so the loan form can find them again. Fees
// added by hand get a random id.
export const STANDARD_FEES = [
  { id: "cicl", name: "CICL Charge", amount: 222.5 },
  { id: "pledge", name: "Pledge Fee", amount: 50 },
  { id: "management", name: "Loan Management Fee", amount: null },
]

const MS_PER_DAY = 86400000
const roundRate = (value) => Math.round(value * 10000) / 10000

export function isLoanBook(book) {
  return book?.type === SHARE_LOAN
}

// Empty text must not become 0, which Number("") would do.
export function toNumber(value) {
  if (value === "" || value === null || value === undefined) return NaN
  return Number(value)
}

export function daysBetween(from, to) {
  return Math.round((parseDateOnly(to) - parseDateOnly(from)) / MS_PER_DAY)
}

export function addDays(dateOnly, days) {
  const date = parseDateOnly(dateOnly)
  return toDateOnly(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days))
}

// The day before the same Nepali date next year. When that date does not exist
// (32 Asar), the term runs to the last day of the month.
export function defaultEndDate(startDate) {
  const start = adToBs(parseDateOnly(startDate))
  if (!start) return ""
  const length = bsDaysInMonth(start.year + 1, start.month)
  if (!length) return ""
  if (start.day > length) return toDateOnly(bsToAd(start.year + 1, start.month, length))
  return addDays(toDateOnly(bsToAd(start.year + 1, start.month, start.day)), -1)
}

export function managementFee(amount, percent) {
  return roundAmount((toNumber(amount) * toNumber(percent)) / 100)
}

// A month stores the number that was typed and which of the two it was, so
// correcting the agreed extra rate never changes what the user entered.
export function resolveRate(entry, extraRate) {
  const value = toNumber(entry?.value)
  if (!Number.isFinite(value)) return null
  const extra = toNumber(extraRate) || 0
  return entry.typed === "base"
    ? { base: value, final: roundRate(value + extra) }
    : { base: roundRate(value - extra), final: value }
}

function interestFor(amount, rate, days) {
  return rate === null ? 0 : (amount * rate * days) / 100 / DAYS_IN_YEAR
}

function monthRanges(startDate, endDate) {
  const ranges = []
  let start = startDate
  while (start <= endDate) {
    const bs = adToBs(parseDateOnly(start))
    if (!bs) break
    const monthEnd = toDateOnly(bsToAd(bs.year, bs.month, bsDaysInMonth(bs.year, bs.month)))
    const end = monthEnd < endDate ? monthEnd : endDate
    ranges.push({ key: bsMonthKey(bs), bs, start, end })
    start = addDays(end, 1)
  }
  return ranges
}

// Asar, Aswin, Poush and Chaitra close a quarter. The key is always the closing
// month, even when the loan ends before it, so moving the end date inside a
// quarter does not detach its payment.
function quarterKey({ year, month }) {
  return bsMonthKey({ year, month: Math.ceil(month / 3) * 3 })
}

function dayStatus(start, end, today) {
  if (today < start) return "future"
  return today > end ? "past" : "current"
}

const sum = (rows, read) => rows.reduce((total, row) => total + read(row), 0)

export function yearlyPercent(cost, amount, days) {
  return amount > 0 && days > 0 ? (cost / amount) * (DAYS_IN_YEAR / days) * 100 : 0
}

export function buildSchedule(term, today) {
  const amount = toNumber(term.amount) || 0
  const ranges = term.start_date && term.end_date ? monthRanges(term.start_date, term.end_date) : []
  const typed = ranges.map((range) => resolveRate(term.rates?.[range.key], term.extra_rate))

  // Before the first typed rate there is nothing earlier to carry forward.
  let carried = typed.find(Boolean) || null

  const months = ranges.map((range, index) => {
    const own = typed[index]
    if (own) carried = own
    const days = daysBetween(range.start, range.end) + 1
    const passedDays = Math.min(days, Math.max(0, daysBetween(range.start, today) + 1))
    const rate = carried?.final ?? null
    return {
      ...range,
      quarterKey: quarterKey(range.bs),
      days,
      passedDays,
      status: dayStatus(range.start, range.end, today),
      rate,
      baseRate: carried?.base ?? null,
      estimated: !own,
      accrued: interestFor(amount, rate, passedDays),
      total: interestFor(amount, rate, days),
    }
  })

  const quarters = []
  for (const month of months) {
    let quarter = quarters.at(-1)
    if (quarter?.key !== month.quarterKey) {
      quarter = { key: month.quarterKey, months: [] }
      quarters.push(quarter)
    }
    quarter.months.push(month)
  }
  for (const quarter of quarters) {
    const last = quarter.months.at(-1)
    quarter.start = quarter.months[0].start
    quarter.dueDate = last.end
    quarter.daysLeft = daysBetween(today, quarter.dueDate)
    quarter.days = sum(quarter.months, (month) => month.days)
    quarter.passedDays = sum(quarter.months, (month) => month.passedDays)
    quarter.accrued = sum(quarter.months, (month) => month.accrued)
    quarter.total = sum(quarter.months, (month) => month.total)
    quarter.estimated = quarter.months.some((month) => month.estimated)
    quarter.payment = term.payments?.[quarter.key] || null
    quarter.difference = quarter.payment ? roundAmount(quarter.payment.amount - roundAmount(quarter.total)) : 0
    quarter.status = quarter.payment
      ? "paid"
      : quarter.daysLeft < 0
        ? "overdue"
        : quarter.daysLeft <= QUARTER_NOTICE_DAYS
          ? "due"
          : "upcoming"
  }

  return { months, quarters, totals: buildTotals(term, amount, months, quarters, today) }
}

function buildTotals(term, amount, months, quarters, today) {
  const fees = term.fees || []
  const unpaid = quarters.filter((quarter) => !quarter.payment)
  const paid = quarters.filter((quarter) => quarter.payment)
  const days = sum(months, (month) => month.days)
  const interestPaid = sum(paid, (quarter) => quarter.payment.amount)
  const interestTotal = interestPaid + sum(unpaid, (quarter) => quarter.total)
  const scheduled = sum(months, (month) => month.total)
  const feesPaid = sum(fees.filter((fee) => fee.date <= today), (fee) => fee.amount)
  const feesTotal = sum(fees, (fee) => fee.amount)

  return {
    days,
    passedDays: sum(months, (month) => month.passedDays),
    accrued: sum(months, (month) => month.accrued),
    scheduled,
    averageRate: yearlyPercent(scheduled, amount, days),
    unpaidAccrued: sum(unpaid, (quarter) => quarter.accrued),
    unpaidTotal: sum(unpaid, (quarter) => quarter.total),
    interestPaid,
    interestTotal,
    interestPercent: yearlyPercent(interestTotal, amount, days),
    feesPaid,
    feesTotal,
    costPaid: interestPaid + feesPaid,
    costTotal: interestTotal + feesTotal,
    costPercent: yearlyPercent(interestTotal + feesTotal, amount, days),
  }
}

export function sortTerms(terms = []) {
  return [...terms].sort((a, b) => a.start_date.localeCompare(b.start_date))
}

// The term running today, or the most recent one. A renewal prepared for
// tomorrow does not hide the loan that is still running.
export function currentTerm(loan, today) {
  const terms = sortTerms(loan?.terms)
  return terms.findLast((term) => term.start_date <= today) || terms[0] || null
}

export function termState(loan, term, today) {
  if (term.repaid_on) return "repaid"
  if (sortTerms(loan.terms).at(-1).id !== term.id) return "renewed"
  if (today < term.start_date) return "upcoming"
  return today >= term.end_date ? "matured" : "active"
}

export function lifetimeTotals(loan, today) {
  const totals = { interestPaid: 0, interestTotal: 0, feesPaid: 0, feesTotal: 0, costPaid: 0, costTotal: 0 }
  for (const term of loan.terms) {
    const termTotals = buildSchedule(term, today).totals
    for (const key of Object.keys(totals)) totals[key] += termTotals[key]
  }
  return totals
}

export function monthLabel(key, { short = false } = {}) {
  const [year, month] = key.split("-").map(Number)
  const nepali = isNepaliLocale()
  return `${bsMonthName(month, { short, nepali })} ${bsNumber(year, nepali)}`
}

function dayText(days) {
  if (days === 0) return "today"
  if (days === 1) return "tomorrow"
  return `in ${days} days`
}

// Most urgent first. `once` alerts notify a single time; the rest repeat daily.
export function loanAlerts(loan, today) {
  const alerts = []

  for (const term of sortTerms(loan?.terms)) {
    const { quarters } = buildSchedule(term, today)
    const state = termState(loan, term, today)

    for (const quarter of quarters) {
      if (quarter.status !== "overdue" && quarter.status !== "due") continue
      const overdue = quarter.status === "overdue"
      alerts.push({
        type: "quarter",
        termId: term.id,
        key: quarter.key,
        tone: overdue ? "danger" : "warning",
        title: overdue ? "Interest payment overdue" : `Interest due ${dayText(quarter.daysLeft)}`,
        message: overdue
          ? `The quarter ending ${formatDateOnly(quarter.dueDate)} is not marked as paid.`
          : `The quarter ends on ${formatDateOnly(quarter.dueDate)}.`,
      })
    }

    if (state === "active" || state === "matured") {
      const daysLeft = daysBetween(today, term.end_date)
      if (daysLeft <= MATURITY_NOTICE_DAYS) {
        alerts.push({
          type: "maturity",
          termId: term.id,
          key: term.end_date,
          tone: daysLeft <= 0 ? "danger" : "warning",
          title: daysLeft < 0 ? "Loan term has ended" : `Loan ends ${dayText(daysLeft)}`,
          message:
            daysLeft <= 0
              ? "Renew it, or mark it as repaid."
              : `It ends on ${formatDateOnly(term.end_date)}. Get ready to renew or repay it.`,
          once: daysLeft > MATURITY_FINAL_DAYS,
          canClose: state === "matured",
        })
      }
    }

    // A paid quarter keeps its real amount, so its missing rates are not urgent.
    const missing = quarters
      .filter((quarter) => !quarter.payment)
      .flatMap((quarter) => quarter.months)
      .filter((month) => month.estimated && month.status !== "future")
    if (missing.length && !term.repaid_on) {
      const names = missing.map((month) => monthLabel(month.key))
      alerts.push({
        type: "rate",
        termId: term.id,
        key: missing[0].key,
        tone: "info",
        title: missing.length === 1 ? `Enter the ${names[0]} rate` : `${missing.length} monthly rates are missing`,
        message: `${names.join(", ")} ${missing.length === 1 ? "uses" : "use"} an estimated rate until you enter the real one.`,
      })
    }
  }

  const order = { danger: 0, warning: 1, info: 2 }
  return alerts.sort((a, b) => order[a.tone] - order[b.tone])
}

function rateError(key, entry, extraRate) {
  const rate = resolveRate(entry, extraRate)
  if (!rate) return ""
  if (!(rate.final > 0) || rate.final > 100) return `Enter a final rate between 0 and 100% for ${monthLabel(key)}.`
  if (!(rate.base > 0)) return `The base rate for ${monthLabel(key)} must be above 0. Check the agreed extra rate.`
  return ""
}

// Returns the first problem as a message for the user, or "".
export function validateTerm(term, loan = { terms: [] }) {
  const isPositive = (value) => toNumber(value) > 0
  if (!isPositive(term.amount)) return "Enter a loan amount above 0."
  if (!term.start_date || !term.end_date) return "Choose the start and end dates."
  if (term.end_date <= term.start_date) return "The end date must be after the start date."
  if (!adToBs(parseDateOnly(term.start_date)) || !adToBs(parseDateOnly(term.end_date))) {
    return `Choose dates between ${BS_START} and ${BS_END} BS.`
  }
  if (!(toNumber(term.extra_rate) >= 0)) return "Enter the agreed extra rate. Use 0 if there is none."
  if (!(toNumber(term.management_fee_percent) >= 0)) return "Enter the loan management fee percentage."

  const { months, quarters } = buildSchedule(term, term.start_date)
  if (months[0].estimated) return `Enter the interest rate for ${monthLabel(months[0].key)}.`
  for (const month of months) {
    const problem = rateError(month.key, term.rates?.[month.key], term.extra_rate)
    if (problem) return problem
  }

  for (const fee of term.fees || []) {
    if (!(toNumber(fee.amount) >= 0) || !fee.date) return `Enter an amount and date for ${fee.name}.`
  }

  const keys = new Set(quarters.map((quarter) => quarter.key))
  for (const [key, payment] of Object.entries(term.payments || {})) {
    if (!keys.has(key)) {
      return `These dates leave out the quarter ending ${monthLabel(key)}, which has a recorded payment. Undo that payment first.`
    }
    if (!isPositive(payment.amount) || !payment.date) return `Enter the amount and date paid for the quarter ending ${monthLabel(key)}.`
  }

  if (term.repaid_on && term.repaid_on < term.start_date) return "The repaid date must be after the loan start date."

  const clash = loan.terms.find(
    (other) => other.id !== term.id && term.start_date <= other.end_date && other.start_date <= term.end_date,
  )
  if (clash) {
    return `These dates overlap the term from ${formatDateOnly(clash.start_date)} to ${formatDateOnly(clash.end_date)}.`
  }

  return ""
}
