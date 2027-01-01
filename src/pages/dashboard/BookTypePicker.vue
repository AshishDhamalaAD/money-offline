<script setup>
import { SHARE_LOAN } from "@/utils/shareLoan"

defineProps({ modelValue: { type: String, required: true } })
defineEmits(["update:modelValue"])

const types = [
  { value: "regular", label: "Regular", hint: "Income and expenses" },
  { value: SHARE_LOAN, label: "Share Loan", hint: "Interest and fees" },
]
</script>

<template>
  <fieldset>
    <legend class="mb-1.5 ml-1 text-sm font-medium text-gray-700 dark:text-gray-200">Book type</legend>
    <div class="grid grid-cols-2 gap-2">
      <label
        v-for="type in types"
        :key="type.value"
        :class="[
          'cursor-pointer rounded-sm p-3 ring-1 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-indigo-500',
          modelValue === type.value
            ? 'bg-indigo-50 ring-indigo-500 dark:bg-indigo-900/40'
            : 'ring-gray-200 dark:ring-gray-700',
        ]"
      >
        <input
          type="radio"
          name="book-type"
          class="sr-only"
          :value="type.value"
          :checked="modelValue === type.value"
          @change="$emit('update:modelValue', type.value)"
        />
        <span class="block text-sm font-semibold text-gray-900 dark:text-gray-100">{{ type.label }}</span>
        <span class="block text-xs text-gray-500 dark:text-gray-400">{{ type.hint }}</span>
      </label>
    </div>
  </fieldset>
</template>
