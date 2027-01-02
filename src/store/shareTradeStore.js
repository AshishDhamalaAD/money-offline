import { defineStore } from 'pinia'

import { loanError, useLoanStore } from '@/store/loanStore'
import { roundAmount } from '@/utils/dateUtils'
import { todayDateOnly } from '@/utils/recurrence'
import { toNumber } from '@/utils/shareLoan'
import { TRADE_TYPES, cleanSymbol, validateTrade, validateTrades } from '@/utils/shareTrades'

// Keeps only the fields that belong to the type, as numbers.
function cleanTrade(trade) {
    const type = TRADE_TYPES[trade.type] || {}
    return {
        id: trade.id || crypto.randomUUID(),
        type: trade.type,
        date: trade.date,
        ...(type.symbol ? { symbol: cleanSymbol(trade.symbol) } : {}),
        ...(type.quantity ? { quantity: toNumber(trade.quantity) } : {}),
        ...(type.amount ? { amount: roundAmount(trade.amount) } : {}),
    }
}

function assertHistory(loan) {
    const problem = validateTrades(loan)
    if (problem) throw loanError(problem)
}

// Share trades live inside the loan on its book record, like its terms.
export const useShareTradeStore = defineStore('shareTrade', () => {
    const { changeLoan } = useLoanStore()

    async function saveTrade(bookId, trade) {
        const saved = cleanTrade(trade)
        const problem = validateTrade(saved, todayDateOnly())
        if (problem) throw loanError(problem)
        await changeLoan(bookId, loan => {
            const trades = loan.trades || []
            const exists = trades.some(item => item.id === saved.id)
            if (trade.id && !exists) throw loanError('This entry is no longer available')
            loan.trades = exists ? trades.map(item => item.id === saved.id ? saved : item) : [...trades, saved]
            assertHistory(loan)
        })
        return saved.id
    }

    function deleteTrade(bookId, tradeId) {
        return changeLoan(bookId, loan => {
            loan.trades = (loan.trades || []).filter(trade => trade.id !== tradeId)
            assertHistory(loan)
        })
    }

    // An empty price removes the one typed by hand, so the fetched one is used.
    async function setPrice(bookId, symbol, price, date = todayDateOnly()) {
        const removing = price === '' || price === null
        if (!removing && !(toNumber(price) > 0)) throw loanError('Enter a price above 0.')
        await changeLoan(bookId, loan => {
            const { [symbol]: previous, ...prices } = loan.prices || {}
            loan.prices = removing ? prices : { ...prices, [symbol]: { price: toNumber(price), date } }
        })
    }

    return { saveTrade, deleteTrade, setPrice }
})
