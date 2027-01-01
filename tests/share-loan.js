import { createPinia, disposePinia, getActivePinia, setActivePinia } from 'pinia'
import { db } from '/src/db/dexie.js'
import { useBookStore } from '/src/store/bookStore.js'
import { useLoanStore } from '/src/store/loanStore.js'
import { useReminders } from '/src/composables/useReminders.js'
import { useSettingsStore } from '/src/store/settingsStore.js'
import { useDatabaseExport } from '/src/composables/useDatabaseExport.js'
import { bsDaysInMonth, bsToAd } from '/src/utils/bikramSambat.js'
import { dayCountLabel } from '/src/utils/loanFormat.js'
import { toDateOnly, todayDateOnly } from '/src/utils/recurrence.js'
import {
  addDays, buildSchedule, currentTerm, defaultEndDate, isLoanBook, lifetimeTotals, loanAlerts, managementFee, resolveRate, termState, validateTerm,
} from '/src/utils/shareLoan.js'

function check(value, message) { if (!value) throw new Error(message) }
function equal(actual, expected, message) { check(actual === expected, `${message}: expected ${expected}, got ${actual}`) }
const money = value => value.toFixed(2)

const KEYS = ['2082-09', '2082-10', '2082-11', '2082-12', '2083-01', '2083-02', '2083-03', '2083-04', '2083-05', '2083-06', '2083-07', '2083-08', '2083-09']
const RATES = [7.74, 7.66, 7.57, 7.51, 7.45, 7.39, 7.33, 7.25, 7.17, 7.14, 7.11, 7.09, 7.03]
const TOTALS = ['106.03', '3043.01', '3110.96', '3086.30', '3163.70', '3138.22', '3213.15', '3078.77', '3044.79', '3032.05', '2921.92', '2816.58', '2792.74']

// The 500,000 loan from the original Google Sheet.
export function sheetTerm() {
  return {
    id: 'sheet', kind: 'new', start_date: '2026-01-14', end_date: '2027-01-13', amount: 500000,
    management_fee_percent: 0.75, extra_rate: 2,
    rates: Object.fromEntries(KEYS.map((key, index) => [key, { value: RATES[index], typed: 'final' }])),
    fees: [
      { id: 'cicl', name: 'CICL Charge', date: '2026-01-07', amount: 222.5 },
      { id: 'pledge', name: 'Pledge Fee', date: '2026-01-13', amount: 50 },
      { id: 'management', name: 'Loan Management Fee', date: '2026-01-13', amount: 3750 },
    ],
    payments: {
      '2082-09': { date: '2026-01-14', amount: 106.03 }, '2082-12': { date: '2026-04-13', amount: 9240.27 },
      '2083-03': { date: '2026-07-16', amount: 9515.07 }, '2083-06': { date: '2026-10-17', amount: 9155.62 },
    },
    repaid_on: null,
  }
}

function runScheduleTests() {
  const term = sheetTerm()
  const { months, quarters, totals } = buildSchedule(term, '2026-12-31')
  equal(months.map(month => month.key).join(), KEYS.join(), 'Nepali months')
  equal(months.map(month => money(month.total)).join(), TOTALS.join(), 'Monthly interest')
  equal(months.map(month => month.days).join(), '1,29,30,30,31,31,32,31,31,31,30,29,29', 'Days in each month')
  equal(months.map(month => month.status[0]).join(''), 'ppppppppppppc', 'Month status')
  equal(`${months[12].start} ${months[12].end} ${months[12].passedDays}`, '2026-12-16 2027-01-13 16', 'Current month')
  equal(money(months[12].accrued), '1540.82', 'Current month interest so far')
  equal(quarters.map(quarter => money(quarter.total)).join(), '106.03,9240.27,9515.07,9155.62,8531.23', 'Quarter payments')
  equal(quarters.map(dayCountLabel).join(), '1 day,89 days,94 days,93 days,75/88 days', 'Days in each quarter')
  equal(months.map(dayCountLabel).slice(-2).join(), '29 days,16/29 days', 'Only the current month shows days passed')
  equal(buildSchedule(term, '2026-10-01').quarters.map(dayCountLabel).slice(-2).join(), '77/93 days,88 days', 'A future quarter shows its total days')
  equal(`${totals.passedDays}/${totals.days}`, '352/365', 'Days passed')
  const expected = {
    accrued: '35296.30', scheduled: '36548.22', averageRate: '7.31', interestPaid: '28016.99', unpaidAccrued: '7279.32',
    unpaidTotal: '8531.23', interestTotal: '36548.22', feesTotal: '4022.50', costPaid: '32039.49', costTotal: '40570.72', costPercent: '8.11',
  }
  for (const [key, value] of Object.entries(expected)) equal(money(totals[key]), value, key)
  equal(managementFee(500000, 0.75), 3750, 'New loan fee')
  equal(managementFee(500000, 0.15), 750, 'Renewal fee')
  check(buildSchedule(term, '2026-01-01').months.every(month => month.status === 'future' && month.accrued === 0), 'Future months must accrue nothing')
  equal(money(buildSchedule(term, '2028-01-01').totals.accrued), '36548.22', 'Accrual must stop at the end date')

  const late = { ...term, payments: { ...term.payments, '2083-06': { date: '2026-10-20', amount: 9200 } } }
  const lateSchedule = buildSchedule(late, '2026-12-31')
  equal(lateSchedule.quarters[3].difference, 44.38, 'Difference between paid and calculated')
  equal(money(lateSchedule.totals.interestPaid), '28061.37', 'Interest paid must use the actual payment')
}

