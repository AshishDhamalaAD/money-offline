<script setup>
import { computed, ref } from "vue"

import { loanMoney } from "@/utils/loanFormat"
import { toNumber } from "@/utils/shareLoan"
import BaseInput from "@/components/common/BaseInput.vue"
import DualDateInput from "@/components/common/DualDateInput.vue"

const props = defineProps({
  form: { type: Object, required: true },
  touched: { type: Object, required: true },
})

const showDates = ref(false)
const total = computed(() => props.form.fees.reduce((sum, fee) => sum + (toNumber(fee.amount) || 0), 0))

function updateAmount(fee, value) {
  if (fee.id === "management") props.touched.management = true
  fee.amount = value
}

function updateDate(fee, value) {
  props.touched.feeDates = true
  fee.date = value
}
</script>

<template>
  <section class="space-y-4 rounded-sm bg-white p-4 shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
    <div class="flex items-center justify-between">
      <h2 class="text-sm font-semibold text-gray-900 dark:text-gray-100">Fees</h2>
      <p class="text-sm font-medium text-gray-700 dark:text-gray-200">{{ loanMoney(total) }}</p>
    </div>

    <BaseInput
      :model-value="form.management_fee_percent"
      type="number"
      step="any"
      min="0"
      label="Loan management fee %"
      required
      @update:model-value="((touched.percent = true), (touched.management = false), (form.management_fee_percent = $event))"
    />

    <div v-for="fee in form.fees" :key="fee.id" class="space-y-3">
      <BaseInput
        :model-value="fee.amount"
        type="number"
        step="any"
        min="0"
        :label="fee.name"
        required
        @update:model-value="updateAmount(fee, $event)"
      />
      <DualDateInput
        v-if="showDates"
        :model-value="fee.date"
        :label="`${fee.name} date`"
        @update:model-value="updateDate(fee, $event)"
      />
    </div>

    <button
      type="button"
      class="rounded-sm text-sm font-medium text-indigo-600 dark:text-indigo-300"
      :aria-expanded="showDates"
      @click="showDates = !showDates"
    >
      {{ showDates ? "Hide fee dates" : "Set fee dates" }}
    </button>
  </section>
</template>
