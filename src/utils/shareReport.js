// Share figures for a loan's CSV and PDF. They cover the whole loan, because
// shares and cash carry on across renewals.

import { toCsv } from "./csvExport"
import { adDate, bsDate, loanMoney, profitWord, signedMoney } from "./loanFormat"
import { monthLabel } from "./shareLoan"
import { TRADE_TYPES, buildResult, finishedProfit, monthlyProfit, replayTrades, sortTrades } from "./shareTrades"

const money = (value) => (Math.round(value * 100) / 100 || 0).toFixed(2)
const right = (label, width) => ({ label, width, align: "right" })

function collect(loan, prices, today) {
  const { sales } = replayTrades(loan.trades)
  return {
    result: buildResult(loan, prices, today),
    finished: finishedProfit(loan, today),
    months: monthlyProfit(loan, today),
    trades: sortTrades(loan.trades),
    profits: new Map(sales.map((sale) => [sale.id, sale.profit])),
  }
}

// The same lines in both files. Together they add up to the result.
function resultRows({ result, finished }) {
  return [
    ["Profit from sales", finished.sales],
    ["Dividends", finished.dividends],
    ["Profit or loss on shares held, after estimated selling costs", result.unrealized],
    ["Interest so far", -finished.interest],
    ["Fees", -finished.fees],
  ]
}

function cashRows({ result }) {
  return [
    ["Cash left", result.cash],
    ["Value of shares held, after estimated selling costs", result.shareValue],
    ["Loan to repay", result.loanOwed],
    ["Interest owed so far", result.interestOwed],
    ["Paid from your own pocket", result.ownPocket],
    ["Money put in", result.moneyIn],
    ["Money taken out", result.moneyOut],
  ]
}

export function shareCsvTables(loan, prices, today) {
  if (!loan.trades?.length) return []
  const data = collect(loan, prices, today)
  return [
    toCsv(["Shares, whole loan", "Amount"], [
      ...resultRows(data).map(([label, value]) => [label, money(value)]),
      ["Result if closed today", money(data.result.result)],
      ...cashRows(data).map(([label, value]) => [label, money(value)]),
    ]),
    toCsv(
      ["Company held", "Shares", "Total cost", "Average cost", "Latest price", "Price date", "Value after selling costs", "Profit or loss", "Break-even price"],
      data.result.holdings.map((holding) => [
        holding.symbol, holding.quantity, money(holding.cost), money(holding.average), holding.price ? money(holding.price.price) : "",
        holding.price?.date, money(holding.value), money(holding.profit), money(holding.breakEven),
      ]),
    ),
    toCsv(
      ["Entry", "Date", "Company", "Shares", "Amount", "Profit or loss"],
      data.trades.map((trade) => [
        TRADE_TYPES[trade.type].label, trade.date, trade.symbol, trade.quantity, trade.amount === undefined ? "" : money(trade.amount),
        data.profits.has(trade.id) ? money(data.profits.get(trade.id)) : "",
      ]),
    ),
    toCsv(
      ["Profit by month", "Sales", "Dividends", "Interest", "Fees", "Profit or loss"],
      data.months.map((row) => [
        monthLabel(row.key), money(row.sales), money(row.dividends), money(row.interest), money(row.fees), money(row.net),
      ]),
    ),
  ]
}

export function sharePdfSections(loan, prices, today) {
  if (!loan.trades?.length) return []
  const data = collect(loan, prices, today)
  const { result } = data
  return [
    {
      title: `Profit or loss, whole loan, if closed on ${adDate(today)}`,
      columns: [{ label: "Item", width: 385 }, right("Amount", 130)],
      rows: [
        ...resultRows(data).map(([label, value]) => ({ cells: [label, signedMoney(value)] })),
        { bold: true, cells: [profitWord(result.result), signedMoney(result.result)] },
      ],
    },
    {
      title: "Where the money is",
      columns: [{ label: "Item", width: 385 }, right("Amount", 130)],
      rows: cashRows(data).filter(([, value], index) => index < 4 || value).map(([label, value]) => ({ cells: [label, loanMoney(value)] })),
    },
    ...(result.holdings.length
      ? [
          {
            title: "Shares held",
            columns: [{ label: "Company", width: 85 }, right("Shares", 60), right("Average cost", 85), right("Price", 75), right("Value", 105), right("Profit or loss", 105)],
            rows: result.holdings.map((holding) => ({
              cells: [
                holding.symbol, String(holding.quantity), loanMoney(holding.average), holding.price ? loanMoney(holding.price.price) : "No price",
                loanMoney(holding.value), signedMoney(holding.profit),
              ],
            })),
          },
        ]
      : []),
    {
      title: "Share history",
      columns: [{ label: "Date", width: 105 }, { label: "Entry", width: 95 }, { label: "Company", width: 75 }, right("Shares", 55), right("Amount", 95), right("Profit or loss", 90)],
      rows: data.trades.map((trade) => ({
        cells: [
          bsDate(trade.date), TRADE_TYPES[trade.type].label, trade.symbol || "", trade.quantity ? String(trade.quantity) : "",
          trade.amount === undefined ? "" : loanMoney(trade.amount), data.profits.has(trade.id) ? signedMoney(data.profits.get(trade.id)) : "",
        ],
      })),
    },
  ]
}
