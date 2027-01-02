// Shares bought and sold with a share loan: holdings, cash and profit or loss.
//
// Everything here is pure, like shareLoan.js. Amounts on trades are final
// totals: what was really paid or received, with charges already included.

import { adToBs, bsMonthKey } from "./bikramSambat"
import { breakEvenPrice, estimateSale } from "./nepseCharges"
import { formatDateOnly, parseDateOnly } from "./recurrence"
import { buildSchedule, sortTerms, toNumber } from "./shareLoan"

export const TRADE_TYPES = {
  buy: { label: "Buy", symbol: true, quantity: true, amount: true, cash: -1 },
  right: { label: "Right shares", symbol: true, quantity: true, amount: true, cash: -1 },
  sell: { label: "Sell", symbol: true, quantity: true, amount: true, cash: 1 },
  bonus: { label: "Bonus shares", symbol: true, quantity: true, amount: false, cash: 0 },
  dividend: { label: "Cash dividend", symbol: true, quantity: false, amount: true, cash: 1 },
  deposit: { label: "Put money in", symbol: false, quantity: false, amount: true, cash: 1 },
  withdraw: { label: "Take money out", symbol: false, quantity: false, amount: true, cash: -1 },
}

const SYMBOL = /^[A-Z0-9][A-Z0-9./%-]{0,19}$/
const sum = (rows, read) => rows.reduce((total, row) => total + read(row), 0)

export function cleanSymbol(value) {
  return String(value || "").trim().toUpperCase()
}

// A few companies to offer while a symbol is typed: with nothing typed, the ones
// traded most recently; otherwise names that start with it, then ones that
// contain it. Nothing is offered once the symbol is complete.
export function suggestSymbols(typed, trades, listed, limit = 6) {
  const traded = [...new Set(sortTrades(trades).reverse().map((trade) => trade.symbol).filter(Boolean))]
  if (!typed) return traded.slice(0, limit)
  const all = [...new Set([...traded, ...listed])].filter((symbol) => symbol.includes(typed))
  const starts = all.filter((symbol) => symbol.startsWith(typed))
  if (starts.length === 1 && starts[0] === typed) return []
  return [...starts, ...all.filter((symbol) => !symbol.startsWith(typed))].filter((symbol) => symbol !== typed).slice(0, limit)
}

// Oldest first. On the same day shares arrive before they leave, and entries
// otherwise keep the order they were recorded in.
export function sortTrades(trades = []) {
  return [...trades].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.type === "sell" ? 1 : 0) - (b.type === "sell" ? 1 : 0),
  )
}

// Takes the sold quantity from the oldest lots first. Only the holding period
// for tax uses lots; cost always uses the average.
function takeFromLots(lots, quantity) {
  let left = quantity
  const kept = []
  for (const lot of lots) {
    const taken = Math.min(lot.quantity, left)
    left -= taken
    if (lot.quantity > taken) kept.push({ ...lot, quantity: lot.quantity - taken })
  }
  return kept
}

function takeOldest(lots, quantity) {
  let left = quantity
  return lots.flatMap((lot) => {
    const taken = Math.min(lot.quantity, left)
    left -= taken
    return taken ? [{ ...lot, quantity: taken }] : []
  })
}

// Replays every trade once. `problem` is the first sale of more shares than
// were held that day.
export function replayTrades(trades) {
  const positions = new Map()
  const sales = []
  let problem = ""

  for (const trade of sortTrades(trades)) {
    const { type, symbol, quantity = 0, amount = 0 } = trade
    if (!TRADE_TYPES[type]?.symbol) continue
    const position = positions.get(symbol) || { symbol, quantity: 0, cost: 0, lots: [], sold: 0, dividends: 0 }
    const known = positions.has(symbol)
    positions.set(symbol, position)

    if (type === "sell") {
      if (quantity > position.quantity) {
        problem ||= `On ${formatDateOnly(trade.date)} you held ${position.quantity} ${symbol}, so you can't sell ${quantity} that day.`
        continue
      }
      // Selling everything removes the whole cost, with no rounding left behind.
      const cost = quantity === position.quantity ? position.cost : (position.cost * quantity) / position.quantity
      position.quantity -= quantity
      position.cost -= cost
      position.lots = takeFromLots(position.lots, quantity)
      position.sold += amount - cost
      sales.push({ ...trade, cost, profit: amount - cost })
      continue
    }
    if (type === "bonus" || type === "dividend") {
      if (!known) problem ||= `Record buying ${symbol} before its ${type === "bonus" ? "bonus shares" : "dividend"} on ${formatDateOnly(trade.date)}.`
    }
    if (type === "dividend") {
      position.dividends += amount
      continue
    }
    position.quantity += quantity
    position.cost += amount
    position.lots = [...position.lots, { date: trade.date, quantity }]
  }

  return { positions: [...positions.values()], sales, problem }
}

