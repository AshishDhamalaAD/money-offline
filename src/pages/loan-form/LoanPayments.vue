<script setup>
import { bsDate, loanMoney } from "@/utils/loanFormat"
import BaseInput from "@/components/common/BaseInput.vue"
import DualDateInput from "@/components/common/DualDateInput.vue"

defineProps({ quarters: { type: Array, required: true } })
defineEmits(["change", "mark-all"])
</script>

<template>
  <section class="space-y-4 rounded-sm bg-white p-4 shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-sm font-semibold text-gray-900 dark:text-gray-100">Interest already paid</h2>
      <button
        v-if="quarters.some((quarter) => !quarter.entry.paid)"
        type="button"
        class="shrink-0 rounded-sm text-sm font-medium text-indigo-600 dark:text-indigo-300"
        @click="$emit('mark-all')"
      >
        Mark all paid
      </button>
    </div>

    <div
      v-for="quarter in quarters"
      :key="quarter.key"
      class="space-y-3 border-t border-gray-100 pt-3 dark:border-gray-800"
    >
      <label class="flex cursor-pointer items-center justify-between gap-3">
        <span class="min-w-0">
          <span class="block text-sm font-medium text-gray-900 dark:text-gray-100">
            Quarter to {{ bsDate(quarter.dueDate) }}
          </span>
          <span class="block text-xs text-gray-500 dark:text-gray-400">Calculated {{ loanMoney(quarter.total) }}</span>
        </span>
        <span class="flex shrink-0 items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
          Paid
          <input
            type="checkbox"
            class="h-5 w-5 accent-indigo-600"
            :checked="quarter.entry.paid"
            @change="$emit('change', quarter.key, { paid: $event.target.checked })"
          />
        </span>
      </label>

      <div v-if="quarter.entry.paid" class="space-y-3">
        <BaseInput
          :model-value="quarter.entry.amount"
          type="number"
          step="any"
          min="0"
          label="Amount paid"
          @update:model-value="$emit('change', quarter.key, { amount: $event })"
        />
        <DualDateInput
          :model-value="quarter.entry.date"
          label="Date paid"
          @update:model-value="$emit('change', quarter.key, { date: $event })"
        />
      </div>
    </div>
  </section>
</template>
