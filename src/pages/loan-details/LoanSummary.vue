<script setup>
import { computed } from "vue"

import { adDate, bsDate, loanMoney, ratePercent } from "@/utils/loanFormat"
import { daysBetween, termState } from "@/utils/shareLoan"

const props = defineProps({
  loan: { type: Object, required: true },
  term: { type: Object, required: true },
  schedule: { type: Object, required: true },
  today: { type: String, required: true },
})

const state = computed(() => termState(props.loan, props.term, props.today))
const totals = computed(() => props.schedule.totals)
const nextQuarter = computed(() => props.schedule.quarters.find((quarter) => !quarter.payment))
const month = computed(
  () => props.schedule.months.find((item) => item.status === "current") || props.schedule.months.at(-1),
)
const progress = computed(() => Math.round((totals.value.passedDays / totals.value.days) * 100))

const heading = computed(() => {
  if (state.value === "repaid") return `Repaid on ${bsDate(props.term.repaid_on)}`
  return state.value === "renewed" ? "Renewed loan" : "Outstanding loan"
})

const dueText = computed(() => {
  if (!nextQuarter.value) return ""
  const days = daysBetween(props.today, nextQuarter.value.dueDate)
  if (days < 0) return `${-days} ${days === -1 ? "day" : "days"} overdue`
  if (days === 0) return "Due today"
  return `${days} ${days === 1 ? "day" : "days"} left`
})
</script>

<template>
  <section class="rounded-sm bg-indigo-600 p-5 text-white shadow-sm dark:bg-indigo-700" aria-label="Loan summary">
    <p class="text-sm text-indigo-100">{{ heading }}</p>
    <p class="mt-1 truncate text-3xl font-bold">{{ loanMoney(term.amount) }}</p>
    <p v-if="month?.rate !== null" class="mt-1 text-sm text-indigo-100">
      {{ ratePercent(month.baseRate) }} base + {{ ratePercent(term.extra_rate) }} extra =
      <span class="font-semibold text-white">{{ ratePercent(month.rate) }}</span>
      <span v-if="month.estimated"> (estimated)</span>
    </p>

    <dl class="mt-4 grid grid-cols-2 gap-4">
      <div class="min-w-0">
        <dt class="text-xs text-indigo-100">Unpaid interest so far</dt>
        <dd class="mt-0.5 truncate text-lg font-semibold">{{ loanMoney(totals.unpaidAccrued) }}</dd>
      </div>
      <div class="min-w-0">
        <template v-if="nextQuarter">
          <dt class="text-xs text-indigo-100">Next payment</dt>
          <dd class="mt-0.5 truncate text-lg font-semibold">{{ loanMoney(nextQuarter.total) }}</dd>
          <dd class="text-xs text-indigo-100">{{ bsDate(nextQuarter.dueDate) }} · {{ dueText }}</dd>
        </template>
        <template v-else>
          <dt class="text-xs text-indigo-100">Next payment</dt>
          <dd class="mt-0.5 text-lg font-semibold">All paid</dd>
        </template>
      </div>
    </dl>

    <div class="mt-4">
      <div
        class="h-1.5 overflow-hidden rounded-full bg-indigo-800/60"
        role="progressbar"
        aria-label="Loan term passed"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="progress"
      >
        <!-- The width is data, so it cannot be a utility class. -->
        <div class="h-full rounded-full bg-white" :style="{ width: `${progress}%` }"></div>
      </div>
      <div class="mt-1.5 flex justify-between gap-3 text-xs text-indigo-100">
        <span>{{ adDate(term.start_date) }}</span>
        <span>{{ totals.passedDays }} of {{ totals.days }} days</span>
        <span>{{ adDate(term.end_date) }}</span>
      </div>
    </div>
  </section>
</template>
