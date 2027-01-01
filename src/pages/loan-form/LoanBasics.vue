<script setup>
import BaseInput from "@/components/common/BaseInput.vue"
import BsDateInput from "@/components/common/BsDateInput.vue"

defineProps({
  form: { type: Object, required: true },
  touched: { type: Object, required: true },
  days: { type: Number, default: 0 },
})

const kinds = [
  { value: "new", label: "First loan" },
  { value: "renewal", label: "Renewal" },
]
</script>

<template>
  <section class="space-y-4 rounded-sm bg-white p-4 shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
    <BaseInput v-model="form.name" label="Book name" placeholder="e.g. Share loan" required />
    <BaseInput v-model="form.bank" label="Bank" placeholder="e.g. Global IME Bank" />

    <fieldset>
      <legend class="mb-1.5 ml-1 text-sm font-medium text-gray-700 dark:text-gray-200">Loan type</legend>
      <div class="grid grid-cols-2 gap-2">
        <label
          v-for="kind in kinds"
          :key="kind.value"
          :class="[
            'flex cursor-pointer items-center justify-center rounded-sm px-3 py-2.5 text-sm font-medium ring-1 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-indigo-500',
            form.kind === kind.value
              ? 'bg-indigo-50 text-indigo-700 ring-indigo-500 dark:bg-indigo-900/40 dark:text-indigo-100'
              : 'text-gray-600 ring-gray-200 dark:text-gray-300 dark:ring-gray-700',
          ]"
        >
          <input v-model="form.kind" type="radio" name="loan-kind" :value="kind.value" class="sr-only" />
          {{ kind.label }}
        </label>
      </div>
    </fieldset>

    <BaseInput v-model="form.amount" type="number" step="any" min="0" label="Loan amount" placeholder="e.g. 500000" required />

    <BsDateInput v-model="form.start_date" label="Loan start date (BS)" required />
    <div class="space-y-1.5">
      <BsDateInput
        :model-value="form.end_date"
        label="Loan end date (BS)"
        required
        @update:model-value="((touched.end = true), (form.end_date = $event))"
      />
      <p v-if="days > 0" class="ml-1 text-xs text-gray-500 dark:text-gray-400">
        {{ days }} days, counting the first and last day.<template v-if="!touched.end"> Filled in as one Nepali year.</template>
      </p>
    </div>
  </section>
</template>