// The newer price wins. On the same date the one typed by hand does.
export function latestPrice(symbol, manual = {}, market = {}) {
  const typed = manual?.[symbol]
  const fetched = market?.[symbol]
  if (typed && (!fetched || typed.date >= fetched.date)) return { ...typed, manual: true }
  return fetched ? { ...fetched, manual: false } : null
}

export function buildHoldings(loan, market, today) {
  const { positions } = replayTrades(loan.trades)
  return positions
    .filter((position) => position.quantity > 0)
    .map((position) => {
      const { symbol, quantity, cost, lots } = position
      const price = latestPrice(symbol, loan.prices, market)
      const sale = price ? estimateSale({ price: price.price, quantity, cost, lots, today }) : null
      // Without a price a holding counts at cost, so it adds no profit or loss.
      const value = sale ? sale.net : cost
      const profit = value - cost
      return {
        ...position,
        average: cost / quantity,
        price,
        sale,
        value,
        profit,
        percent: cost > 0 ? (profit / cost) * 100 : null,
        breakEven: breakEvenPrice(cost, quantity),
      }
    })
    .sort((a, b) => b.value - a.value)
}

// The loan year an entry belongs to. Entries made between two terms, or after
// the last one, stay with the term before them.
function termAt(terms, date) {
  return terms.findLast((term) => term.start_date <= date) || terms[0]
}

const startedTerms = (loan, today) => sortTerms(loan.terms).filter((term) => term.start_date <= today)

// Interest counts when it is charged, not when it is paid, so what is owed up
// to today is already part of the profit or loss.
function termCosts(term, today) {
  const { totals } = buildSchedule(term, today)
  return {
    interestPaid: totals.interestPaid,
    interestOwed: totals.unpaidAccrued,
    interest: totals.interestPaid + totals.unpaidAccrued,
    fees: totals.feesPaid,
    fullCost: totals.costTotal,
  }
}

// Finished profit: everything except shares still held. Pass a term id for one
// loan year.
export function finishedProfit(loan, today, termId = "") {
  const terms = sortTerms(loan.terms)
  const inScope = (date) => !termId || termAt(terms, date).id === termId
  const sales = sum(replayTrades(loan.trades).sales.filter((sale) => inScope(sale.date)), (sale) => sale.profit)
  const dividends = sum(
    (loan.trades || []).filter((trade) => trade.type === "dividend" && inScope(trade.date)),
    (trade) => trade.amount,
  )
  const costs = startedTerms(loan, today).filter((term) => !termId || term.id === termId).map((term) => termCosts(term, today))
  const interest = sum(costs, (cost) => cost.interest)
  const fees = sum(costs, (cost) => cost.fees)
  return { sales, dividends, interest, fees, net: sales + dividends - interest - fees }
}

// The position if every share were sold and the loan repaid today.
export function buildResult(loan, market, today) {
  const holdings = buildHoldings(loan, market, today)
  const trades = loan.trades || []
  const amountOf = (type) => sum(trades.filter((trade) => trade.type === type), (trade) => trade.amount)

  let balance = sum(trades, (trade) => (TRADE_TYPES[trade.type]?.cash || 0) * (trade.amount || 0))
  let loanOwed = 0
  let interestOwed = 0
  let costSoFar = 0
  let fullCost = 0
  for (const term of startedTerms(loan, today)) {
    const costs = termCosts(term, today)
    // A renewal replaces the earlier loan, so only the difference is new cash.
    balance += term.amount - loanOwed - costs.interestPaid - costs.fees
    loanOwed = term.amount
    if (term.repaid_on && term.repaid_on <= today) {
      balance -= loanOwed
      loanOwed = 0
    }
    interestOwed += costs.interestOwed
    costSoFar += costs.interest + costs.fees
    fullCost += costs.fullCost
  }

  const shareValue = sum(holdings, (holding) => holding.value)
  const moneyIn = amountOf("deposit")
  const moneyOut = amountOf("withdraw")
  const remaining = balance + shareValue - loanOwed - interestOwed
  // Your own money going in or out is not profit or loss.
  const result = remaining - moneyIn + moneyOut

  return {
    holdings,
    cash: Math.max(0, balance),
    ownPocket: Math.max(0, -balance),
    balance,
    shareValue,
    loanOwed,
    interestOwed,
    moneyIn,
    moneyOut,
    remaining,
    result,
    unrealized: sum(holdings, (holding) => holding.profit),
    missingPrices: holdings.filter((holding) => !holding.price).map((holding) => holding.symbol),
    neededNow: Math.max(0, -result),
    neededByEnd: Math.max(0, fullCost - costSoFar - result),
  }
}

