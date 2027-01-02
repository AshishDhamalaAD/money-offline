<script setup>
// Date picker on the Nepali (Bikram Sambat) calendar. The v-model is an AD
// date-only string ("YYYY-MM-DD"), so callers store dates the same way as with
// a native date input; only the picking happens in BS.
import { computed } from "vue"

import BaseSelect from "@/components/common/BaseSelect.vue"
import { BS_END, BS_START, adToBs, bsDaysInMonth, bsMonthName, bsNumber, bsToAd } from "@/utils/bikramSambat"
import { formatDate } from "@/utils/dateUtils"
import { isNepaliLocale } from "@/utils/locale"
import { parseDateOnly, toDateOnly, todayDateOnly } from "@/utils/recurrence"

const props = defineProps({
  modelValue: String,
  label: String,
  required: Boolean,
  // For forms that already show the English date.
  hideHint: Boolean,
})

const emit = defineEmits(["update:modelValue"])

const bs = computed(() => adToBs(parseDateOnly(props.modelValue || todayDateOnly())) || adToBs(parseDateOnly(todayDateOnly())))

const nepali = computed(() => isNepaliLocale())

const yearOptions = computed(() => {
  const options = []
  for (let year = BS_START; year <= BS_END; year += 1) {
    options.push({ value: String(year), label: bsNumber(year, nepali.value) })
  }
  return options
})

const monthOptions = computed(() =>
  Array.from({ length: 12 }, (_, index) => ({
    value: String(index + 1),
    label: bsMonthName(index + 1, { nepali: nepali.value }),
  })),
)

const dayOptions = computed(() =>
  Array.from({ length: bsDaysInMonth(bs.value.year, bs.value.month) }, (_, index) => ({
    value: String(index + 1),
    label: bsNumber(index + 1, nepali.value),
  })),
)

// A day that does not exist in the newly chosen month is clamped to its last day.
function update(part, value) {
  const next = { year: bs.value.year, month: bs.value.month, day: bs.value.day, [part]: Number(value) }
  next.day = Math.min(next.day, bsDaysInMonth(next.year, next.month))
  const date = bsToAd(next.year, next.month, next.day)
  if (date) emit("update:modelValue", toDateOnly(date))
}

const adHint = computed(() => (props.modelValue ? formatDate(parseDateOnly(props.modelValue), { calendar: "ad", weekday: undefined }) : ""))
</script>

<template>
  <fieldset class="flex flex-col gap-1.5">
    <legend v-if="label" class="mb-1.5 ml-1 text-sm font-medium text-gray-700 dark:text-gray-200">
      {{ label }} <span v-if="required" class="text-red-500">*</span>
    </legend>
    <div class="grid grid-cols-[1fr_1.4fr_1fr] gap-2">
      <BaseSelect
        :model-value="String(bs.year)"
        :options="yearOptions"
        aria-label="Nepali year"
        @update:model-value="update('year', $event)"
      />
      <BaseSelect
        :model-value="String(bs.month)"
        :options="monthOptions"
        aria-label="Nepali month"
        @update:model-value="update('month', $event)"
      />
      <BaseSelect
        :model-value="String(bs.day)"
        :options="dayOptions"
        aria-label="Nepali day"
        @update:model-value="update('day', $event)"
      />
    </div>
    <p v-if="adHint && !hideHint" class="ml-1 text-xs text-gray-500 dark:text-gray-400">{{ adHint }}</p>
  </fieldset>
</template>
