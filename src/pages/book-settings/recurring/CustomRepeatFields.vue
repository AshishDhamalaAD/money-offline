<script setup>
// Fields for Repeats: "Custom…". The v-model is the rule's `custom` object;
// see normalizeCustom() in utils/recurrence.js for its shape.
import { computed } from "vue"

import BaseInput from "@/components/common/BaseInput.vue"
import BaseSelect from "@/components/common/BaseSelect.vue"
import { bsMonthName, bsWeekdayName } from "@/utils/bikramSambat"
import { CUSTOM_UNITS, NTH_OPTIONS, anchorParts } from "@/utils/recurrence"

const props = defineProps({
  modelValue: { type: Object, required: true },
  calendar: { type: String, default: "ad" },
  startDate: { type: String, default: "" },
})

const emit = defineEmits(["update:modelValue"])

function update(changes) {
  emit("update:modelValue", { ...props.modelValue, ...changes })
}

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6]

const unitOptions = CUSTOM_UNITS
const nthOptions = NTH_OPTIONS.map((option) => ({ value: String(option.value), label: option.label }))
const weekdayOptions = WEEKDAYS.map((day) => ({ value: String(day), label: bsWeekdayName(day) }))

const anchor = computed(() => anchorParts(props.startDate, props.calendar))

const anchorDateLabel = computed(() => {
  const month = props.calendar === "bs"
    ? bsMonthName(anchor.value.month)
    : new Date(2000, anchor.value.month - 1, 1).toLocaleDateString("en", { month: "long" })
  return `${anchor.value.day} ${month}`
})

function toggleWeekday(day) {
  const current = props.modelValue.weekdays || []
  const weekdays = current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort((a, b) => a - b)
  update({ weekdays })
}

const segmentClass = (active) => [
  "flex-1 rounded-sm py-2 text-sm font-medium transition-all",
  active ? "bg-white text-indigo-600 shadow-sm dark:bg-gray-900 dark:text-indigo-400" : "text-gray-600 dark:text-gray-300",
]
</script>

<template>
  <div class="space-y-4 rounded-sm border border-gray-200 p-3 dark:border-gray-700">
    <div class="grid grid-cols-[6rem_1fr] items-end gap-2">
      <BaseInput
        :model-value="modelValue.every"
        type="number"
        label="Every"
        min="1"
        max="99"
        inputmode="numeric"
        required
        @update:model-value="update({ every: $event })"
      />
      <BaseSelect
        :model-value="modelValue.unit"
        :options="unitOptions"
        aria-label="Repeat unit"
        @update:model-value="update({ unit: $event })"
      />
    </div>

    <fieldset v-if="modelValue.unit === 'week'">
      <legend class="mb-1.5 ml-1 text-sm font-medium text-gray-700 dark:text-gray-200">On</legend>
      <div class="grid grid-cols-7 gap-1">
        <button
          v-for="day in WEEKDAYS"
          :key="day"
          type="button"
          :aria-pressed="(modelValue.weekdays || []).includes(day)"
          :aria-label="bsWeekdayName(day)"
          :class="[
            'rounded-sm py-2 text-xs font-medium transition-colors',
            (modelValue.weekdays || []).includes(day)
              ? 'bg-indigo-600 text-white'
              : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200',
          ]"
          @click="toggleWeekday(day)"
        >
          {{ bsWeekdayName(day, { short: true }) }}
        </button>
      </div>
    </fieldset>

    <div v-else-if="modelValue.unit === 'month'" class="space-y-3">
      <div class="flex rounded-sm bg-gray-200 p-1 dark:bg-gray-900/60">
        <button
          type="button"
          :aria-pressed="modelValue.month_mode === 'weekday'"
          :class="segmentClass(modelValue.month_mode === 'weekday')"
          @click="update({ month_mode: 'weekday' })"
        >
          On a weekday
        </button>
        <button
          type="button"
          :aria-pressed="modelValue.month_mode === 'date'"
          :class="segmentClass(modelValue.month_mode === 'date')"
          @click="update({ month_mode: 'date' })"
        >
          On day {{ anchor.day }}
        </button>
      </div>

      <div v-if="modelValue.month_mode === 'weekday'" class="grid grid-cols-2 gap-2">
        <BaseSelect
          :model-value="String(modelValue.nth)"
          :options="nthOptions"
          aria-label="Which week of the month"
          @update:model-value="update({ nth: Number($event) })"
        />
        <BaseSelect
          :model-value="String(modelValue.weekday)"
          :options="weekdayOptions"
          aria-label="Weekday"
          @update:model-value="update({ weekday: Number($event) })"
        />
      </div>
      <p v-else class="ml-1 text-xs text-gray-500 dark:text-gray-400">
        Uses the day of the start date. In shorter months it falls on the last day.
      </p>
    </div>

    <p v-else-if="modelValue.unit === 'year'" class="ml-1 text-xs text-gray-500 dark:text-gray-400">
      On {{ anchorDateLabel }}, taken from the start date.
    </p>
  </div>
</template>
