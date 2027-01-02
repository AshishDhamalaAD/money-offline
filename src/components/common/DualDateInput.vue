<script setup>
// The same day on both calendars: typing either one fills in the other. The
// v-model is an AD date-only string ("YYYY-MM-DD"), or "" while the English date
// is empty or only half typed, so an unfinished date can't be saved.
import { ref, watch } from "vue"

import BaseInput from "@/components/common/BaseInput.vue"
import BsDateInput from "@/components/common/BsDateInput.vue"
import { adToBs } from "@/utils/bikramSambat"
import { parseDateOnly } from "@/utils/recurrence"

const props = defineProps({
  modelValue: { type: String, default: "" },
  // Names the date on forms that have more than one.
  label: { type: String, default: "" },
  required: Boolean,
})
const emit = defineEmits(["update:modelValue"])

const english = ref("")
// The Nepali date keeps showing the last complete day while the other is typed.
const lastDay = ref("")

watch(
  () => props.modelValue,
  (value) => {
    if (!value) return
    english.value = value
    lastDay.value = value
  },
  { immediate: true },
)

// A year being typed passes through values like 0002, which have no Nepali date.
function setEnglish(value) {
  english.value = value
  emit("update:modelValue", value && adToBs(parseDateOnly(value)) ? value : "")
}

function setNepali(value) {
  english.value = value
  emit("update:modelValue", value)
}
</script>

<template>
  <fieldset class="min-w-0 space-y-3">
    <legend v-if="label" class="mb-2 ml-1 text-sm font-semibold text-gray-800 dark:text-gray-100">{{ label }}</legend>
    <BaseInput :model-value="english" type="date" label="English date (AD)" :required="required" @update:model-value="setEnglish" />
    <BsDateInput :model-value="lastDay" label="Nepali date (BS)" :required="required" hide-hint @update:model-value="setNepali" />
  </fieldset>
</template>