function runRateTests() {
  const term = sheetTerm()
  equal(JSON.stringify(resolveRate({ value: 5.03, typed: 'base' }, 2)), '{"base":5.03,"final":7.03}', 'Base entry')
  equal(JSON.stringify(resolveRate({ value: 7.03, typed: 'final' }, 2)), '{"base":5.03,"final":7.03}', 'Final entry')
  equal(resolveRate({ value: '', typed: 'base' }, 2), null, 'An empty rate must not become 0')
  const corrected = resolveRate({ value: 5.03, typed: 'base' }, 2.25)
  check(corrected.base === 5.03 && corrected.final === 7.28, 'Correcting the extra rate must keep the typed base rate')
  check(resolveRate({ value: 7.03, typed: 'final' }, 2.25).final === 7.03, 'Correcting the extra rate must keep the typed final rate')

  const { '2083-08': mangsir, '2083-09': poush, ...known } = term.rates
  const estimated = buildSchedule({ ...term, rates: known }, '2026-12-31')
  check(estimated.months[11].rate === 7.11 && estimated.months[11].estimated, 'A missing rate must use the latest earlier rate')
  const before = buildSchedule({ ...term, rates: known }, '2026-12-31').months.slice(0, 11).map(month => month.total).join()
  const after = buildSchedule({ ...term, rates: { ...known, '2083-08': { value: 9, typed: 'final' } } }, '2026-12-31')
  equal(after.months.slice(0, 11).map(month => month.total).join(), before, 'A new rate must leave earlier months unchanged')
  check(after.months[12].rate === 9 && after.months[12].estimated, 'Future months must follow the newest rate')
}

