<script setup>
import { ref, watch } from "vue"

import { roundAmount } from "@/utils/dateUtils"
import { bsDate, loanMoney } from "@/utils/loanFormat"
import { useLoanStore } from "@/store/loanStore"
import { useLoanAction } from "@/composables/useLoanAction"
import BaseBottomSheet from "@/components/common/BaseBottomSheet.vue"
import BaseButton from "@/components/common/BaseButton.vue"
import BaseError from "@/components/common/BaseError.vue"
import BaseInput from "@/components/common/BaseInput.vue"
import DualDateInput from "@/components/common/DualDateInput.vue"

const props = defineProps({
  bookId: { type: Number, required: true },
  term: { type: Object, required: true },
  quarter: { type: Object, default: null },
  today: { type: String, required: true },
})
const emit = defineEmits(["close"])

const loanStore = useLoanStore()
const { error, busy, run } = useLoanAction()
const form = ref({ amount: "", date: "" })

watch(
  () => props.quarter,
  (quarter) => {
    error.value = ""
    if (!quarter) return
    form.value = quarter.payment
      ? { ...quarter.payment }
      : { amount: roundAmount(quarter.total), date: props.today }
  },
  { immediate: true },
)

async function save() {
  const { key } = props.quarter
  if (await run(() => loanStore.savePayment(props.bookId, props.term.id, key, form.value))) emit("close")
}

async function undo() {
  if (await run(() => loanStore.removePayment(props.bookId, props.term.id, props.quarter.key))) emit("close")
}
</script>

<template>
  <BaseBottomSheet
    :model-value="!!quarter"
    :title="quarter?.payment ? 'Edit interest payment' : 'Mark interest as paid'"
    initial-focus="input"
    :dismissible="!busy"
    @close="emit('close')"
  >
    <form v-if="quarter" class="space-y-4 pb-2" @submit.prevent="save">
      <BaseError :message="error" action-label="" />
      <p class="text-sm text-gray-600 dark:text-gray-300">
        Quarter to {{ bsDate(quarter.dueDate) }}. Calculated interest is {{ loanMoney(quarter.total) }}. Change the
        amount if the bank took something different.
      </p>
      <p v-if="quarter.estimated" class="text-sm text-amber-700 dark:text-amber-300">
        This amount uses an estimated rate. Check it against the bank before saving.
      </p>
      <BaseInput v-model="form.amount" type="number" step="any" min="0" label="Amount paid" required />
      <DualDateInput v-model="form.date" label="Date paid" required />
      <div class="flex gap-3">
        <BaseButton v-if="quarter.payment" variant="secondary" block :disabled="busy" @click="undo">Undo payment</BaseButton>
        <BaseButton type="submit" block :loading="busy">Save payment</BaseButton>
      </div>
    </form>
  </BaseBottomSheet>
</template>
