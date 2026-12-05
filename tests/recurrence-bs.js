import { adToBs, bsDaysInMonth, bsToAd } from '/src/utils/bikramSambat.js'
import { addPeriod, collectDueDates, firstDueDate, parseDateOnly, toDateOnly } from '/src/utils/recurrence.js'

function check(value, message) { if (!value) throw new Error(message) }

const bsOf = (dateOnly) => adToBs(parseDateOnly(dateOnly))
const adOf = (year, month, day) => toDateOnly(bsToAd(year, month, day))

export function runRecurrenceBsTests() {
  // Known anchors: 1 Baisakh 2081 and 2082.
  check(adOf(2081, 1, 1) === '2024-04-13', '1 Baisakh 2081 should be 13 Apr 2024')
  check(adOf(2082, 1, 1) === '2025-04-14', '1 Baisakh 2082 should be 14 Apr 2025')
  check(bsToAd(2083, 2, 32) === null, 'A day past the end of a BS month should not convert')

  // BS -> AD -> BS round-trips for every day across several years.
  for (let time = Date.UTC(2020, 0, 1); time < Date.UTC(2030, 0, 1); time += 86400000) {
    const utc = new Date(time)
    const date = new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate())
    const bs = adToBs(date)
    check(bsToAd(bs.year, bs.month, bs.day).getTime() === date.getTime(), `BS round-trip failed for ${toDateOnly(date)}`)
  }

  // Rent on the 17th of every Nepali month.
  const rentStart = adOf(2083, 8, 17)
  const rent = { calendar: 'bs', startDate: rentStart }
  let cursor = firstDueDate(rentStart, 'monthly', 'bs')
  for (let index = 0; index < 12; index += 1) {
    check(bsOf(cursor).day === 17, `Nepali monthly rule drifted off the 17th at ${cursor}`)
    cursor = addPeriod(cursor, 'monthly', rent)
  }

  // Day 32 clamps in shorter months and returns to 32 when a month has it.
  const longStart = adOf(2083, 3, 32)
  const long = { calendar: 'bs', startDate: longStart }
  cursor = longStart
  let sawClamp = false
  let sawReturn = false
  for (let index = 0; index < 13; index += 1) {
    cursor = addPeriod(cursor, 'monthly', long)
    const bs = bsOf(cursor)
    const length = bsDaysInMonth(bs.year, bs.month)
    check(bs.day === Math.min(32, length), `Day 32 rule landed on ${bs.day} in a ${length}-day month`)
    if (length < 32) sawClamp = true
    if (sawClamp && bs.day === 32) sawReturn = true
  }
  check(sawClamp && sawReturn, 'Day 32 rule should clamp and then return to 32')

  // Start and end of the Nepali month.
  const start = firstDueDate(rentStart, 'month-start', 'bs')
  check(bsOf(start).day === 1 && bsOf(start).month === 9, 'Nepali month-start should snap to 1 Poush')
  check(bsOf(addPeriod(start, 'month-start', rent)).day === 1, 'Nepali month-start should step to the 1st')
  const end = firstDueDate(rentStart, 'month-end', 'bs')
  const endBs = bsOf(end)
  check(endBs.month === 8 && endBs.day === bsDaysInMonth(endBs.year, 8), 'Nepali month-end should snap to the last day of Mangsir')
  const nextEnd = bsOf(addPeriod(end, 'month-end', rent))
  check(nextEnd.day === bsDaysInMonth(nextEnd.year, nextEnd.month), 'Nepali month-end should step to the last day')

  // Yearly keeps the Nepali month and day.
  const yearly = bsOf(addPeriod(rentStart, 'yearly', rent))
  check(yearly.year === 2084 && yearly.month === 8 && yearly.day === 17, 'Nepali yearly should land on 17 Mangsir 2084')

  // Daily and weekly are calendar-independent.
  check(addPeriod('2026-12-03', 'weekly', rent) === '2026-12-10', 'Nepali weekly should add 7 days')

  // Missed periods are collected on Nepali dates.
  const missed = collectDueDates(adOf(2083, 5, 17), 'monthly', adOf(2083, 8, 20), 24, { calendar: 'bs', startDate: adOf(2083, 5, 17) })
  check(missed.dates.length === 4 && missed.dates.every((date) => bsOf(date).day === 17), 'Missed Nepali periods were not collected on the 17th')
  check(bsOf(missed.nextDue).month === 9 && bsOf(missed.nextDue).day === 17, 'Next Nepali due date should be 17 Poush')

  // AD rules are unchanged.
  check(addPeriod('2026-01-31', 'monthly') === '2026-02-28', 'AD monthly regression')
  check(addPeriod('2026-01-31', 'monthly', { calendar: 'ad', startDate: '2026-01-31' }) === '2026-02-28', 'Explicit AD monthly regression')
  check(firstDueDate('2026-12-03', 'month-start') === '2027-01-01', 'AD month-start regression')
  check(firstDueDate('2026-12-03', 'month-end', 'ad') === '2026-12-31', 'AD month-end regression')

  return ['Nepali calendar recurring dates convert, stay on the BS day, clamp, and leave AD rules unchanged']
}
