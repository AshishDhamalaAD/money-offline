import { createPinia, disposePinia, getActivePinia, setActivePinia } from 'pinia'
import { SOURCES, loadPrices, parsePrices } from '/api/_parsePrices.js'
import { useDatabaseExport } from '/src/composables/useDatabaseExport.js'
import { useLoanExport } from '/src/composables/useLoanExport.js'
import { useSharePrices } from '/src/composables/useSharePrices.js'
import { db } from '/src/db/dexie.js'
import { useBookStore } from '/src/store/bookStore.js'
import { useLoanStore } from '/src/store/loanStore.js'
import { useShareTradeStore } from '/src/store/shareTradeStore.js'
import { breakEvenPrice, estimateSale, profitTax, sellingCharges } from '/src/utils/nepseCharges.js'
import { addDays } from '/src/utils/shareLoan.js'
import { todayDateOnly } from '/src/utils/recurrence.js'
import {
  buildHoldings, buildResult, finishedProfit, latestPrice, monthlyProfit, previewTrade, replayTrades, suggestSymbols, validateTrade, validateTrades,
} from '/src/utils/shareTrades.js'
import { createApp, h, nextTick, ref } from 'vue'
import DualDateInput from '/src/components/common/DualDateInput.vue'
import { useLoanForm } from '/src/composables/useLoanForm.js'
import { sheetTerm } from './share-loan.js'

function check(value, message) { if (!value) throw new Error(message) }
function equal(actual, expected, message) { check(actual === expected, `${message}: expected ${expected}, got ${actual}`) }
const money = value => (Math.round(value * 100) / 100 || 0).toFixed(2)
async function rejects(action, text) {
  try { await action() } catch (error) { check(error.message.includes(text), `Unexpected error: ${error.message}`); return }
  throw new Error(`Expected an error containing "${text}"`)
}

const TODAY = '2026-12-31'
const trade = (id, type, date, symbol, quantity, amount) => ({ id, type, date, ...(symbol ? { symbol } : {}), ...(quantity ? { quantity } : {}), ...(amount ? { amount } : {}) })
const NABIL = { NABIL: { price: 530, date: '2026-12-30' } }
export function sheetTrades() {
  return [
    trade('sell', 'sell', '2026-06-01', 'NABIL', 100, 54000),
    trade('buy', 'buy', '2026-02-01', 'NABIL', 200, 100000),
    trade('dividend', 'dividend', '2026-07-01', 'NABIL', 0, 1000),
  ]
}
const loanWith = (trades, terms = [sheetTerm()], extra = {}) => ({ bank: 'Bank', terms, trades, ...extra })

// Two ways to the same number: what is left after closing everything, and the
// sum of every gain and cost. Months must add up to the finished part too.
function checkTotals(loan, prices, today, name) {
  const result = buildResult(loan, prices, today)
  const finished = finishedProfit(loan, today)
  equal(money(result.result), money(finished.net + result.unrealized), `${name}: both ways of working out the result`)
  equal(money(monthlyProfit(loan, today).reduce((total, row) => total + row.net, 0)), money(finished.net), `${name}: months`)
  const years = loan.terms.reduce((total, term) => total + finishedProfit(loan, today, term.id).net, 0)
  equal(money(years), money(finished.net), `${name}: loan years`)
  for (const term of loan.terms) {
    equal(money(monthlyProfit(loan, today, term.id).reduce((total, row) => total + row.net, 0)), money(finishedProfit(loan, today, term.id).net), `${name}: months of one loan year`)
  }
  equal(money(result.cash - result.ownPocket), money(result.balance), `${name}: cash and own pocket`)
  return result
}

