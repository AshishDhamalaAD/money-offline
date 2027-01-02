<script setup>
import { computed, ref } from "vue"

import { loanMoney, profitClass, profitWord, signedMoney } from "@/utils/loanFormat"

const props = defineProps({ result: { type: Object, required: true } })

const open = ref(false)

const rows = computed(() => {
  const { result } = props
  return [
    ["Cash left", result.cash],
    ["Shares, after estimated selling costs", result.shareValue],
    ["Loan to repay", -result.loanOwed],
    ["Interest owed so far", -result.interestOwed],
    ["Paid from your own pocket", -result.ownPocket],
    ["Money you put in", -result.moneyIn],
    ["Money you took out", result.moneyOut],
  ].filter(([, value], index) => index < 2 || value)
})
</script>

<template>
  <section class="rounded-sm bg-white p-4 shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
    <h3 class="text-sm font-semibold text-gray-900 dark:text-gray-100">If you closed everything today</h3>
    <p class="mt-1 flex flex-wrap items-baseline gap-x-2">
      <span :class="['text-3xl font-bold', profitClass(result.result)]">{{ signedMoney(result.result) }}</span>
      <span :class="['text-sm font-semibold', profitClass(result.result)]">{{ profitWord(result.result) }}</span>
    </p>
    <p class="text-xs text-gray-500 dark:text-gray-400">After interest, fees, sales and dividends</p>

    <dl class="mt-4 grid grid-cols-2 gap-4">
      <div class="min-w-0">
        <dt class="text-xs text-gray-500 dark:text-gray-400">Cash left</dt>
        <dd class="truncate text-lg font-semibold text-gray-900 dark:text-gray-50">{{ loanMoney(result.cash) }}</dd>
      </div>
      <div class="min-w-0">
        <dt class="text-xs text-gray-500 dark:text-gray-400">Shares today</dt>
        <dd class="truncate text-lg font-semibold text-gray-900 dark:text-gray-50">{{ loanMoney(result.shareValue) }}</dd>
      </div>
    </dl>

    <p v-if="result.ownPocket" class="mt-3 text-sm text-amber-700 dark:text-amber-300">
      You have used {{ loanMoney(result.ownPocket) }} more than the loan money. It counts as paid from your own pocket.
    </p>
    <p v-if="result.missingPrices.length" class="mt-3 text-sm text-amber-700 dark:text-amber-300">
      No price yet for {{ result.missingPrices.join(", ") }}, so {{ result.missingPrices.length === 1 ? "it counts" : "they count" }} at
      what you paid.
    </p>

    <p v-if="result.neededByEnd" class="mt-3 text-sm text-gray-700 dark:text-gray-200">
      <template v-if="result.neededNow">
        Your shares must earn <strong>{{ loanMoney(result.neededNow) }}</strong> more to cover all interest and fees so far, or
      </template>
      <template v-else>All interest and fees so far are covered. Your shares must earn </template>
      <strong>{{ loanMoney(result.neededByEnd) }}</strong> {{ result.neededNow ? "" : "more " }}to cover the full loan year.
    </p>
    <p v-else class="mt-3 text-sm text-gray-700 dark:text-gray-200">Your shares already cover the full loan year's interest and fees.</p>

    <button
      type="button"
      class="mt-3 rounded-sm text-sm font-medium text-indigo-600 dark:text-indigo-300"
      :aria-expanded="open"
      @click="open = !open"
    >
      {{ open ? "Hide how this is worked out" : "See how this is worked out" }}
    </button>
    <dl v-if="open" class="mt-3 space-y-2 border-t border-gray-100 pt-3 text-sm dark:border-gray-800">
      <div v-for="[label, value] in rows" :key="label" class="flex justify-between gap-3">
        <dt class="text-gray-500 dark:text-gray-400">{{ label }}</dt>
        <dd class="shrink-0 font-medium text-gray-900 dark:text-gray-100">{{ loanMoney(value) }}</dd>
      </div>
      <div class="flex justify-between gap-3 border-t border-gray-100 pt-2 font-semibold dark:border-gray-800">
        <dt class="text-gray-900 dark:text-gray-100">{{ profitWord(result.result) }}</dt>
        <dd :class="['shrink-0', profitClass(result.result)]">{{ signedMoney(result.result) }}</dd>
      </div>
    </dl>
  </section>
</template>