function runDateTests() {
  equal(defaultEndDate('2026-01-14'), '2027-01-13', 'One Nepali year from 30 Poush')
  const asar = (year, day) => toDateOnly(bsToAd(year, 3, day))
  equal(defaultEndDate(asar(2083, 32)), asar(2084, 31), 'One Nepali year from 32 Asar when it exists next year')
  check(bsDaysInMonth(2085, 3) === 31, 'Fixture needs a year without 32 Asar')
  equal(defaultEndDate(asar(2084, 32)), asar(2085, 31), 'One Nepali year from 32 Asar when it is missing next year')
  equal(defaultEndDate('2026-04-14'), '2027-04-13', 'One Nepali year from 1 Baisakh')
  const term = sheetTerm()
  const loan = { bank: 'Bank', terms: [term] }
  const types = (today, value = loan) => loanAlerts(value, today).map(alert => `${alert.type}:${alert.tone}`).join()
  equal(types('2026-12-10'), '', 'No alerts a month before anything is due')
  equal(types('2026-12-14'), 'maturity:warning', 'Maturity alert 30 days before')
  check(loanAlerts(loan, '2026-12-14')[0].once && !loanAlerts(loan, '2027-01-06').find(alert => alert.type === 'maturity').once, 'Maturity repeats only in the last week')
  equal(types('2027-01-05'), 'maturity:warning', 'Quarter must stay quiet 8 days before')
  equal(types('2027-01-06'), 'quarter:warning,maturity:warning', 'Quarter alert 7 days before')
  equal(types('2027-01-14'), 'quarter:danger,maturity:danger', 'Overdue quarter and ended loan')
  const { '2083-09': poush, ...known } = term.rates
  const missing = { ...loan, terms: [{ ...term, rates: known }] }
  equal(types('2026-12-15', missing), 'maturity:warning', 'No rate alert before the month starts')
  equal(types('2026-12-16', missing), 'maturity:warning,rate:info', 'Rate alert from the 1st of the month')

  equal(termState(loan, term, '2027-01-12'), 'active', 'State before the end')
  equal(termState(loan, term, '2027-01-13'), 'matured', 'State on the last day')
  const renewal = { ...sheetTerm(), id: 'next', kind: 'renewal', start_date: '2027-01-14', end_date: '2028-01-13', payments: {}, rates: { '2083-09': { value: 7, typed: 'final' } } }
  const both = { ...loan, terms: [renewal, term] }
  equal(termState(both, term, '2027-02-01'), 'renewed', 'Renewed state')
  equal(currentTerm(both, '2027-01-13').id, 'sheet', 'A prepared renewal must not hide the running term')
  equal(currentTerm(both, '2027-01-14').id, 'next', 'The renewal becomes current on its first day')
  equal(money(lifetimeTotals(both, '2027-01-14').interestPaid), '28016.99', 'Lifetime interest paid')

  equal(validateTerm(term), '', 'The sheet loan must be valid')
  check(validateTerm({ ...term, amount: 0 }).includes('amount'), 'Zero amount accepted')
  check(validateTerm({ ...term, end_date: term.start_date }).includes('after the start'), 'End on the start date accepted')
  check(validateTerm({ ...term, extra_rate: -1 }).includes('extra rate'), 'Negative extra rate accepted')
  check(validateTerm({ ...term, extra_rate: 8 }).includes('base rate'), 'Negative base rate accepted')
  check(validateTerm({ ...term, start_date: '2026-02-01', rates: term.rates }).includes('Poush 2082'), 'Dates that orphan a payment accepted')
  check(validateTerm({ ...renewal, start_date: '2027-01-13' }, loan).includes('overlap'), 'Overlapping term accepted')
  equal(validateTerm(renewal, loan), '', 'A renewal starting the next day must be valid')
}

async function rejects(action, text) {
  try { await action() } catch (error) { check(error.message.includes(text), `Unexpected error: ${error.message}`); return }
  throw new Error(`Expected an error containing "${text}"`)
}

async function runStoreTests() {
  const previous = getActivePinia()
  const pinia = createPinia(); setActivePinia(pinia)
  const store = useLoanStore()
  let bookId
  try {
    const { id, ...term } = sheetTerm()
    bookId = await store.createLoan({ name: ' Share loan ', bank: 'Global IME Bank', term: { ...term, amount: '500000', extra_rate: '2' } })
    const read = async () => db.books.get(bookId)
    let book = await read()
    check(isLoanBook(book) && book.name === 'Share loan' && book.loan.terms[0].amount === 500000, 'Loan book was not saved as numbers')
    equal(await db.transactions.where('book_id').equals(bookId).count(), 0, 'A loan must add no transactions, so Total balance is unchanged')
    const termId = book.loan.terms[0].id

    await Promise.all([
      store.setRate(bookId, termId, '2083-09', { value: '5', typed: 'base' }),
      store.savePayment(bookId, termId, '2083-09', { date: '2027-01-13', amount: '8531.23' }),
      store.saveFee(bookId, termId, { name: 'Courier', date: '2026-02-01', amount: '100' }),
    ])
    book = await read()
    let saved = book.loan.terms[0]
    check(saved.rates['2083-09'].value === 5 && saved.payments['2083-09'].amount === 8531.23 && saved.fees.length === 4, 'Simultaneous edits overwrote each other')
    equal(book.sync_status, 'pending', 'Edited loan must be queued for sync')
    await store.deleteFee(bookId, termId, saved.fees[3].id)
    await rejects(() => store.updateTerm(bookId, termId, { end_date: '2026-06-01' }, { name: 'X', bank: 'X' }), 'recorded payment')
    await store.removePayment(bookId, termId, '2083-09')
    saved = (await read()).loan.terms[0]
    check(saved.fees.length === 3 && !saved.payments['2083-09'] && saved.payments['2083-06'], 'Fee delete or payment undo failed')

    const renewal = { ...term, kind: 'renewal', start_date: '2027-01-14', end_date: '2028-01-13', payments: {}, rates: { '2083-09': { value: 7, typed: 'final' } } }
    await rejects(() => store.addTerm(bookId, { ...renewal, start_date: '2027-01-01' }, { name: 'Loan', bank: 'Bank' }), 'overlap')
    const renewalId = await store.addTerm(bookId, renewal, { name: 'Loan', bank: 'Bank' })
    equal((await read()).loan.terms.length, 2, 'Renewal was not added')
    await store.setRepaid(bookId, renewalId, '2028-01-13')
    equal((await read()).loan.terms[1].repaid_on, '2028-01-13', 'Repaid date was not saved')
    await store.deleteTerm(bookId, renewalId)
    await rejects(() => store.deleteTerm(bookId, termId), 'at least one term')

    const dump = await useDatabaseExport().getDatabaseDump()
    equal(dump.data.books.find(row => row.id === bookId).loan.terms[0].amount, 500000, 'Backup is missing the loan')
    await useBookStore().deleteBook(bookId)
    check(!(await read()), 'Loan book was not deleted')
    await rejects(() => store.setRate(bookId, termId, '2083-09', { value: 5, typed: 'base' }), 'no longer available')
    bookId = null
  } finally {
    if (bookId) await db.books.delete(bookId)
    await db.sync_tombstones.where('table').equals('books').delete()
    disposePinia(pinia); setActivePinia(previous)
  }
}

