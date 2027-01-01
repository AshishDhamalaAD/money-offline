<script setup>
import { computed } from "vue"

import { bsDate, loanMoney, ratePercent } from "@/utils/loanFormat"
import { lifetimeTotals } from "@/utils/shareLoan"
import IconEdit from "@/assets/icons/IconEdit.vue"
import BaseButton from "@/components/common/BaseButton.vue"

const props = defineProps({
  loan: { type: Object, required: true },
  term: { type: Object, required: true },
  totals: { type: Object, required: true },
  today: { type: String, required: true },
})
defineEmits(["fee"])

const round = (value) => Math.round(value * 100) / 100
const fees = computed(() => [...props.term.fees].sort((a, b) => a.date.localeCompare(b.date)))

const sections = computed(() => {
  const { totals } = props
  const rows = [
    {
      title: "Interest only",
      rows: [
        ["Paid so far", totals.interestPaid],
        ["Still to pay", totals.unpaidTotal],
      ],
      total: totals.interestTotal,
      percent: totals.interestPercent,
    },
    {
      title: "Interest + all fees",
      rows: [
        ["Paid so far", totals.costPaid],
        ["Interest still to pay", totals.unpaidTotal],
        ...(totals.feesTotal > totals.feesPaid ? [["Fees still to pay", totals.feesTotal - totals.feesPaid]] : []),
      ],
      total: totals.costTotal,
      percent: totals.costPercent,
    },
  ]
  if (props.loan.terms.length > 1) {
    const life = lifetimeTotals(props.loan, props.today)
    rows.push({
      title: `All ${props.loan.terms.length} terms together`,
      rows: [
        ["Interest paid so far", life.interestPaid],
        ["Interest and fees paid so far", life.costPaid],
      ],
      total: life.costTotal,
    })
  }
  return rows
})
</script>

<template>
  <div class="space-y-4">
    <div class="grid gap-4 md:grid-cols-2">
      <section
        v-for="section in sections"
        :key="section.title"
        class="rounded-sm bg-white p-4 shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800"
      >
        <h3 class="text-sm font-semibold text-gray-900 dark:text-gray-100">{{ section.title }}</h3>
        <dl class="mt-3 space-y-2 text-sm">
          <div v-for="[label, value] in section.rows" :key="label" class="flex justify-between gap-3">
            <dt class="text-gray-500 dark:text-gray-400">{{ label }}</dt>
            <dd class="font-medium text-gray-900 dark:text-gray-100">{{ loanMoney(value) }}</dd>
          </div>
          <div class="flex items-baseline justify-between gap-3 border-t border-gray-100 pt-2 dark:border-gray-800">
            <dt class="text-gray-700 dark:text-gray-200">Full-term cost</dt>
            <dd class="text-lg font-bold text-gray-900 dark:text-gray-50">{{ loanMoney(section.total) }}</dd>
          </div>
        </dl>
        <p v-if="section.percent !== undefined" class="mt-1 text-right text-xs text-gray-500 dark:text-gray-400">
          {{ ratePercent(round(section.percent)) }} of the loan per year
        </p>
      </section>
    </div>

    <section class="rounded-sm bg-white shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
      <div class="flex items-center justify-between gap-3 p-4">
        <div>
          <h3 class="text-sm font-semibold text-gray-900 dark:text-gray-100">Fees</h3>
          <p class="text-sm text-gray-500 dark:text-gray-400">Total {{ loanMoney(totals.feesTotal) }}</p>
        </div>
        <BaseButton size="sm" variant="outline" @click="$emit('fee', null)">Add fee</BaseButton>
      </div>
      <ul class="divide-y divide-gray-100 border-t border-gray-100 dark:divide-gray-800 dark:border-gray-800">
        <li v-for="fee in fees" :key="fee.id" class="flex items-center justify-between gap-3 px-4 py-3">
          <div class="min-w-0">
            <p class="truncate text-sm font-medium text-gray-900 dark:text-gray-100">{{ fee.name }}</p>
            <p class="text-xs text-gray-500 dark:text-gray-400">{{ bsDate(fee.date) }}</p>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <p class="text-sm font-semibold text-gray-900 dark:text-gray-100">{{ loanMoney(fee.amount) }}</p>
            <button
              type="button"
              :aria-label="`Edit ${fee.name}`"
              class="rounded-full p-2 text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
              @click="$emit('fee', fee)"
            >
              <IconEdit class="h-5 w-5" />
            </button>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>
