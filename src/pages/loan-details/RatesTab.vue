<script setup>
import { computed } from "vue"

import { ratePercent } from "@/utils/loanFormat"
import { monthLabel, resolveRate, sortTerms } from "@/utils/shareLoan"
import RateChart from "@/pages/loan-details/RateChart.vue"

const props = defineProps({
  loan: { type: Object, required: true },
  term: { type: Object, required: true },
  schedule: { type: Object, required: true },
})
defineEmits(["rate"])

const previous = computed(() => {
  const terms = sortTerms(props.loan.terms)
  return terms[terms.findIndex((term) => term.id === props.term.id) - 1] || null
})

// Last term's rate for the same Nepali month, one year earlier.
function previousRate(key) {
  const [year, month] = key.split("-")
  const entry = previous.value?.rates[`${Number(year) - 1}-${month}`]
  return resolveRate(entry, previous.value?.extra_rate)?.final ?? null
}

// Estimated months are left out: the chart shows only rates you entered.
const rows = computed(() =>
  props.schedule.months
    .filter((month) => !month.estimated)
    .map((month) => ({
      month,
      label: monthLabel(month.key),
      short: monthLabel(month.key, { short: true }).split(" ")[0],
      base: month.baseRate,
      final: month.rate,
      previous: previousRate(month.key),
    })),
)
// The chart runs left to right in time; the table has the latest month on top.
const tableRows = computed(() => rows.value.map((row, index) => ({ ...row, change: change(index) })).reverse())
const hasPrevious = computed(() => rows.value.some((row) => row.previous !== null))

function change(index) {
  if (!index) return ""
  const difference = Math.round((rows.value[index].final - rows.value[index - 1].final) * 10000) / 10000
  return `${difference > 0 ? "+" : ""}${ratePercent(difference)}`
}
</script>

<template>
  <div class="space-y-4">
    <section class="rounded-sm bg-white p-4 shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
      <h3 class="text-sm font-semibold text-gray-900 dark:text-gray-100">Interest rate by month</h3>
      <p class="mb-3 mt-1 text-sm text-gray-500 dark:text-gray-400">
        Agreed extra rate {{ ratePercent(term.extra_rate) }}<template v-if="previous">, last term {{ ratePercent(previous.extra_rate) }}</template>
      </p>
      <RateChart v-if="rows.length > 1" :rows="rows" :has-previous="hasPrevious" />
      <p v-else class="py-6 text-center text-sm text-gray-500 dark:text-gray-400">
        The chart appears once you have entered rates for two months.
      </p>
    </section>

    <div class="overflow-x-auto rounded-sm bg-white shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
      <table class="w-full whitespace-nowrap text-sm tabular-nums text-gray-700 dark:text-gray-200">
        <thead class="bg-gray-50 text-xs text-gray-500 dark:bg-gray-800 dark:text-gray-300">
          <tr>
            <th scope="col" class="px-3 py-2 text-left font-medium">Month</th>
            <th scope="col" class="px-3 py-2 text-right font-medium">Base</th>
            <th scope="col" class="px-3 py-2 text-right font-medium">Final</th>
            <th v-if="hasPrevious" scope="col" class="px-3 py-2 text-right font-medium">Last term</th>
            <th scope="col" class="px-3 py-2 text-right font-medium">Change</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-800">
          <tr v-for="row in tableRows" :key="row.month.key">
            <th scope="row" class="px-3 py-2 text-left font-medium text-gray-900 dark:text-gray-100">{{ row.label }}</th>
            <td class="px-3 py-2 text-right">{{ ratePercent(row.base) }}</td>
            <td class="px-3 py-2 text-right">
              <button
                type="button"
                class="rounded-sm font-medium text-indigo-600 dark:text-indigo-300"
                :aria-label="`Edit ${row.label} rate, ${ratePercent(row.final)}`"
                @click="$emit('rate', row.month)"
              >
                {{ ratePercent(row.final) }}
              </button>
            </td>
            <td v-if="hasPrevious" class="px-3 py-2 text-right">{{ ratePercent(row.previous) }}</td>
            <td class="px-3 py-2 text-right text-gray-500 dark:text-gray-400">{{ row.change }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
