<script setup>
import { computed, onMounted, ref } from "vue"

import { buildResult, replayTrades } from "@/utils/shareTrades"
import { useSharePrices } from "@/composables/useSharePrices"
import BaseButton from "@/components/common/BaseButton.vue"
import FinishedProfit from "@/pages/loan-details/shares/FinishedProfit.vue"
import HoldingSheet from "@/pages/loan-details/shares/HoldingSheet.vue"
import HoldingsList from "@/pages/loan-details/shares/HoldingsList.vue"
import ResultCard from "@/pages/loan-details/shares/ResultCard.vue"
import TradeHistory from "@/pages/loan-details/shares/TradeHistory.vue"
import TradeSheet from "@/pages/loan-details/shares/TradeSheet.vue"

const props = defineProps({
  bookId: { type: Number, required: true },
  loan: { type: Object, required: true },
  term: { type: Object, required: true },
  today: { type: String, required: true },
})
const emit = defineEmits(["notify"])

const { market, loading, update, updateIfOld } = useSharePrices()
onMounted(updateIfOld)

const trades = computed(() => props.loan.trades || [])
const result = computed(() => buildResult(props.loan, market.value.prices, props.today))
const profits = computed(() => Object.fromEntries(replayTrades(trades.value).sales.map((sale) => [sale.id, sale.profit])))

// The open company is kept by symbol, so the sheet always shows saved values.
const openSymbol = ref("")
const holding = computed(() => result.value.holdings.find((item) => item.symbol === openSymbol.value) || null)
const holdingTrades = computed(() => trades.value.filter((trade) => trade.symbol === openSymbol.value).sort((a, b) => b.date.localeCompare(a.date)))

const draft = ref(null)
const choosing = ref(false)

function record(entry, choose = false) {
  openSymbol.value = ""
  choosing.value = choose
  draft.value = { ...entry }
}

async function updatePrices() {
  const problem = await update()
  if (problem) emit("notify", problem)
  else emit("notify", "Prices updated.", "success")
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex gap-3">
      <BaseButton block @click="record({ type: 'buy' })">Buy shares</BaseButton>
      <BaseButton variant="secondary" block @click="record({ type: 'dividend' }, true)">Add other</BaseButton>
    </div>

    <ResultCard :result="result" />
    <HoldingsList
      :holdings="result.holdings"
      :market="market"
      :loading="loading"
      @open="openSymbol = $event"
      @sell="record({ type: 'sell', symbol: $event })"
      @update="updatePrices"
    />
    <FinishedProfit :loan="loan" :term="term" :today="today" />
    <TradeHistory v-if="trades.length" :trades="trades" :profits="profits" @edit="record" />

    <HoldingSheet
      :book-id="bookId"
      :holding="holding"
      :trades="holdingTrades"
      :profits="profits"
      :source="market.source"
      @close="openSymbol = ''"
      @record="record"
      @edit="record"
    />
    <TradeSheet
      :book-id="bookId"
      :loan="loan"
      :market="market"
      :today="today"
      :draft="draft"
      :choose="choosing"
      @close="draft = null"
    />
  </div>
</template>
