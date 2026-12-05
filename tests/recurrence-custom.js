import { adToBs } from '/src/utils/bikramSambat.js'
import { addPeriod, describeRepeat, firstDueDate, normalizeCustom, parseDateOnly, ruleSchedule } from '/src/utils/recurrence.js'

function check(value, message) { if (!value) throw new Error(message) }

// First due date plus the next `count` occurrences of a custom rule.
function occurrences(start, custom, calendar = 'ad', count = 3) {
  const rule = { frequency: 'custom', custom, calendar, start_date: start }
  const schedule = ruleSchedule(rule)
  let cursor = firstDueDate(start, 'custom', schedule)
  const dates = [cursor]
  for (let index = 0; index < count; index += 1) {
    cursor = addPeriod(cursor, 'custom', schedule)
    dates.push(cursor)
  }
  return dates
}

const weekday = (dateOnly) => parseDateOnly(dateOnly).getDay()
const same = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), `${message}: got ${JSON.stringify(actual)}`)

export function runRecurrenceCustomTests() {
  const secondSaturday = { unit: 'month', month_mode: 'weekday', nth: 2, weekday: 6 }

  same(occurrences('2026-12-01', secondSaturday), ['2026-12-12', '2027-01-09', '2027-02-13', '2027-03-13'], '2nd Saturday of every month')
  same(occurrences('2026-12-20', secondSaturday, 'ad', 1), ['2027-01-09', '2027-02-13'], 'A start after this month\'s 2nd Saturday rolls to next month')
  same(occurrences('2026-12-01', { ...secondSaturday, every: 3 }), ['2026-12-12', '2027-03-13', '2027-06-12', '2027-09-11'], '2nd Saturday every 3 months')

  const lastFriday = occurrences('2026-12-01', { unit: 'month', month_mode: 'weekday', nth: -1, weekday: 5 }, 'ad', 6)
  for (const date of lastFriday) {
    const next = parseDateOnly(date)
    next.setDate(next.getDate() + 7)
    check(weekday(date) === 5 && next.getMonth() !== parseDateOnly(date).getMonth(), `${date} is not the last Friday of its month`)
  }

  // On the Nepali calendar the 2nd Saturday falls on BS day 8-14.
  for (const date of occurrences('2026-12-01', secondSaturday, 'bs', 12)) {
    const bs = adToBs(parseDateOnly(date))
    check(weekday(date) === 6 && bs.day >= 8 && bs.day <= 14, `${date} is not a 2nd Saturday of its Nepali month`)
  }

  const sundayWednesday = { unit: 'week', every: 2, weekdays: [0, 3] }
  same(occurrences('2026-12-06', sundayWednesday), ['2026-12-06', '2026-12-09', '2026-12-20', '2026-12-23'], 'Every 2 weeks on Sun, Wed')
  same(occurrences('2026-12-04', sundayWednesday, 'ad', 0), ['2026-12-06'], 'A start on an unselected weekday moves to the next selected one')

  same(occurrences('2026-12-06', { unit: 'day', every: 10 }, 'ad', 2), ['2026-12-06', '2026-12-16', '2026-12-26'], 'Every 10 days')
  same(
    occurrences('2027-01-31', { unit: 'month', every: 3, month_mode: 'date' }, 'ad', 4),
    ['2027-01-31', '2027-04-30', '2027-07-31', '2027-10-31', '2028-01-31'],
    'Every 3 months on day 31 clamps and returns',
  )
  same(occurrences('2026-12-03', { unit: 'year', every: 2 }, 'ad', 2), ['2026-12-03', '2028-12-03', '2030-12-03'], 'Every 2 years (AD)')
  for (const date of occurrences('2026-12-03', { unit: 'year', every: 2 }, 'bs', 2)) {
    const bs = adToBs(parseDateOnly(date))
    check(bs.month === 8 && bs.day === 17 && (bs.year - 2083) % 2 === 0, `${date} is not 17 Mangsir every 2 years`)
  }

  // Defaults follow the start date; invalid values are dropped.
  same(normalizeCustom(null, '2026-12-12'), { every: 1, unit: 'month', weekdays: [6], month_mode: 'weekday', nth: 2, weekday: 6 }, 'Defaults from a 2nd Saturday')
  same(normalizeCustom({ unit: 'week', weekdays: [], every: 500 }, '2026-12-12').weekdays, [6], 'Empty weekdays fall back to the start weekday')
  check(normalizeCustom({ every: 500 }, '2026-12-12').every === 99, 'Interval is capped')

  const label = (custom, calendar = 'ad') => describeRepeat({ frequency: 'custom', custom, calendar, start_date: '2026-12-03' })
  same(label(secondSaturday), '2nd Saturday of every month', 'Label for 2nd Saturday')
  same(label({ unit: 'month', month_mode: 'weekday', nth: -1, weekday: 5, every: 3 }, 'bs'), 'Last Friday every 3 months (Nepali)', 'Label for last Friday every 3 months')
  same(label(sundayWednesday), 'Every 2 weeks on Sun, Wed', 'Label for weekdays')
  same(label({ unit: 'day', every: 10 }), 'Every 10 days', 'Label for days')
  same(label({ unit: 'month', month_mode: 'date', every: 1 }, 'bs'), 'Every month on day 17 (Nepali)', 'Label for Nepali day of month')
  same(describeRepeat({ frequency: 'monthly', calendar: 'ad' }), 'Monthly', 'Built-in labels are unchanged')

  return ['custom repeats: nth weekday (AD and Nepali), weekday sets, intervals, clamping, defaults and labels']
}
