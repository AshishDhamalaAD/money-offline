<script setup>
import { computed, onMounted } from "vue"
import { useRouter } from "vue-router"

import { bsDate, loanMoney, profitClass, profitWord, ratePercent, signedMoney } from "@/utils/loanFormat"
import { buildSchedule, currentTerm, loanAlerts, termState } from "@/utils/shareLoan"
import { buildResult } from "@/utils/shareTrades"
import { useSharePrices } from "@/composables/useSharePrices"
import IconBook from "@/assets/icons/IconBook.vue"

const props = defineProps({
  book: { type: Object, required: true },
  today: { type: String, required: true },
})

const router = useRouter()

const term = computed(() => currentTerm(props.book.loan, props.today))
const schedule = computed(() => buildSchedule(term.value, props.today))
const repaid = computed(() => termState(props.book.loan, term.value, props.today) === "repaid")
const nextQuarter = computed(() => schedule.value.quarters.find((quarter) => !quarter.payment))
const month = computed(() => schedule.value.months.find((item) => item.status === "current"))
const alert = computed(() => loanAlerts(props.book.loan, props.today)[0])

// Only the prices saved on this device. Opening the loan fetches newer ones.
const { market, load } = useSharePrices()
onMounted(load)
const result = computed(() =>
  props.book.loan.trades?.length ? buildResult(props.book.loan, market.value.prices, props.today).result : null,
)

const tones = {
  danger: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200",
  warning: "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200",
  info: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-100",
}

function openLoan() {
  router.push({ name: "loan-details", params: { id: props.book.id } })
}
</script>

<template>
  <div
    class="group relative overflow-hidden rounded-sm bg-white p-5 shadow-sm ring-1 ring-gray-200 transition-all hover:shadow-md active:scale-[0.98] dark:bg-gray-900 dark:ring-gray-800 dark:hover:shadow-black/30"
    @click="openLoan"
  >
    <div class="flex items-start justify-between gap-3">
      <div
        class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-100"
      >
        <IconBook />
      </div>
      <span v-if="alert" :class="['rounded-full px-2.5 py-1 text-xs font-medium', tones[alert.tone]]">{{ alert.title }}</span>
    </div>

    <div class="mt-4">
      <h3 class="text-lg font-semibold text-gray-900 dark:text-gray-100">
        <button type="button" class="rounded-sm text-left" @click.stop="openLoan">{{ book.name }}</button>
      </h3>
      <p class="mt-1 truncate text-2xl font-bold text-gray-900 dark:text-gray-50">{{ loanMoney(repaid ? 0 : term.amount) }}</p>
      <p class="text-xs text-gray-500 dark:text-gray-400">
        {{ repaid ? `Loan of ${loanMoney(term.amount)} repaid` : "Outstanding share loan" }}
      </p>

      <p v-if="result !== null" class="mt-3 text-sm text-gray-500 dark:text-gray-400">
        {{ profitWord(result) }} if closed today
        <span :class="['font-semibold', profitClass(result)]">{{ signedMoney(result) }}</span>
      </p>

      <div class="mt-3 flex items-end justify-between gap-3">
        <div class="min-w-0">
          <p class="text-xs text-gray-500 dark:text-gray-400">Next interest payment</p>
          <p class="truncate text-sm font-medium text-gray-700 dark:text-gray-200">
            {{ nextQuarter ? loanMoney(nextQuarter.total) : "All paid" }}
          </p>
        </div>
        <p v-if="month && month.rate !== null" class="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-200">
          {{ ratePercent(month.rate) }}
        </p>
      </div>

      <p v-if="nextQuarter" class="mt-3 text-xs text-gray-500 dark:text-gray-400">Due {{ bsDate(nextQuarter.dueDate) }}</p>
    </div>
  </div>
</template>
