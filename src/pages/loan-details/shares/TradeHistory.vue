<script setup>
import { computed, ref } from "vue"

import { sortTrades } from "@/utils/shareTrades"
import BaseSelect from "@/components/common/BaseSelect.vue"
import TradeRows from "@/pages/loan-details/shares/TradeRows.vue"

const props = defineProps({
  trades: { type: Array, required: true },
  profits: { type: Object, required: true },
})
defineEmits(["edit"])

const ALL = "all"
const company = ref(ALL)
const companies = computed(() => [...new Set(props.trades.map((trade) => trade.symbol).filter(Boolean))].sort())
const options = computed(() => [
  { value: ALL, label: "All entries" },
  ...companies.value.map((symbol) => ({ value: symbol, label: symbol })),
])
// Deleting a company's last entry must not leave an empty filter behind.
const selected = computed(() => (companies.value.includes(company.value) ? company.value : ALL))
const rows = computed(() =>
  sortTrades(props.trades)
    .filter((trade) => selected.value === ALL || trade.symbol === selected.value)
    .reverse(),
)
</script>

<template>
  <section class="overflow-hidden rounded-sm bg-white shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
    <div class="flex items-center justify-between gap-3 p-4">
      <h3 class="text-sm font-semibold text-gray-900 dark:text-gray-100">History</h3>
      <BaseSelect v-if="companies.length > 1" v-model="company" class="w-40" :options="options" aria-label="Filter history by company" />
    </div>
    <TradeRows class="border-t border-gray-100 dark:border-gray-800" :trades="rows" :profits="profits" @edit="$emit('edit', $event)" />
  </section>
</template>