// Sales profit and dividends minus interest and fees for each Nepali month, from
// the first entry to the last. The rows add up to finishedProfit().
export function monthlyProfit(loan, today, termId = "") {
  const terms = sortTerms(loan.terms)
  const inScope = (date) => !termId || termAt(terms, date).id === termId
  const rows = new Map()
  const add = (key, field, value) => {
    if (!value) return
    const row = rows.get(key) || { key, sales: 0, dividends: 0, interest: 0, fees: 0 }
    row[field] += value
    rows.set(key, row)
  }
  const monthOf = (date) => bsMonthKey(adToBs(parseDateOnly(date)))

  for (const sale of replayTrades(loan.trades).sales) if (inScope(sale.date)) add(monthOf(sale.date), "sales", sale.profit)
  for (const trade of loan.trades || []) {
    if (trade.type === "dividend" && inScope(trade.date)) add(monthOf(trade.date), "dividends", trade.amount)
  }
  for (const term of startedTerms(loan, today)) {
    if (termId && term.id !== termId) continue
    for (const quarter of buildSchedule(term, today).quarters) {
      for (const month of quarter.months) {
        // A paid quarter is spread over its months, in step with each month's interest.
        const interest = quarter.payment ? (quarter.payment.amount * month.total) / quarter.total : month.accrued
        add(month.key, "interest", interest)
      }
    }
    for (const fee of term.fees) if (fee.date <= today) add(monthOf(fee.date), "fees", fee.amount)
  }

  const keys = [...rows.keys()].sort()
  if (!keys.length) return []
  const filled = []
  for (let key = keys[0]; key <= keys.at(-1); key = nextMonth(key)) {
    const row = rows.get(key) || { key, sales: 0, dividends: 0, interest: 0, fees: 0 }
    filled.push({ ...row, net: row.sales + row.dividends - row.interest - row.fees })
  }
  return filled
}

function nextMonth(key) {
  const [year, month] = key.split("-").map(Number)
  return bsMonthKey(month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 })
}

// What an entry being typed would do, before it is saved.
export function previewTrade(loan, trade, market, today) {
  const others = (loan.trades || []).filter((item) => item.id !== trade.id)
  const symbol = cleanSymbol(trade.symbol)
  const quantity = toNumber(trade.quantity)
  const amount = toNumber(trade.amount)
  const held = replayTrades(others.filter((item) => item.date <= trade.date)).positions.find((item) => item.symbol === symbol)
  const available = held?.quantity || 0
  const cash = (TRADE_TYPES[trade.type]?.cash || 0) * (amount > 0 ? amount : 0)
  const preview = {
    available,
    balance: buildResult({ ...loan, trades: others }, market, today).balance + cash,
    perShare: quantity > 0 && amount > 0 ? amount / quantity : null,
    profit: null,
    estimate: null,
  }
  if (trade.type === "sell" && quantity > 0 && quantity <= available) {
    const cost = (held.cost * quantity) / available
    if (amount > 0) preview.profit = amount - cost
    // Today's price says nothing about a sale made earlier.
    const price = latestPrice(symbol, loan.prices, market)
    const sold = takeOldest(held.lots, quantity)
    if (price && trade.date === today) {
      preview.estimate = { price: price.price, net: estimateSale({ price: price.price, quantity, cost, lots: sold, today }).net }
    }
  }
  return preview
}

// Checks the whole history against the loan, for changes to the loan itself.
export function validateTrades(loan) {
  const trades = sortTrades(loan.trades)
  const start = sortTerms(loan.terms)[0].start_date
  if (trades.length && trades[0].date < start) {
    return `There is a share entry on ${formatDateOnly(trades[0].date)}, before the loan starts on ${formatDateOnly(start)}.`
  }
  return replayTrades(trades).problem
}

// Returns the first problem with one entry as a message for the user, or "".
export function validateTrade(trade, today) {
  const type = TRADE_TYPES[trade.type]
  if (!type) return "Choose what you want to record."
  if (type.symbol && !trade.symbol) return "Enter the stock symbol."
  if (type.symbol && !SYMBOL.test(trade.symbol)) return "Enter a valid stock symbol, such as NABIL."
  if (type.quantity && !(Number.isSafeInteger(toNumber(trade.quantity)) && toNumber(trade.quantity) > 0)) {
    return "Enter the number of shares as a whole number above 0."
  }
  if (type.amount && !(toNumber(trade.amount) > 0)) return "Enter an amount above 0."
  if (!trade.date) return "Choose the date."
  if (trade.date > today) return "The date can't be in the future."
  return ""
}
