<script setup>
import { computed, ref, useId, watch } from "vue"

import { loanMoney, profitClass, profitWord, shareCount, signedMoney } from "@/utils/loanFormat"
import { TRADE_TYPES, cleanSymbol, previewTrade } from "@/utils/shareTrades"
import { useShareTradeStore } from "@/store/shareTradeStore"
import { useLoanAction } from "@/composables/useLoanAction"
import BaseBottomSheet from "@/components/common/BaseBottomSheet.vue"
import BaseButton from "@/components/common/BaseButton.vue"
import BaseConfirm from "@/components/common/BaseConfirm.vue"
import BaseError from "@/components/common/BaseError.vue"
import BaseInput from "@/components/common/BaseInput.vue"
import BaseSelect from "@/components/common/BaseSelect.vue"
import DualDateInput from "@/components/common/DualDateInput.vue"

const props = defineProps({
  bookId: { type: Number, required: true },
  loan: { type: Object, required: true },
  market: { type: Object, required: true },
  today: { type: String, required: true },
  // The entry to edit, or { type, symbol } for a new one. Null keeps it closed.
  draft: { type: Object, default: null },
  // Offers the less common entry types in one list.
  choose: Boolean,
})
const emit = defineEmits(["close"])

const OTHER_TYPES = ["dividend", "bonus", "right", "deposit", "withdraw"].map((value) => ({ value, label: TRADE_TYPES[value].label }))
const TITLES = { buy: "Buy shares", sell: "Sell shares", right: "Right shares", bonus: "Bonus shares", dividend: "Cash dividend" }
const AMOUNTS = { buy: "Total paid", right: "Total paid", sell: "Total received", dividend: "Amount received" }
const HINTS = {
  buy: "Use the final amount from the broker bill, with all charges included.",
  right: "Use the full amount you paid for the right shares.",
  sell: "Use the final amount you received, after charges and tax.",
  bonus: "Bonus shares add to what you hold at no cost, so your average cost falls.",
  dividend: "Use the amount after tax. It is added to the cash left.",
  deposit: "Your own money added to the loan cash. It does not count as profit.",
  withdraw: "Money moved out of the loan cash. It does not count as a loss.",
}

const tradeStore = useShareTradeStore()
const { error, busy, run } = useLoanAction()
const listId = useId()
const form = ref({})
const savedText = ref("")
const confirming = ref(false)

function emptyForm(values = {}) {
  return { type: "buy", symbol: "", quantity: "", amount: "", date: props.today, ...values }
}

watch(
  () => props.draft,
  (draft) => {
    error.value = ""
    savedText.value = ""
    confirming.value = false
    if (draft) form.value = emptyForm(draft)
  },
  { immediate: true },
)

const editing = computed(() => !!props.draft?.id)
const type = computed(() => TRADE_TYPES[form.value.type] || TRADE_TYPES.buy)
const title = computed(() => {
  if (editing.value) return `Edit ${type.value.label.toLowerCase()}`
  return props.choose ? "Add other entry" : TITLES[form.value.type]
})
// A sale always starts from shares you hold, so its company is fixed.
const fixedSymbol = computed(() => form.value.type === "sell")
const symbols = computed(() =>
  [...new Set([...(props.loan.trades || []).map((trade) => trade.symbol).filter(Boolean), ...Object.keys(props.market.prices)])].sort(),
)
const preview = computed(() => previewTrade(props.loan, form.value, props.market.prices, props.today))
const isShort = computed(() => type.value.cash < 0 && Number(form.value.amount) > 0 && preview.value.balance < 0)

async function save(another = false) {
  savedText.value = ""
  if (!(await run(() => tradeStore.saveTrade(props.bookId, form.value)))) return
  if (!another) return emit("close")
  const { type: savedType, date } = form.value
  const symbol = cleanSymbol(form.value.symbol)
  savedText.value = `Saved ${TRADE_TYPES[savedType].label.toLowerCase()}${symbol ? ` - ${symbol}` : ""}. Add the next one.`
  form.value = emptyForm({ type: savedType, symbol, date })
}