function runChargeTests() {
  const commission = gross => money(sellingCharges(gross) - 25 - gross * 0.00015)
  equal([1000, 2500, 50000, 50001, 500000, 500001, 2000000, 2000001, 10000000, 10000001].map(commission).join(),
    '10.00,10.00,180.00,165.00,1650.00,1550.00,6200.00,5400.00,27000.00,24000.00', 'Commission steps')
  equal(sellingCharges(0), 0, 'No charges on nothing')
  const lot = (date, quantity) => ({ date, quantity })
  equal(money(profitTax(1000, [lot('2026-06-01', 10)], TODAY)), '50.00', 'Tax on shares held up to a year')
  equal(money(profitTax(1000, [lot(addDays(TODAY, -365), 10)], TODAY)), '50.00', 'Exactly 365 days is still short')
  equal(money(profitTax(1000, [lot(addDays(TODAY, -366), 10)], TODAY)), '37.50', 'Tax on shares held over a year')
  equal(money(profitTax(1000, [lot('2025-01-01', 10), lot('2026-06-01', 10)], TODAY)), '43.75', 'Tax on a mix')
  equal(profitTax(-1, [lot('2026-06-01', 10)], TODAY), 0, 'No tax on a loss')
  for (const [cost, quantity] of [[50000, 100], [1000, 10], [49900, 100], [499000, 700], [2000000, 3000], [0, 10]]) {
    const price = breakEvenPrice(cost, quantity)
    const net = value => value * quantity - sellingCharges(value * quantity)
    check(net(price) >= cost - 0.01 && net(price - 0.01) < cost, `Break-even price for ${quantity} shares costing ${cost}: ${price}`)
    equal(estimateSale({ price, quantity, cost, lots: [lot('2026-06-01', quantity)], today: TODAY }).net >= cost - 0.01, true, 'Break-even returns the cost')
  }
}

function runResultTests() {
  const loan = loanWith(sheetTrades())
  const result = checkTotals(loan, NABIL, TODAY, 'Worked example')
  equal(money(result.cash), '422960.51', 'Cash left')
  equal(money(result.shareValue), '52652.54', 'Share value')
  equal(money(result.interestOwed), '7279.32', 'Interest owed')
  equal(money(result.result), '-31666.26', 'Result')
  const finished = finishedProfit(loan, TODAY)
  equal([finished.sales, finished.dividends, finished.interest, finished.fees].map(money).join(), '4000.00,1000.00,35296.31,4022.50', 'Finished parts')
  equal(money(result.neededNow), '31666.26', 'Still needed now')
  check(result.neededByEnd > result.neededNow, 'The full year needs more than so far')
  equal(money(result.neededByEnd - result.neededNow), '1251.92', 'Interest from tomorrow to the end')

  equal(money(checkTotals(loan, {}, TODAY, 'No price').shareValue), '50000.00', 'Without a price a holding counts at cost')
  equal(buildResult(loan, {}, TODAY).missingPrices.join(), 'NABIL', 'Missing price is named')

  const moved = [...sheetTrades(), trade('out', 'withdraw', '2026-08-01', '', 0, 20000), trade('in', 'deposit', '2026-09-01', '', 0, 5000)]
  const shifted = checkTotals(loanWith(moved), NABIL, TODAY, 'Money in and out')
  equal(money(shifted.result), money(result.result), 'Money in and out must not change the result')
  equal(money(shifted.cash), '407960.51', 'Money in and out changes the cash')

  const big = checkTotals(loanWith([trade('a', 'buy', '2026-02-01', 'ADBL', 1000, 600000)]), { ADBL: { price: 600, date: TODAY } }, TODAY, 'Cash shortfall')
  equal(`${money(big.cash)} ${money(big.ownPocket)}`, '0.00 132039.49', 'A shortfall counts as own money')

  const renewal = { ...sheetTerm(), id: 'next', kind: 'renewal', start_date: '2027-01-14', end_date: '2028-01-13', amount: 600000, payments: {}, rates: { '2083-09': { value: 7, typed: 'final' } }, fees: [{ id: 'f', name: 'Fee', date: '2027-01-14', amount: 900 }] }
  const sold = trade('later', 'sell', '2027-02-01', 'NABIL', 50, 30000)
  const two = loanWith([...sheetTrades(), sold], [sheetTerm(), renewal])
  const before = buildResult(loanWith(sheetTrades(), [sheetTerm(), renewal]), NABIL, TODAY)
  equal(money(before.result), money(result.result), 'A prepared renewal must not count before it starts')
  const after = checkTotals(two, NABIL, '2027-03-01', 'Renewal')
  equal(after.loanOwed, 600000, 'Renewed loan replaces the old one')
  equal(money(after.cash), money(422960.51 + 100000 - 900 + 30000), 'Only the difference in the loan is new cash')
  equal(money(finishedProfit(two, '2027-03-01', 'next').sales), '5000.00', 'A sale belongs to its loan year')

  const closed = { ...sheetTerm(), repaid_on: '2027-01-13', payments: { ...sheetTerm().payments, '2083-09': { date: '2027-01-13', amount: 8531.23 } } }
  const repaid = checkTotals(loanWith(sheetTrades(), [closed]), NABIL, '2027-01-20', 'Repaid')
  equal(`${repaid.loanOwed} ${money(repaid.cash)} ${money(repaid.ownPocket)}`, '0 0.00 85570.72', 'Repaying takes the loan out of the cash')
  const again = checkTotals(loanWith(sheetTrades(), [closed, { ...renewal, kind: 'new' }]), NABIL, '2027-01-20', 'New loan after repaying')
  equal(again.loanOwed, 600000, 'A new loan after repaying')
  checkTotals(loanWith([]), {}, TODAY, 'No entries')
}

