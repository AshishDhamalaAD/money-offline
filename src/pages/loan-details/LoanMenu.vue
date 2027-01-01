<script setup>
import { computed, ref } from "vue"
import { useRouter } from "vue-router"

import { useLoanStore } from "@/store/loanStore"
import { useLoanAction } from "@/composables/useLoanAction"
import { useLoanExport } from "@/composables/useLoanExport"
import BaseBottomSheet from "@/components/common/BaseBottomSheet.vue"
import DeleteBook from "@/pages/book-details/DeleteBook.vue"

const props = defineProps({
  modelValue: { type: Boolean, required: true },
  book: { type: Object, required: true },
  term: { type: Object, required: true },
  state: { type: String, required: true },
  today: { type: String, required: true },
})
const emit = defineEmits(["update:modelValue", "notify", "renew", "repaid"])

const router = useRouter()
const loanStore = useLoanStore()
const { error, run } = useLoanAction()
const { buildCsvFile, buildPdfFile, shareOrDownload } = useLoanExport()
const exporting = ref(false)

function close() {
  emit("update:modelValue", false)
}

function edit() {
  close()
  router.push({ name: "loan-edit", params: { id: props.book.id, termId: props.term.id } })
}

async function exportFile(build) {
  if (exporting.value) return
  exporting.value = true
  try {
    const result = await shareOrDownload(await build(props.book, props.term, props.today))
    close()
    if (result === "downloaded") emit("notify", "File downloaded.", "success")
  } catch (failure) {
    console.error("Could not export the loan", failure)
    close()
    emit("notify", "Could not create the file. Try again.")
  } finally {
    exporting.value = false
  }
}

async function undoRepaid() {
  const saved = await run(() => loanStore.setRepaid(props.book.id, props.term.id, null))
  close()
  if (!saved) emit("notify", error.value)
}

function then(event) {
  close()
  emit(event)
}

const items = computed(() => [
  { label: "Edit loan and name", action: edit },
  ...(props.state === "matured"
    ? [
        { label: "Renew loan", action: () => then("renew") },
        { label: "Mark as repaid", action: () => then("repaid") },
      ]
    : []),
  ...(props.state === "repaid"
    ? [
        { label: "Add a new loan", action: () => then("renew") },
        { label: "Undo repaid", action: undoRepaid },
      ]
    : []),
  { label: "Export PDF", action: () => exportFile(buildPdfFile) },
  { label: "Export CSV", action: () => exportFile(buildCsvFile) },
])
</script>

<template>
  <BaseBottomSheet
    :model-value="modelValue"
    title="Loan options"
    :dismissible="!exporting"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-1 pb-2">
      <button
        v-for="item in items"
        :key="item.label"
        type="button"
        :disabled="exporting"
        class="block w-full rounded-sm px-3 py-3 text-left text-base font-medium text-gray-900 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-100 dark:hover:bg-gray-800"
        @click="item.action"
      >
        {{ item.label }}
      </button>
      <div class="border-t border-gray-100 px-3 pt-3 dark:border-gray-800">
        <DeleteBook :book-id="book.id" />
      </div>
    </div>
  </BaseBottomSheet>
</template>
