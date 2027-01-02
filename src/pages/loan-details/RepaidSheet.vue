<script setup>
import { ref, watch } from "vue"

import { loanMoney } from "@/utils/loanFormat"
import { useLoanStore } from "@/store/loanStore"
import { useLoanAction } from "@/composables/useLoanAction"
import BaseBottomSheet from "@/components/common/BaseBottomSheet.vue"
import BaseButton from "@/components/common/BaseButton.vue"
import BaseError from "@/components/common/BaseError.vue"
import DualDateInput from "@/components/common/DualDateInput.vue"

const props = defineProps({
  bookId: { type: Number, required: true },
  term: { type: Object, required: true },
  show: Boolean,
  unpaid: { type: Number, default: 0 },
  today: { type: String, required: true },
})
const emit = defineEmits(["close"])

const loanStore = useLoanStore()
const { error, busy, run } = useLoanAction()
const date = ref("")

watch(
  () => props.show,
  (show) => {
    error.value = ""
    if (show) date.value = props.today
  },
  { immediate: true },
)

async function save() {
  // Saving no date would mean "not repaid".
  if (!date.value) {
    error.value = "Choose the date you repaid the loan."
    return
  }
  if (await run(() => loanStore.setRepaid(props.bookId, props.term.id, date.value))) emit("close")
}
</script>

<template>
  <BaseBottomSheet :model-value="show" title="Mark loan as repaid" :dismissible="!busy" @close="emit('close')">
    <form class="space-y-4 pb-2" @submit.prevent="save">
      <BaseError :message="error" action-label="" />
      <p class="text-sm text-gray-600 dark:text-gray-300">
        This records that you paid back the full {{ loanMoney(term.amount) }}. The history and totals are kept.
      </p>
      <p v-if="unpaid > 0" class="text-sm text-amber-700 dark:text-amber-300">
        {{ loanMoney(unpaid) }} of interest is not marked as paid yet. You can still do that afterwards.
      </p>
      <DualDateInput v-model="date" label="Date repaid" required />
      <BaseButton type="submit" block :loading="busy">Mark as repaid</BaseButton>
    </form>
  </BaseBottomSheet>
</template>
