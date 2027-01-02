// NEPSE charges and profit tax, used only to estimate what selling a holding
// would bring in. Recorded buys and sells always use the total typed by the user.
//
// Checked October 2026 against public broker guides. When a rate changes, this
// is the only place to update.

import { DAYS_IN_YEAR, daysBetween } from "./shareLoan"

// The rate of the matching step applies to the whole trade, not just the part
// above the step.
const COMMISSION_STEPS = [
  { upTo: 50000, percent: 0.36 },
  { upTo: 500000, percent: 0.33 },
  { upTo: 2000000, percent: 0.31 },
  { upTo: 10000000, percent: 0.27 },
  { upTo: Infinity, percent: 0.24 },
]
const MINIMUM_COMMISSION = 10
const SEBON_PERCENT = 0.015
const DP_CHARGE = 25

// Tax on profit for individuals, from 22 September 2026.
const TAX_PERCENT = { short: 5, long: 3.75 }

export function sellingCharges(gross) {
  if (!(gross > 0)) return 0
  const { percent } = COMMISSION_STEPS.find((step) => gross <= step.upTo)
  return Math.max(MINIMUM_COMMISSION, (gross * percent) / 100) + (gross * SEBON_PERCENT) / 100 + DP_CHARGE
}

// `lots` are the parts of the holding with the date each was bought.
export function profitTax(profit, lots, today) {
  const quantity = lots.reduce((total, lot) => total + lot.quantity, 0)
  if (profit <= 0 || !quantity) return 0
  const long = lots
    .filter((lot) => daysBetween(lot.date, today) > DAYS_IN_YEAR)
    .reduce((total, lot) => total + lot.quantity, 0)
  return (profit * (long * TAX_PERCENT.long + (quantity - long) * TAX_PERCENT.short)) / quantity / 100
}

// What would reach the account after charges and tax.
export function estimateSale({ price, quantity, cost, lots, today }) {
  const gross = price * quantity
  const charges = sellingCharges(gross)
  const tax = profitTax(gross - charges - cost, lots, today)
  return { gross, charges, tax, net: Math.max(0, gross - charges - tax) }
}

// The lowest price, to the paisa, at which selling everything returns its cost.
// No tax is due at that point because there is no profit. The amount received
// only ever rises with the price, so halving the range finds it.
export function breakEvenPrice(cost, quantity) {
  if (!(quantity > 0)) return 0
  const covers = (gross) => gross - sellingCharges(gross) >= cost
  let low = 0
  let high = cost * 1.01 + 100
  for (let step = 0; step < 60; step += 1) {
    const middle = (low + high) / 2
    if (covers(middle)) high = middle
    else low = middle
  }
  return Math.ceil((high / quantity) * 100 - 1e-6) / 100
}