function runHoldingTests() {
  const trades = [
    trade('1', 'buy', '2026-02-01', 'ADBL', 100, 50000), trade('2', 'buy', '2026-03-01', 'ADBL', 100, 60000),
    trade('3', 'bonus', '2026-04-01', 'ADBL', 20), trade('4', 'right', '2026-05-01', 'ADBL', 80, 8000),
  ]
  const [holding] = buildHoldings(loanWith(trades), {}, TODAY)
  equal(`${holding.quantity} ${holding.cost} ${money(holding.average)}`, '300 118000 393.33', 'Average with bonus and right shares')
  const part = replayTrades([...trades, trade('5', 'sell', '2026-06-01', 'ADBL', 150, 75000)])
  equal(`${money(part.sales[0].profit)} ${part.positions[0].quantity} ${part.positions[0].cost}`, '16000.00 150 59000', 'Selling half')
  equal(part.positions[0].lots.map(lot => `${lot.date}:${lot.quantity}`).join(), '2026-03-01:50,2026-04-01:20,2026-05-01:80', 'Oldest shares leave first')
  const thirds = [trade('1', 'buy', '2026-02-01', 'X', 3, 100), ...['2', '3', '4'].map(id => trade(id, 'sell', `2026-0${id}-02`, 'X', 1, 40))]
  const gone = replayTrades(thirds)
  check(gone.positions[0].quantity === 0 && gone.positions[0].cost === 0 && !buildHoldings(loanWith(thirds), {}, TODAY).length, 'Selling everything must leave nothing behind')
  equal(money(gone.sales.reduce((total, sale) => total + sale.profit, 0)), '20.00', 'Profit of a holding sold in parts')
  check(!replayTrades([trade('s', 'sell', '2026-02-01', 'X', 5, 10), trade('b', 'buy', '2026-02-01', 'X', 5, 10)]).problem, 'Shares bought earlier the same day can be sold')

  const typed = { NABIL: { price: 500, date: '2026-12-30' } }
  check(latestPrice('NABIL', typed, NABIL).price === 500, 'A typed price wins on the same date')
  check(latestPrice('NABIL', typed, { NABIL: { price: 540, date: '2026-12-31' } }).price === 540, 'A newer fetched price wins')
  equal(latestPrice('NONE', typed, NABIL), null, 'Unknown company')

  const listed = ['ADBL', 'NABIL', 'NABILP', 'NBL', 'SNABX', ...Array.from({ length: 300 }, (_, index) => `NX${index}`)]
  const traded = [trade('1', 'buy', '2026-02-01', 'OLD', 1, 1), trade('2', 'buy', '2026-03-01', 'NBL', 1, 1)]
  equal(suggestSymbols('', traded, listed).join(), 'NBL,OLD', 'Nothing typed offers your own companies, latest first')
  equal(suggestSymbols('NAB', traded, listed).join(), 'NABIL,NABILP,SNABX', 'Names starting with the text come first')
  equal(suggestSymbols('N', traded, listed).length, 6, 'Only a few companies may be offered')
  equal(suggestSymbols('NABIL', traded, listed).join(), 'NABILP', 'A complete symbol still offers longer ones')
  equal(suggestSymbols('ADBL', traded, listed).length, 0, 'A complete symbol needs no suggestion')

  const loan = loanWith(sheetTrades())
  const sale = previewTrade(loan, { type: 'sell', symbol: 'nabil', quantity: '50', amount: '27000', date: TODAY }, NABIL, TODAY)
  equal(`${sale.available} ${money(sale.profit)} ${money(sale.balance)}`, '100 2000.00 449960.51', 'Sale preview')
  equal(sale.estimate.price, 530, 'Sale estimate uses the latest price')
  equal(previewTrade(loan, { type: 'sell', symbol: 'NABIL', quantity: 50, amount: '', date: '2026-08-01' }, NABIL, TODAY).estimate, null, 'No estimate for an old sale')
  equal(previewTrade(loan, sheetTrades()[0], NABIL, TODAY).available, 200, 'Editing a sale must not count it twice')
}

