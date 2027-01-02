import { defineStore } from 'pinia'

import { db } from '@/db/dexie'
import { addRow, ledgerWrite, updateRow } from '@/db/firebase/local'
import { formatDateTimeForDB, roundAmount } from '@/utils/dateUtils'
import { SHARE_LOAN, isLoanBook, sortTerms, toNumber, validateTerm } from '@/utils/shareLoan'
import { validateTrades } from '@/utils/shareTrades'

// IndexedDB cannot clone Vue proxies, including nested rates and payments.
function toPlain(value) {
    return JSON.parse(JSON.stringify(value))
}

// Form fields arrive as text. Store numbers only, and drop months left empty.
function cleanTerm(term) {
    const plain = toPlain(term)
    const rates = Object.entries(plain.rates || {}).filter(([, entry]) => Number.isFinite(toNumber(entry?.value)))
    return {
        ...plain,
        amount: roundAmount(plain.amount),
        management_fee_percent: toNumber(plain.management_fee_percent),
        extra_rate: toNumber(plain.extra_rate),
        rates: Object.fromEntries(rates.map(([key, entry]) => [
            key, { value: toNumber(entry.value), typed: entry.typed === 'base' ? 'base' : 'final' },
        ])),
        fees: (plain.fees || []).map(fee => ({ ...fee, amount: roundAmount(fee.amount) })),
        payments: Object.fromEntries(Object.entries(plain.payments || {}).map(([key, payment]) => [
            key, { date: payment.date, amount: roundAmount(payment.amount) },
        ])),
        repaid_on: plain.repaid_on || null,
    }
}

function assertValid(term, loan) {
    const problem = validateTerm(term, loan)
    if (problem) throw loanError(problem)
}

// Moving or removing a term must not leave share entries before the loan.
function assertTradesFit(loan) {
    const problem = loan.trades?.length ? validateTrades(loan) : ''
    if (problem) throw loanError(problem)
}

// Messages written for the user. Screens show these as they are.
export function loanError(message) {
    return Object.assign(new Error(message), { name: 'LoanError' })
}

// The whole loan lives on its book record, so it syncs, backs up, restores and
// deletes with the book and needs no table of its own.
export const useLoanStore = defineStore('loan', () => {
    async function createLoan({ name, bank, term }) {
        const first = cleanTerm({ ...term, id: crypto.randomUUID() })
        assertValid(first)
        return addRow('books', {
            name: name.trim(),
            type: SHARE_LOAN,
            loan: { bank: bank.trim(), terms: [first] },
            created_at: formatDateTimeForDB(),
            updated_at: formatDateTimeForDB(),
            sync_status: 'pending'
        })
    }

    // Reads the saved loan inside the write transaction, so two quick edits
    // build on each other instead of the second one undoing the first.
    async function changeLoan(bookId, change, updates = {}) {
        return ledgerWrite(async () => {
            const book = await db.books.get(bookId)
            if (!isLoanBook(book)) throw loanError('This loan is no longer available')
            const loan = toPlain(book.loan)
            change(loan)
            loan.terms = sortTerms(loan.terms)
            await updateRow('books', bookId, {
                ...updates,
                loan,
                updated_at: formatDateTimeForDB(),
                sync_status: 'pending'
            })
        })
    }

    function changeTerm(bookId, termId, change, updates) {
        return changeLoan(bookId, loan => {
            const index = loan.terms.findIndex(term => term.id === termId)
            if (index < 0) throw loanError('This loan term is no longer available')
            const next = cleanTerm(change(loan.terms[index], loan))
            assertValid(next, loan)
            const moved = next.start_date !== loan.terms[index].start_date
            loan.terms[index] = next
            if (moved) assertTradesFit(loan)
        }, updates)
    }

    async function addTerm(bookId, term, { name, bank }) {
        const added = cleanTerm({ ...term, id: crypto.randomUUID() })
        await changeLoan(bookId, loan => {
            assertValid(added, loan)
            loan.bank = bank.trim()
            loan.terms.push(added)
        }, { name: name.trim() })
        return added.id
    }

    function updateTerm(bookId, termId, updates, { name, bank }) {
        return changeTerm(bookId, termId, (term, loan) => {
            loan.bank = bank.trim()
            return { ...term, ...toPlain(updates), id: term.id }
        }, { name: name.trim() })
    }

    function deleteTerm(bookId, termId) {
        return changeLoan(bookId, loan => {
            if (loan.terms.length < 2) throw loanError('A loan needs at least one term')
            loan.terms = loan.terms.filter(term => term.id !== termId)
            assertTradesFit(loan)
        })
    }

    function setRate(bookId, termId, monthKey, entry) {
        return changeTerm(bookId, termId, term => ({ ...term, rates: { ...term.rates, [monthKey]: entry } }))
    }

    function savePayment(bookId, termId, quarterKey, payment) {
        return changeTerm(bookId, termId, term => ({ ...term, payments: { ...term.payments, [quarterKey]: payment } }))
    }

    function removePayment(bookId, termId, quarterKey) {
        return changeTerm(bookId, termId, term => {
            const { [quarterKey]: removed, ...payments } = term.payments
            return { ...term, payments }
        })
    }

    function saveFee(bookId, termId, fee) {
        return changeTerm(bookId, termId, term => {
            const saved = { ...fee, id: fee.id || crypto.randomUUID(), name: fee.name.trim() }
            const exists = term.fees.some(item => item.id === saved.id)
            return { ...term, fees: exists ? term.fees.map(item => item.id === saved.id ? saved : item) : [...term.fees, saved] }
        })
    }

    function deleteFee(bookId, termId, feeId) {
        return changeTerm(bookId, termId, term => ({ ...term, fees: term.fees.filter(fee => fee.id !== feeId) }))
    }

    function setRepaid(bookId, termId, date) {
        return changeTerm(bookId, termId, term => ({ ...term, repaid_on: date || null }))
    }

    return {
        changeLoan,
        createLoan,
        addTerm,
        updateTerm,
        deleteTerm,
        setRate,
        savePayment,
        removePayment,
        saveFee,
        deleteFee,
        setRepaid
    }
})
