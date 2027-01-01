<script setup>
import { adDate, bsDate, dayCountLabel, loanMoney, ratePercent } from "@/utils/loanFormat"
import { monthLabel } from "@/utils/shareLoan"
import BaseButton from "@/components/common/BaseButton.vue"
import StatusBadge from "@/pages/loan-details/StatusBadge.vue"

defineProps({
  quarter: { type: Object, required: true },
  extraRate: { type: Number, required: true },
})
defineEmits(["rate", "pay"])
</script>

<template>
  <section class="overflow-hidden rounded-sm bg-white shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
    <div class="flex items-start justify-between gap-3 p-4">
      <div class="min-w-0">
        <h3 class="text-sm font-semibold text-gray-900 dark:text-gray-100">Due {{ bsDate(quarter.dueDate) }}</h3>
        <p class="text-xs text-gray-500 dark:text-gray-400">{{ adDate(quarter.dueDate) }} · {{ dayCountLabel(quarter) }}</p>
        <p class="mt-2 text-xl font-bold text-gray-900 dark:text-gray-50">
          {{ loanMoney(quarter.payment ? quarter.payment.amount : quarter.total) }}
        </p>
        <p v-if="quarter.payment" class="text-xs text-gray-500 dark:text-gray-400">
          Paid on {{ bsDate(quarter.payment.date) }}
          <template v-if="quarter.difference">
            · {{ loanMoney(Math.abs(quarter.difference)) }} {{ quarter.difference > 0 ? "more" : "less" }} than calculated
          </template>
        </p>
        <p v-else-if="quarter.estimated" class="text-xs text-gray-500 dark:text-gray-400">Uses an estimated rate</p>
      </div>
      <div class="flex shrink-0 flex-col items-end gap-3">
        <StatusBadge :status="quarter.status" />
        <BaseButton
          size="sm"
          :variant="quarter.payment ? 'secondary' : 'outline'"
          :aria-label="`${quarter.payment ? 'Edit payment' : 'Mark as paid'}, due ${bsDate(quarter.dueDate)}`"
          @click="$emit('pay', quarter)"
        >
          {{ quarter.payment ? "Edit payment" : "Mark as paid" }}
        </BaseButton>
      </div>
    </div>

    <ul class="divide-y divide-gray-100 border-t border-gray-100 dark:divide-gray-800 dark:border-gray-800">
      <li v-for="month in quarter.months" :key="month.key">
        <button
          type="button"
          class="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
          @click="$emit('rate', month)"
        >
          <span class="min-w-0">
            <span class="flex flex-wrap items-center gap-2 text-sm font-medium text-gray-900 dark:text-gray-100">
              {{ monthLabel(month.key) }}
              <StatusBadge v-if="month.status === 'current'" status="current" />
            </span>
            <span class="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
              {{ adDate(month.start, { year: undefined }) }} – {{ adDate(month.end) }} ·
              {{ dayCountLabel(month) }}
            </span>
            <span class="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
              <span class="font-medium text-gray-700 dark:text-gray-200">{{ ratePercent(month.rate) }}</span>
              = {{ ratePercent(month.baseRate) }} + {{ ratePercent(extraRate) }}
              <span v-if="month.estimated"> · Estimated</span>
            </span>
          </span>
          <span class="shrink-0 text-right">
            <span class="block text-sm font-semibold text-gray-900 dark:text-gray-100">{{ loanMoney(month.total) }}</span>
            <span v-if="month.status === 'current'" class="block text-xs text-gray-500 dark:text-gray-400">
              {{ loanMoney(month.accrued) }} so far
            </span>
          </span>
        </button>
      </li>
    </ul>
  </section>
</template>
