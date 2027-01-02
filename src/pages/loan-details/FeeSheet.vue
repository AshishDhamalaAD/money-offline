<script setup>
import { ref, watch } from "vue"

import { useLoanStore } from "@/store/loanStore"
import { useLoanAction } from "@/composables/useLoanAction"
import BaseBottomSheet from "@/components/common/BaseBottomSheet.vue"
import BaseButton from "@/components/common/BaseButton.vue"
import BaseError from "@/components/common/BaseError.vue"
import BaseInput from "@/components/common/BaseInput.vue"
import DualDateInput from "@/components/common/DualDateInput.vue"

const props = defineProps({
  bookId: { type: Number, required: true },
  termId: { type: String, required: true },
  show: Boolean,
  fee: { type: Object, default: null },
  today: { type: String, required: true },
})
const emit = defineEmits(["close"])

const loanStore = useLoanStore()
const { error, busy, run } = useLoanAction()
const form = ref({ name: "", amount: "", date: "" })

watch(
  () => props.show,
  (show) => {
    error.value = ""
    if (show) form.value = props.fee ? { ...props.fee } : { name: "", amount: "", date: props.today }
  },
  { immediate: true },
)

async function save() {
  if (!form.value.name.trim() || form.value.amount === "") {
    error.value = "Enter a name and an amount."
    return
  }
  if (await run(() => loanStore.saveFee(props.bookId, props.termId, form.value))) emit("close")
}

async function remove() {
  if (await run(() => loanStore.deleteFee(props.bookId, props.termId, props.fee.id))) emit("close")
}
</script>

<template>
  <BaseBottomSheet
    :model-value="show"
    :title="fee ? 'Edit fee' : 'Add fee'"
    initial-focus="input"
    :dismissible="!busy"
    @close="emit('close')"
  >
    <form class="space-y-4 pb-2" @submit.prevent="save">
      <BaseError :message="error" action-label="" />
      <BaseInput v-model="form.name" label="Name" placeholder="e.g. Share release fee" required />
      <BaseInput v-model="form.amount" type="number" step="any" min="0" label="Amount" required />
      <DualDateInput v-model="form.date" label="Date paid" required />
      <div class="flex gap-3">
        <BaseButton v-if="fee" variant="secondary" block :disabled="busy" @click="remove">Delete fee</BaseButton>
        <BaseButton type="submit" block :loading="busy">Save fee</BaseButton>
      </div>
    </form>
  </BaseBottomSheet>
</template>
