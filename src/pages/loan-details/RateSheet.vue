<script setup>
import { ref, watch } from "vue"

import { adDate } from "@/utils/loanFormat"
import { monthLabel } from "@/utils/shareLoan"
import { useLoanStore } from "@/store/loanStore"
import { useLoanAction } from "@/composables/useLoanAction"
import BaseBottomSheet from "@/components/common/BaseBottomSheet.vue"
import BaseButton from "@/components/common/BaseButton.vue"
import BaseError from "@/components/common/BaseError.vue"
import LoanRateFields from "@/components/common/LoanRateFields.vue"

const props = defineProps({
  bookId: { type: Number, required: true },
  term: { type: Object, required: true },
  month: { type: Object, default: null },
})
const emit = defineEmits(["close"])

const loanStore = useLoanStore()
const { error, busy, run } = useLoanAction()
const entry = ref(null)

watch(
  () => props.month,
  (month) => {
    error.value = ""
    const saved = month && props.term.rates[month.key]
    entry.value = saved ? { ...saved } : { value: "", typed: "base" }
  },
  { immediate: true },
)

async function save() {
  if (await run(() => loanStore.setRate(props.bookId, props.term.id, props.month.key, entry.value))) emit("close")
}
</script>

<template>
  <BaseBottomSheet
    :model-value="!!month"
    :title="month ? `${monthLabel(month.key)} rate` : ''"
    initial-focus="input"
    :dismissible="!busy"
    @close="emit('close')"
  >
    <form v-if="month" class="space-y-4 pb-2" @submit.prevent="save">
      <BaseError :message="error" action-label="" />
      <p class="text-sm text-gray-600 dark:text-gray-300">
        Applies from {{ adDate(month.start) }} to {{ adDate(month.end) }} only. Your agreed extra rate is
        {{ term.extra_rate }}%.
      </p>
      <LoanRateFields v-model="entry" :extra-rate="term.extra_rate" :month-name="monthLabel(month.key)" />
      <p v-if="term.payments[month.quarterKey]" class="text-sm text-amber-700 dark:text-amber-300">
        This quarter is already paid. The payment you recorded stays the same.
      </p>
      <BaseButton type="submit" block :loading="busy">Save rate</BaseButton>
    </form>
  </BaseBottomSheet>
</template>