function runValidationTests() {
  const base = { type: 'buy', symbol: 'NABIL', quantity: 10, amount: 100, date: '2026-12-01' }
  const problem = changes => validateTrade({ ...base, ...changes }, TODAY)
  equal(problem({}), '', 'Valid buy')
  for (const [changes, text] of [
    [{ symbol: '' }, 'symbol'], [{ symbol: 'NA BIL' }, 'valid stock'], [{ quantity: 1.5 }, 'whole number'], [{ quantity: 0 }, 'whole number'], [{ quantity: '' }, 'whole number'],
    [{ amount: 0 }, 'amount'], [{ amount: '' }, 'amount'], [{ date: '' }, 'date'], [{ date: '2027-01-01' }, 'future'], [{ type: 'other' }, 'Choose'],
  ]) check(problem(changes).includes(text), `Accepted ${JSON.stringify(changes)}: ${problem(changes)}`)
  equal(validateTrades(loanWith(sheetTrades())), '', 'Valid history')
  const oversold = validateTrades(loanWith([...sheetTrades(), trade('x', 'sell', '2026-03-01', 'NABIL', 150, 1)]))
  check(oversold.includes('NABIL') && oversold.includes("can't sell 100"), `An earlier sale must not break a later one: ${oversold}`)
  check(validateTrades(loanWith([trade('x', 'buy', '2026-01-13', 'NABIL', 1, 1)])).includes('before the loan starts'), 'Buy before the loan accepted')
  check(validateTrades(loanWith([trade('x', 'dividend', '2026-03-01', 'NABL', 0, 1)])).includes('Record buying NABL'), 'Dividend for an unknown company accepted')
}

const row = (symbol, price, extra = '') => `<tr><td>1</td><td><a href="#" title="A &amp; B">${symbol}</a></td><td>${price}</td>${extra}</tr>`
const rowsOf = count => Array.from({ length: count }, (_, index) => row(`S${index}`, `1,${100 + index}.50`)).join('')
const sansar = (rows = rowsOf(60)) => `<h5>As of : <span class="text-org">2027-01-01</span></h5><table><thead><tr><th>S.No</th><th>Symbol</th><th class="x">Close</th></tr></thead><tbody>${rows}</tbody></table>`
const mero = `<span>As of 2027/01/02 15:00:00</span><table><tr><th>Other</th></tr></table><table><tr><th>No</th><th><span>Symbol</span></th><th><span>LTP</span></th></tr>${rowsOf(60)}</table>`

async function runPriceTests() {
  const parsed = parsePrices(sansar(rowsOf(60) + row('BAD', '-') + row('ZERO', '0.00')), SOURCES[0])
  check(parsed.date === '2027-01-01' && parsed.prices.S0 === 1100.5 && Object.keys(parsed.prices).length === 60, 'ShareSansar table')
  equal(parsePrices(mero, SOURCES[1]).date, '2027-01-02', 'MeroLagani table')
  await rejects(async () => parsePrices(sansar(rowsOf(5)), SOURCES[0]), 'not found')
  await rejects(async () => parsePrices(sansar().replace('2027-01-01', ''), SOURCES[0]), 'no date')
  const logged = console.error; console.error = () => {}
  const originalFetch = window.fetch
  const online = Object.getOwnPropertyDescriptor(navigator, 'onLine')
  const saved = await db.settings.get('sharePrices')
  const { market, load, update, updateIfOld } = useSharePrices()
  const original = market.value
  try {
    const page = body => new Response(body)
    equal((await loadPrices(async url => url.includes('sansar') ? page('<h1>Blocked</h1>') : page(mero))).source, 'MeroLagani', 'Second site after a broken page')
    equal((await loadPrices(async url => { if (url.includes('sansar')) throw new Error('down'); return page(mero) })).source, 'MeroLagani', 'Second site after an error')
    equal(await loadPrices(async () => new Response('', { status: 403 })), null, 'Both sites refusing')

    let calls = 0
    let answer = () => Response.json({ source: 'ShareSansar', date: '2027-01-01', prices: { NABIL: 530, ADBL: 360.9 } })
    window.fetch = async url => { equal(url, '/api/prices', 'Price address'); calls++; return answer() }
    market.value = { prices: { OLD: { price: 10, date: '2026-12-01' }, ADBL: { price: 1, date: '2026-12-01' } }, date: '', source: '', fetchedAt: 0 }
    await db.settings.delete('sharePrices')
    equal(await update(), '', 'Prices update')
    check(market.value.prices.ADBL.price === 360.9 && market.value.prices.OLD.date === '2026-12-01', 'A company missing from the table keeps its last price')
    equal((await db.settings.get('sharePrices')).value.prices.NABIL.price, 530, 'Prices saved on the device')
    await updateIfOld(); equal(calls, 1, 'Fresh prices must not be fetched again')
    for (const bad of [() => new Response('', { status: 502 }), () => new Response('<!DOCTYPE html>'), () => Response.json({ date: '2027-01-02', prices: { NABIL: -1 } })]) {
      answer = bad
      check((await update()).includes('Could not get') && market.value.prices.NABIL.price === 530, 'A failed update must keep the last prices')
    }
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    check((await update()).includes('offline') && calls === 4, 'Offline must not ask for prices')
    await load()
  } finally {
    console.error = logged; window.fetch = originalFetch; market.value = original
    if (online) Object.defineProperty(navigator, 'onLine', online); else delete navigator.onLine
    if (saved) await db.settings.put(saved); else await db.settings.delete('sharePrices')
  }
}

