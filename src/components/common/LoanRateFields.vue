<script setup>
// Base and final rate side by side. Typing one fills in the other from the
// agreed extra rate. The model remembers which one was typed.
import { computed } from "vue"

import { resolveRate } from "@/utils/shareLoan"
import BaseInput from "@/components/common/BaseInput.vue"

const props = defineProps({
  modelValue: { type: Object, default: null },
  extraRate: { type: [String, Number], default: 0 },
  monthName: { type: String, required: true },
  required: Boolean,
})

const emit = defineEmits(["update:modelValue"])

const rate = computed(() => resolveRate(props.modelValue, props.extraRate))

// Keep the typed text as it is, so "7." is not rewritten while typing.
function shown(field) {
  if (props.modelValue?.typed === field) return props.modelValue.value
  return rate.value?.[field] ?? ""
}

function update(field, value) {
  emit("update:modelValue", { value, typed: field })
}
</script>

<template>
  <div class="grid grid-cols-2 gap-3">
    <BaseInput
      :model-value="shown('base')"
      type="number"
      step="any"
      min="0"
      label="Base rate %"
      :aria-label="`${monthName} base rate %`"
      :required="required"
      @update:model-value="update('base', $event)"
    />
    <BaseInput
      :model-value="shown('final')"
      type="number"
      step="any"
      min="0"
      label="Final rate %"
      :aria-label="`${monthName} final rate %`"
      :required="required"
      @update:model-value="update('final', $event)"
    />
  </div>
</template>
