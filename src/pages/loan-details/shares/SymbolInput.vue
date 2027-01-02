<script setup>
// Stock symbol with a few tappable matches. The price list has hundreds of
// companies, so it is never put on the page as a whole. Any symbol can be typed.
import { computed } from "vue"

import { cleanSymbol, suggestSymbols } from "@/utils/shareTrades"
import BaseInput from "@/components/common/BaseInput.vue"

const props = defineProps({
  modelValue: { type: String, default: "" },
  trades: { type: Array, required: true },
  prices: { type: Object, required: true },
})
defineEmits(["update:modelValue"])

const listed = computed(() => Object.keys(props.prices).sort())
const typed = computed(() => cleanSymbol(props.modelValue))
const matches = computed(() => suggestSymbols(typed.value, props.trades, listed.value))
// A company that did not trade lately can be missing, so this is only a hint.
const unknown = computed(() => typed.value && listed.value.length && !matches.value.length && !props.prices[typed.value])
</script>

<template>
  <div>
    <BaseInput
      :model-value="modelValue"
      label="Stock symbol"
      placeholder="e.g. NABIL"
      autocapitalize="characters"
      autocomplete="off"
      required
      @update:model-value="$emit('update:modelValue', $event)"
    />
    <!-- The height is kept, so the fields below don't move while typing. -->
    <div class="no-scrollbar mt-2 flex h-9 items-center gap-2 overflow-x-auto" role="group" aria-label="Matching companies">
      <button
        v-for="symbol in matches"
        :key="symbol"
        type="button"
        class="shrink-0 rounded-full bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-900/40 dark:text-indigo-100 dark:hover:bg-indigo-900/60"
        @click="$emit('update:modelValue', symbol)"
      >
        {{ symbol }}
      </button>
      <p v-if="unknown" class="ml-1 text-xs text-gray-500 dark:text-gray-400">Not in the price list. Check the spelling, or save it as it is.</p>
    </div>
  </div>
</template>
