<script setup>
import { bsDate, loanMoney, profitClass, shareCount, signedMoney } from "@/utils/loanFormat"
import { TRADE_TYPES } from "@/utils/shareTrades"

defineProps({
  trades: { type: Array, required: true },
  // Profit of each sale, by entry id.
  profits: { type: Object, required: true },
})
defineEmits(["edit"])
</script>

<template>
  <ul class="divide-y divide-gray-100 dark:divide-gray-800">
    <li v-for="trade in trades" :key="trade.id">
      <button
        type="button"
        class="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
        @click="$emit('edit', trade)"
      >
        <span class="min-w-0">
          <span class="block truncate text-sm font-medium text-gray-900 dark:text-gray-100">
            {{ TRADE_TYPES[trade.type].label }}{{ trade.symbol ? ` - ${trade.symbol}` : "" }}
          </span>
          <span class="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
            {{ bsDate(trade.date) }}<template v-if="trade.quantity"> · {{ shareCount(trade.quantity) }}</template>
          </span>
        </span>
        <span class="shrink-0 text-right">
          <span v-if="trade.amount" class="block text-sm font-semibold text-gray-900 dark:text-gray-100">{{ loanMoney(trade.amount) }}</span>
          <span v-if="trade.id in profits" :class="['block text-xs font-medium', profitClass(profits[trade.id])]">
            {{ signedMoney(profits[trade.id]) }}
          </span>
        </span>
      </button>
    </li>
  </ul>
</template>