async function runStoreTests() {
  const previous = getActivePinia()
  const pinia = createPinia(); setActivePinia(pinia)
  const loans = useLoanStore()
  const shares = useShareTradeStore()
  let bookId
  try {
    const { id: sheetId, ...term } = sheetTerm()
    bookId = await loans.createLoan({ name: 'Trading loan', bank: 'Bank', term })
    const read = async () => (await db.books.get(bookId)).loan
    const day = todayDateOnly() < '2026-06-01' ? todayDateOnly() : '2026-06-01'
    const buyId = await shares.saveTrade(bookId, { type: 'buy', symbol: ' nabil ', quantity: '200', amount: '100000', date: '2026-02-01' })
    equal(JSON.stringify((await read()).trades[0]), JSON.stringify({ id: buyId, type: 'buy', date: '2026-02-01', symbol: 'NABIL', quantity: 200, amount: 100000 }), 'Entry saved as clean values')
    await Promise.all([
      shares.saveTrade(bookId, { type: 'sell', symbol: 'NABIL', quantity: 150, amount: 80000, date: day }),
      shares.saveTrade(bookId, { type: 'withdraw', symbol: 'ignored', quantity: 3, amount: 500, date: day }),
      shares.setPrice(bookId, 'NABIL', '530.5'),
    ])
    const loan = await read()
    check(loan.trades.length === 3 && loan.prices.NABIL.price === 530.5, 'Simultaneous entries overwrote each other')
    check(!('symbol' in loan.trades.find(item => item.type === 'withdraw')), 'Money out must not keep a company')
    await rejects(() => shares.saveTrade(bookId, { type: 'sell', symbol: 'NABIL', quantity: 51, amount: 1, date: day }), 'you held 50 NABIL')
    await rejects(() => shares.saveTrade(bookId, { ...loan.trades[0], quantity: 100 }), "can't sell 150")
    await rejects(() => shares.deleteTrade(bookId, buyId), "can't sell 150")
    await rejects(() => shares.setPrice(bookId, 'NABIL', '-1'), 'above 0')
    await rejects(() => loans.updateTerm(bookId, loan.terms[0].id, { start_date: '2026-02-12', payments: {}, rates: { '2082-10': { value: 7, typed: 'final' } } }, { name: 'X', bank: 'X' }), 'before the loan starts')
    await loans.setRate(bookId, loan.terms[0].id, '2083-09', { value: 5, typed: 'base' })
    await shares.setPrice(bookId, 'NABIL', '')
    check((await read()).trades.length === 3 && !(await read()).prices.NABIL, 'Loan edits must keep the share entries')
    equal((await useDatabaseExport().getDatabaseDump()).data.books.find(book => book.id === bookId).loan.trades.length, 3, 'Backup is missing the share entries')

    const { buildCsvFile, buildPdfFile } = useLoanExport()
    const book = await db.books.get(bookId)
    const csv = await (await buildCsvFile(book, book.loan.terms[0], TODAY)).text()
    for (const text of ['Result if closed today', 'Company held', 'NABIL,50,25000.00', 'Sell', 'Profit by month']) check(csv.includes(text), `CSV is missing ${text}`)
    check((await buildPdfFile(book, book.loan.terms[0], TODAY)).size > 1000, 'PDF was not created')
    await shares.deleteTrade(bookId, (await read()).trades.find(item => item.type === 'sell').id)
    await shares.deleteTrade(bookId, buyId)
    equal((await read()).trades.length, 1, 'Entries were not deleted')
    await useBookStore().deleteBook(bookId)
    bookId = null
  } finally {
    if (bookId) await db.books.delete(bookId)
    await db.sync_tombstones.where('table').equals('books').delete()
    disposePinia(pinia); setActivePinia(previous)
  }
}

