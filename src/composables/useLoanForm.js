import { computed, ref, watch } from "vue"

import { roundAmount } from "@/utils/dateUtils"
import { todayDateOnly } from "@/utils/recurrence"
import {
  MANAGEMENT_FEE_PERCENT,
  STANDARD_FEES,
  addDays,
  buildSchedule,
  currentTerm,
  defaultEndDate,
  managementFee,
  sortTerms,
  toNumber,
  validateTerm,
} from "@/utils/shareLoan"

const copy = (value) => JSON.parse(JSON.stringify(value))

// State for the new, renew and edit loan forms. Calculated fields follow their
// inputs until the user changes them by hand.
export function useLoanForm(today) {
  const loan = ref({ bank: "", terms: [] })
  const original = ref(null)
  const extraFees = ref([])
  const touched = ref({ end: false, percent: false, management: false, feeDates: false })
  const form = ref(blankForm())

  function blankForm() {
    const start = todayDateOnly()
    return {
      name: "",
      bank: "Global IME Bank",
      kind: "new",
      start_date: start,
      end_date: defaultEndDate(start),
      amount: "",
      management_fee_percent: MANAGEMENT_FEE_PERCENT.new,
      extra_rate: "",
      fees: STANDARD_FEES.map((fee) => ({ ...fee, amount: fee.amount ?? "", date: start })),
      rates: {},
      payments: {},
    }
  }

  function loadRenewal(book) {
    loan.value = copy(book.loan)
    const last = sortTerms(loan.value.terms).at(-1)
    const start = last.repaid_on ? today.value : addDays(last.end_date, 1)
    const kind = last.repaid_on ? "new" : "renewal"
    Object.assign(form.value, {
      name: book.name,
      bank: loan.value.bank,
      kind,
      start_date: start,
      end_date: defaultEndDate(start),
      amount: last.amount,
      extra_rate: last.extra_rate,
      management_fee_percent: MANAGEMENT_FEE_PERCENT[kind],
    })
    // The bank's rate for the shared month is already known from the last term.
    const key = buildSchedule(form.value, today.value).months[0]?.key
    if (last.rates[key]) form.value.rates = { [key]: { ...last.rates[key] } }
  }

  function loadTerm(book, termId) {
    loan.value = copy(book.loan)
    const term = loan.value.terms.find((item) => item.id === termId)
    if (!term) throw new Error("This loan term is no longer available")
    original.value = term

    const standard = STANDARD_FEES.map(({ id }) => term.fees.find((fee) => fee.id === id)).filter(Boolean)
    extraFees.value = term.fees.filter((fee) => !standard.includes(fee))
    const management = standard.find((fee) => fee.id === "management")
    touched.value = {
      end: term.end_date !== defaultEndDate(term.start_date),
      percent: true,
      management: management?.amount !== managementFee(term.amount, term.management_fee_percent),
      feeDates: true,
    }
    form.value = {
      name: book.name,
      bank: loan.value.bank,
      kind: term.kind,
      start_date: term.start_date,
      end_date: term.end_date,
      amount: term.amount,
      management_fee_percent: term.management_fee_percent,
      extra_rate: term.extra_rate,
      fees: copy(standard),
      rates: copy(term.rates),
      payments: Object.fromEntries(
        Object.entries(term.payments).map(([key, payment]) => [key, { ...payment, paid: true }]),
      ),
    }
  }

  watch(
    () => form.value.start_date,
    (start) => {
      if (!start) return
      if (!touched.value.end) form.value.end_date = defaultEndDate(start)
      if (!touched.value.feeDates) form.value.fees.forEach((fee) => { fee.date = start })
    },
  )
  watch(
    () => form.value.kind,
    (kind) => { if (!touched.value.percent) form.value.management_fee_percent = MANAGEMENT_FEE_PERCENT[kind] },
  )
  watch(
    () => [form.value.amount, form.value.management_fee_percent],
    ([amount, percent]) => {
      const fee = form.value.fees.find((item) => item.id === "management")
      if (fee && !touched.value.management) {
        fee.amount = toNumber(amount) > 0 ? managementFee(amount, percent) : ""
      }
    },
    { immediate: true },
  )

  // Interest without payments, so default paid amounts cannot depend on themselves.
  // A date is empty while it is being typed. The months of the last complete
  // dates stay on screen until then, and saving still asks for the date.
  const startDate = computed((previous) => form.value.start_date || previous || "")
  const endDate = computed((previous) => form.value.end_date || previous || "")
  const schedule = computed(() =>
    buildSchedule({ ...form.value, start_date: startDate.value, end_date: endDate.value, payments: {} }, today.value),
  )
  const rateMonths = computed(() => schedule.value.months.filter((month, index) => index === 0 || month.status !== "future"))

  function paymentFor(quarter) {
    return {
      paid: false,
      date: quarter.dueDate,
      amount: roundAmount(quarter.total),
      ...form.value.payments[quarter.key],
    }
  }
  const finishedQuarters = computed(() =>
    schedule.value.quarters
      .filter((quarter) => quarter.dueDate <= today.value || form.value.payments[quarter.key]?.paid)
      .map((quarter) => ({ ...quarter, entry: paymentFor(quarter) })),
  )

  function setPayment(key, changes) {
    form.value.payments[key] = { ...form.value.payments[key], ...changes }
  }
  function markAllPaid() {
    for (const quarter of finishedQuarters.value) setPayment(quarter.key, { paid: true })
  }

  const draft = computed(() => {
    const payments = {}
    for (const { key, entry } of finishedQuarters.value) {
      if (entry.paid) payments[key] = { date: entry.date, amount: toNumber(entry.amount) }
    }
    // A saved payment outside the new dates stays in, so validation can name it.
    for (const [key, payment] of Object.entries(original.value?.payments || {})) {
      if (!schedule.value.quarters.some((quarter) => quarter.key === key)) payments[key] = payment
    }
    const { name, bank, ...fields } = form.value
    return {
      ...fields,
      id: original.value?.id,
      repaid_on: original.value?.repaid_on || null,
      fees: [...fields.fees, ...extraFees.value],
      payments,
    }
  })

  const problem = computed(() => {
    if (!form.value.name.trim()) return "Enter a name for this book."
    return validateTerm(draft.value, loan.value)
  })

  return {
    form, loan, touched, schedule, rateMonths, finishedQuarters, draft, problem,
    loadRenewal, loadTerm, setPayment, markAllPaid,
    current: computed(() => currentTerm(loan.value, today.value)),
  }
}