async function runReminderTests() {
  const previous = getActivePinia()
  const pinia = createPinia(); setActivePinia(pinia)
  const notification = Object.getOwnPropertyDescriptor(window, 'Notification')
  const shown = []
  let bookId
  Object.defineProperty(window, 'Notification', { configurable: true, value: { permission: 'granted' } })
  navigator.serviceWorker.getRegistration = async () => ({ showNotification: async (title, options) => { shown.push({ title, ...options }) } })
  const keys = ['remindersEnabled', 'reminderTime', 'reminderLastShown', 'loanNoticesShown']
  const saved = (await db.settings.bulkGet(keys)).filter(Boolean)
  try {
    const today = todayDateOnly()
    const term = { ...sheetTerm(), start_date: today, end_date: addDays(today, 20), rates: {}, payments: {} }
    bookId = await db.books.add({ name: 'Reminder loan', type: 'share_loan', loan: { bank: 'Bank', terms: [term] } })
    const settings = useSettingsStore(); await settings.init()
    await settings.setReminderTime('00:00'); await settings.setRemindersEnabled(true)
    const { maybeNotify } = useReminders()
    await maybeNotify(); await maybeNotify()
    const loans = () => shown.filter(item => item.title === 'Reminder loan')
    equal(loans().length, 1, 'Loan reminder must show once a day')
    check(loans()[0].body.includes('Loan ends in 20 days') && loans()[0].body.includes('rate'), `Loan reminder text: ${loans()[0].body}`)
    equal(loans()[0].data.url, `/loan/${bookId}`, 'Loan reminder link')
    check(!loans()[0].body.includes('500'), 'Loan reminder must not show amounts')
    await settings.markReminderShown('')
    await maybeNotify()
    check(loans().length === 2 && !loans()[1].body.includes('Loan ends'), 'Early maturity notice must appear only once')
  } finally {
    if (notification) Object.defineProperty(window, 'Notification', notification)
    delete navigator.serviceWorker.getRegistration
    if (bookId) await db.books.delete(bookId)
    await db.settings.bulkDelete(keys); await db.settings.bulkPut(saved)
    disposePinia(pinia); setActivePinia(previous)
  }
}

export async function runShareLoanTests() {
  runScheduleTests()
  runRateTests()
  runDateTests()
  await runStoreTests()
  await runReminderTests()
  return [
    'share loan schedule, quarters, fees and cost match the original sheet to the paisa',
    'share loan base, extra and final rates, estimates, Nepali year end dates, alerts and validation',
    'share loan store creates, edits, renews, repays, backs up and deletes without lost updates',
    'share loan reminders appear daily, link to the loan, hide amounts and show the early maturity notice once',
  ]
}
