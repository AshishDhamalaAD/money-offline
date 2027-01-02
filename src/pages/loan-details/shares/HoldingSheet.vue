<script setup>
import { computed, ref, watch } from "vue"

import { adDate, loanMoney, profitClass, shareCount, signedMoney } from "@/utils/loanFormat"
import { useShareTradeStore } from "@/store/shareTradeStore"
import { useLoanAction } from "@/composables/useLoanAction"
import BaseBottomSheet from "@/components/common/BaseBottomSheet.vue"
import BaseButton from "@/components/common/BaseButton.vue"
import BaseError from "@/components/common/BaseError.vue"
import BaseInput from "@/components/common/BaseInput.vue"
import TradeRows from "@/pages/loan-details/shares/TradeRows.vue"

const props = defineProps({
  bookId: { type: Number, required: true },
  holding: { type: Object, default: null },
  trades: { type: Array, required: true },
  profits: { type: Object, required: true },
  source: { type: String, default: "" },
})
const emit = defineEmits(["close", "record", "edit"])

const ACTIONS = [
  { type: "buy", label: "Buy more" },
  { type: "sell", label: "Sell" },
  { type: "dividend", label: "Dividend" },
  { type: "bonus", label: "Bonus shares" },
  { type: "right", label: "Right shares" },
]

const tradeStore = useShareTradeStore()
const { error, busy, run } = useLoanAction()
const price = ref("")

watch(
  () => props.holding?.symbol,
  () => {
    error.value = ""
    price.value = ""
  },
)

const rows = computed(() => {
  const { holding } = props
  const { sale } = holding
  return [
    ["Shares", shareCount(holding.quantity)],
    ["Total cost", loanMoney(holding.cost)],
    ["Average cost", loanMoney(holding.average)],
    ["Break-even price", loanMoney(holding.breakEven)],
    ...(sale
      ? [
          ["Value at this price", loanMoney(sale.gross)],
          ["Estimated selling charges", loanMoney(-sale.charges)],
          ["Estimated profit tax", loanMoney(-sale.tax)],
          ["You would receive about", loanMoney(sale.net)],
        ]
      : []),
    ...(holding.dividends ? [["Dividends received", loanMoney(holding.dividends)]] : []),
    ...(holding.sold ? [["Profit or loss on shares already sold", signedMoney(holding.sold)]] : []),
  ]
})

async function savePrice() {
  if (await run(() => tradeStore.setPrice(props.bookId, props.holding.symbol, price.value))) price.value = ""
}

function clearPrice() {
  return run(() => tradeStore.setPrice(props.bookId, props.holding.symbol, ""))
}
</script>

<template>
  <BaseBottomSheet :model-value="!!holding" :title="holding?.symbol" :dismissible="!busy" @close="emit('close')">
    <div v-if="holding" class="space-y-5 pb-2">
      <div class="text-center">
        <p class="text-2xl font-bold text-gray-900 dark:text-gray-50">{{ holding.price ? loanMoney(holding.price.price) : "No price yet" }}</p>
        <p v-if="holding.price" class="text-xs text-gray-500 dark:text-gray-400">
          {{ holding.price.manual ? "Typed by you" : source }}, {{ adDate(holding.price.date) }}
        </p>
        <p v-if="holding.price" :class="['mt-1 text-sm font-semibold', profitClass(holding.profit)]">{{ signedMoney(holding.profit) }} if sold now</p>
      </div>

      <div class="flex flex-wrap justify-center gap-2">
        <BaseButton
          v-for="action in ACTIONS"
          :key="action.type"
          size="sm"
          :variant="action.type === 'sell' ? 'primary' : 'secondary'"
          @click="emit('record', { type: action.type, symbol: holding.symbol })"
        >
          {{ action.label }}
        </BaseButton>
      </div>

      <dl class="space-y-2 text-sm">
        <div v-for="[label, value] in rows" :key="label" class="flex justify-between gap-3">
          <dt class="text-gray-500 dark:text-gray-400">{{ label }}</dt>
          <dd class="shrink-0 font-medium text-gray-900 dark:text-gray-100">{{ value }}</dd>
        </div>
      </dl>

      <form class="space-y-3 border-t border-gray-100 pt-4 dark:border-gray-800" @submit.prevent="savePrice">
        <BaseError :message="error" action-label="" />
        <BaseInput v-model="price" type="number" step="any" min="0" label="Type today's price" required />
        <div class="flex gap-3">
          <BaseButton v-if="holding.price?.manual" variant="secondary" block :disabled="busy" @click="clearPrice">Remove typed price</BaseButton>
          <BaseButton type="submit" variant="outline" block :loading="busy">Save price</BaseButton>
        </div>
        <p class="text-xs text-gray-500 dark:text-gray-400">It is used until newer prices are fetched.</p>
      </form>

      <div class="-mx-4 border-t border-gray-100 pt-4 dark:border-gray-800">
        <h4 class="px-4 text-sm font-semibold text-gray-900 dark:text-gray-100">{{ holding.symbol }} entries</h4>
        <TradeRows :trades="trades" :profits="profits" @edit="emit('edit', $event)" />
      </div>
    </div>
  </BaseBottomSheet>
</template>