async function runDateTests() {
  const date = ref('2027-01-02')
  const host = document.createElement('div'); document.body.appendChild(host)
  const app = createApp({ render: () => h(DualDateInput, { modelValue: date.value, 'onUpdate:modelValue': value => { date.value = value } }) })
  app.mount(host)
  const english = host.querySelector('input[type="date"]')
  const nepali = part => host.querySelector(`[aria-label="Nepali ${part}"]`)
  const shown = () => ['year', 'month', 'day'].map(part => nepali(part).value).join('-')
  const enter = async (field, value, event) => { field.value = value; field.dispatchEvent(new Event(event, { bubbles: true })); await nextTick() }
  try {
    equal(`${english.value} ${shown()}`, '2027-01-02 2083-9-18', 'Both calendars show the starting day')
    await enter(english, '2026-02-01', 'input')
    equal(`${date.value} ${shown()}`, '2026-02-01 2082-10-18', 'English date fills in the Nepali one')
    await enter(nepali('month'), '12', 'change'); await enter(nepali('day'), '30', 'change')
    equal(`${date.value} ${english.value} ${shown()}`, '2026-04-13 2026-04-13 2082-12-30', 'Nepali date fills in the English one')
    await enter(english, '0002-04-13', 'input')
    equal(`${date.value}|${english.value}|${shown()}`, '|0002-04-13|2082-12-30', 'A half-typed year must not be saved or jump the Nepali date')
    await enter(english, '2026-04-14', 'input')
    equal(`${date.value} ${shown()}`, '2026-04-14 2083-1-1', 'Finishing the year converts again')
    await enter(english, '', 'input')
    equal(date.value, '', 'An empty date must not be saved')
    await enter(nepali('day'), '2', 'change')
    equal(`${date.value} ${english.value}`, '2026-04-15 2026-04-15', 'Picking a Nepali day fills an empty English date')
  } finally {
    app.unmount(); host.remove()
  }
}

async function runLoanFormDateTests() {
  const { form, schedule, rateMonths, problem } = useLoanForm(ref(TODAY))
  Object.assign(form.value, { name: 'Loan', amount: 500000, extra_rate: 2, start_date: '2026-01-14' })
  await nextTick()
  equal(`${form.value.end_date} ${form.value.fees[0].date} ${schedule.value.months.length}`, '2027-01-13 2026-01-14 13', 'Start date fills in the end and fee dates')
  form.value.rates['2082-09'] = { value: 7, typed: 'final' }
  const months = rateMonths.value.length
  form.value.start_date = ''; await nextTick()
  equal(`${form.value.end_date} ${form.value.fees[0].date} ${schedule.value.months.length} ${rateMonths.value.length}`, `2027-01-13 2026-01-14 13 ${months}`, 'A half-typed start date must not clear the form')
  check(problem.value.includes('start and end dates'), `Saving must ask for the date: ${problem.value}`)
  form.value.start_date = '2026-02-13'; await nextTick()
  equal(form.value.end_date, '2027-02-12', 'Finishing the start date moves the end date again')
  form.value.end_date = ''; await nextTick()
  check(schedule.value.months.length > 0 && problem.value.includes('start and end dates'), 'A half-typed end date must not clear the form or be saved')
}

export async function runShareTradeTests() {
  await runLoanFormDateTests()
  await runDateTests()
  runChargeTests()
  runResultTests()
  runHoldingTests()
  runValidationTests()
  await runPriceTests()
  await runStoreTests()
  return [
    'share result agrees both ways through renewals, repayment, own money and shortfalls, and months add up',
    'share average cost, bonus, right shares, selling charges, profit tax and break-even price',
    'share entries reject bad values, overselling and dates before the loan',
    'share prices read both sites, fall back, keep the last prices on failure and stay on the device',
    'loan and share dates convert between the English and Nepali calendars both ways without clearing the form',
    'share entries save, edit, delete, back up and export without lost updates',
  ]
}
