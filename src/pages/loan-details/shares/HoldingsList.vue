<script setup>
import { adDate, loanMoney, profitClass, ratePercent, shareCount, signedMoney } from "@/utils/loanFormat"
import BaseButton from "@/components/common/BaseButton.vue"

defineProps({
  holdings: { type: Array, required: true },
  market: { type: Object, required: true },
  loading: Boolean,
})
defineEmits(["open", "sell", "update"])

const percent = (value) => `${value > 0 ? "+" : ""}${ratePercent(Math.round(value * 100) / 100)}`
</script>

<template>
  <section class="rounded-sm bg-white shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
    <div class="flex items-center justify-between gap-3 p-4">
      <div class="min-w-0">
        <h3 class="text-sm font-semibold text-gray-900 dark:text-gray-100">Shares you hold</h3>
        <p class="text-xs text-gray-500 dark:text-gray-400">
          {{ market.date ? `Prices from ${market.source}, ${adDate(market.date)}` : "No prices fetched yet" }}
        </p>
      </div>
      <BaseButton size="sm" variant="outline" class="shrink-0" :loading="loading" @click="$emit('update')">Update prices</BaseButton>
    </div>

    <p v-if="!holdings.length" class="border-t border-gray-100 px-4 py-6 text-center text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">
      You hold no shares right now. Record a buy to start.
    </p>
    <ul v-else class="divide-y divide-gray-100 border-t border-gray-100 dark:divide-gray-800 dark:border-gray-800">
      <li v-for="holding in holdings" :key="holding.symbol" class="flex items-center gap-2 pr-4 hover:bg-gray-50 dark:hover:bg-gray-800">
        <button
          type="button"
          class="flex min-w-0 flex-1 items-start justify-between gap-3 py-3 pl-4 text-left"
          :aria-label="`${holding.symbol} details`"
          @click="$emit('open', holding.symbol)"
        >
          <span class="min-w-0">
            <span class="block truncate text-sm font-medium text-gray-900 dark:text-gray-100">{{ holding.symbol }}</span>
            <span class="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">{{ shareCount(holding.quantity) }}</span>
            <span class="block text-xs text-gray-500 dark:text-gray-400">
              Cost {{ loanMoney(holding.average) }}<template v-if="holding.price"> · Now {{ loanMoney(holding.price.price) }}</template>
            </span>
          </span>
          <span class="shrink-0 text-right">
            <span class="block text-sm font-semibold text-gray-900 dark:text-gray-100">{{ loanMoney(holding.value) }}</span>
            <template v-if="holding.price">
              <span :class="['block text-xs font-medium', profitClass(holding.profit)]">{{ signedMoney(holding.profit) }}</span>
              <span v-if="holding.percent !== null" :class="['block text-xs', profitClass(holding.profit)]">{{ percent(holding.percent) }}</span>
            </template>
            <span v-else class="block text-xs text-amber-700 dark:text-amber-300">No price yet</span>
          </span>
        </button>
        <BaseButton size="sm" variant="secondary" class="shrink-0" :aria-label="`Sell ${holding.symbol}`" @click="$emit('sell', holding.symbol)">
          Sell
        </BaseButton>
      </li>
    </ul>
  </section>
</template>
