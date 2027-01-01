<script setup>
import { monthLabel } from "@/utils/shareLoan"
import { adDate } from "@/utils/loanFormat"
import BaseInput from "@/components/common/BaseInput.vue"
import LoanRateFields from "@/components/common/LoanRateFields.vue"

defineProps({
  form: { type: Object, required: true },
  months: { type: Array, required: true },
})
</script>

<template>
  <section class="space-y-4 rounded-sm bg-white p-4 shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
    <div>
      <h2 class="text-sm font-semibold text-gray-900 dark:text-gray-100">Interest rate</h2>
      <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
        Final rate = bank's base rate + the extra rate you agreed. Type either one and the other is filled in.
      </p>
    </div>

    <BaseInput
      v-model="form.extra_rate"
      type="number"
      step="any"
      min="0"
      label="Agreed extra rate %"
      placeholder="e.g. 2"
      required
    />

    <div v-for="(month, index) in months" :key="month.key" class="space-y-2 border-t border-gray-100 pt-3 dark:border-gray-800">
      <p class="ml-1 text-sm font-medium text-gray-900 dark:text-gray-100">
        {{ monthLabel(month.key) }}
        <span class="ml-1 text-xs font-normal text-gray-500 dark:text-gray-400">
          from {{ adDate(month.start) }}
        </span>
      </p>
      <LoanRateFields
        :model-value="form.rates[month.key]"
        :extra-rate="form.extra_rate"
        :month-name="monthLabel(month.key)"
        :required="index === 0"
        @update:model-value="form.rates[month.key] = $event"
      />
    </div>

    <p v-if="months.length > 1" class="ml-1 text-xs text-gray-500 dark:text-gray-400">
      A month left empty uses the rate of the month before it until you enter the real one.
    </p>
  </section>
</template>