async function remove() {
  const removed = await run(() => tradeStore.deleteTrade(props.bookId, form.value.id))
  confirming.value = false
  if (removed) emit("close")
}
</script>

<template>
  <BaseBottomSheet :model-value="!!draft" :title="title" initial-focus="input, select" :dismissible="!busy" @close="emit('close')">
    <form v-if="draft" class="space-y-4 pb-2" @submit.prevent="save(false)">
      <BaseError :message="error" action-label="" />
      <p v-if="savedText" role="status" class="text-sm font-medium text-green-700 dark:text-green-300">{{ savedText }}</p>

      <BaseSelect v-if="choose && !editing" v-model="form.type" label="What happened?" :options="OTHER_TYPES" />

      <p v-if="fixedSymbol" class="text-sm text-gray-700 dark:text-gray-200">
        <strong>{{ form.symbol }}</strong><template v-if="form.date"> - you held {{ shareCount(preview.available) }} on this date</template>
      </p>
      <template v-else-if="type.symbol">
        <BaseInput
          v-model="form.symbol"
          label="Stock symbol"
          placeholder="e.g. NABIL"
          autocapitalize="characters"
          autocomplete="off"
          :list="listId"
          required
        />
        <datalist :id="listId">
          <option v-for="symbol in symbols" :key="symbol" :value="symbol" />
        </datalist>
      </template>

      <div v-if="type.quantity" class="flex items-end gap-2">
        <div class="min-w-0 flex-1">
          <BaseInput v-model="form.quantity" type="number" inputmode="numeric" step="1" min="1" label="Number of shares" required />
        </div>
        <BaseButton v-if="fixedSymbol && preview.available" variant="secondary" @click="form.quantity = preview.available">Sell all</BaseButton>
      </div>

      <BaseInput v-if="type.amount" v-model="form.amount" type="number" step="any" min="0" :label="AMOUNTS[form.type] || 'Amount'" required />
      <p class="text-xs text-gray-500 dark:text-gray-400">{{ HINTS[form.type] }}</p>
      <DualDateInput v-model="form.date" required />

      <div v-if="type.amount" class="space-y-1 rounded-sm bg-gray-50 p-3 text-sm text-gray-700 dark:bg-gray-800 dark:text-gray-200" aria-live="polite">
        <p v-if="preview.estimate">About {{ loanMoney(preview.estimate.net) }} at the latest price of {{ loanMoney(preview.estimate.price) }}</p>
        <p v-if="preview.perShare && type.quantity">{{ loanMoney(preview.perShare) }} per share</p>
        <p v-if="preview.profit !== null" :class="['font-semibold', profitClass(preview.profit)]">
          {{ profitWord(preview.profit) }} {{ signedMoney(preview.profit) }}
        </p>
        <p v-if="isShort" class="text-amber-700 dark:text-amber-300">
          This is more than the cash left. {{ loanMoney(-preview.balance) }} will count as paid from your own pocket.
        </p>
        <p v-else>Cash left after this: {{ loanMoney(Math.max(0, preview.balance)) }}</p>
      </div>

      <div class="flex gap-3">
        <BaseButton v-if="editing" variant="secondary" block :disabled="busy" @click="confirming = true">Delete entry</BaseButton>
        <BaseButton v-else-if="!fixedSymbol" variant="secondary" block :disabled="busy" @click="save(true)">Save and add another</BaseButton>
        <BaseButton type="submit" block :loading="busy">Save</BaseButton>
      </div>
    </form>

    <BaseConfirm
      v-model="confirming"
      title="Delete this entry?"
      message="Your holdings, cash left and profit will be worked out again without it."
      confirm-label="Delete entry"
      variant="danger"
      :loading="busy"
      @confirm="remove"
    />
  </BaseBottomSheet>
</template>
