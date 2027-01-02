<script setup>
import { computed, ref } from "vue"

import { loanMoney, profitClass, profitWord, signedMoney } from "@/utils/loanFormat"
import { monthLabel } from "@/utils/shareLoan"
import { finishedProfit, monthlyProfit } from "@/utils/shareTrades"
import PillTabs from "@/pages/loan-details/PillTabs.vue"
import ProfitChart from "@/pages/loan-details/shares/ProfitChart.vue"

const props = defineProps({
  loan: { type: Object, required: true },
  term: { type: Object, required: true },
  today: { type: String, required: true },
})

const SCOPES = [
  { id: "loan", label: "Whole loan" },
  { id: "term", label: "Selected loan year" },
]
const scope = ref("loan")
const termId = computed(() => (scope.value === "term" ? props.term.id : ""))

const profit = computed(() => finishedProfit(props.loan, props.today, termId.value))
const rows = computed(() => [
  ["Profit from sales", profit.value.sales],
  ["Dividends", profit.value.dividends],
  ["Interest so far", -profit.value.interest],
  ["Fees", -profit.value.fees],
])
const months = computed(() =>
  monthlyProfit(props.loan, props.today, termId.value).map((row) => ({
    ...row,
    label: monthLabel(row.key),
    short: monthLabel(row.key, { short: true }).split(" ")[0],
  })),
)
// The chart runs left to right in time; the table has the latest month on top.
const tableRows = computed(() => [...months.value].reverse())
</script>

<template>
  <div class="space-y-4">
    <PillTabs v-if="loan.terms.length > 1" v-model="scope" :tabs="SCOPES" label="Profit period" />

    <section class="rounded-sm bg-white p-4 shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
      <h3 class="text-sm font-semibold text-gray-900 dark:text-gray-100">Finished profit or loss</h3>
      <p class="text-xs text-gray-500 dark:text-gray-400">Shares you still hold are not counted here.</p>
      <dl class="mt-3 space-y-2 text-sm">
        <div v-for="[label, value] in rows" :key="label" class="flex justify-between gap-3">
          <dt class="text-gray-500 dark:text-gray-400">{{ label }}</dt>
          <dd class="font-medium text-gray-900 dark:text-gray-100">{{ signedMoney(value) }}</dd>
        </div>
        <div class="flex items-baseline justify-between gap-3 border-t border-gray-100 pt-2 dark:border-gray-800">
          <dt class="text-gray-700 dark:text-gray-200">{{ profitWord(profit.net) }}</dt>
          <dd :class="['text-lg font-bold', profitClass(profit.net)]">{{ signedMoney(profit.net) }}</dd>
        </div>
      </dl>
    </section>

    <section v-if="months.length" class="overflow-hidden rounded-sm bg-white shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
      <div class="p-4">
        <h3 class="text-sm font-semibold text-gray-900 dark:text-gray-100">Profit or loss by month</h3>
        <p class="mb-3 text-xs text-gray-500 dark:text-gray-400">Sales and dividends, minus each month's interest and fees</p>
        <ProfitChart :rows="months" />
      </div>
      <div class="overflow-x-auto">
        <table class="w-full whitespace-nowrap text-sm tabular-nums text-gray-700 dark:text-gray-200">
          <thead class="bg-gray-50 text-xs text-gray-500 dark:bg-gray-800 dark:text-gray-300">
            <tr>
              <th scope="col" class="px-3 py-2 text-left font-medium">Month</th>
              <th scope="col" class="px-3 py-2 text-right font-medium">Result</th>
              <th scope="col" class="px-3 py-2 text-right font-medium">Sales</th>
              <th scope="col" class="px-3 py-2 text-right font-medium">Dividends</th>
              <th scope="col" class="px-3 py-2 text-right font-medium">Interest</th>
              <th scope="col" class="px-3 py-2 text-right font-medium">Fees</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 dark:divide-gray-800">
            <tr v-for="row in tableRows" :key="row.key">
              <th scope="row" class="px-3 py-2 text-left font-medium text-gray-900 dark:text-gray-100">{{ row.label }}</th>
              <td :class="['px-3 py-2 text-right font-medium', profitClass(row.net)]">{{ signedMoney(row.net) }}</td>
              <td class="px-3 py-2 text-right">{{ loanMoney(row.sales) }}</td>
              <td class="px-3 py-2 text-right">{{ loanMoney(row.dividends) }}</td>
              <td class="px-3 py-2 text-right">{{ loanMoney(row.interest) }}</td>
              <td class="px-3 py-2 text-right">{{ loanMoney(row.fees) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
