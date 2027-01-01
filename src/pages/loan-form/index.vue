<script setup>
import { computed, onMounted, ref } from "vue"
import { useRoute, useRouter } from "vue-router"

import { isLoanBook } from "@/utils/shareLoan"
import { useBookStore } from "@/store/bookStore"
import { useLoanStore } from "@/store/loanStore"
import { useLoanForm } from "@/composables/useLoanForm"
import { usePageFeedback } from "@/composables/usePageFeedback"
import { useToday } from "@/composables/useToday"
import IconTrash from "@/assets/icons/IconTrash.vue"
import BaseConfirm from "@/components/common/BaseConfirm.vue"
import BaseError from "@/components/common/BaseError.vue"
import BaseToast from "@/components/common/BaseToast.vue"
import FixedSaveButton from "@/components/common/FixedSaveButton.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import PageLayout from "@/components/layout/PageLayout.vue"
import LoanBasics from "@/pages/loan-form/LoanBasics.vue"
import LoanFees from "@/pages/loan-form/LoanFees.vue"
import LoanPayments from "@/pages/loan-form/LoanPayments.vue"
import LoanRates from "@/pages/loan-form/LoanRates.vue"

const { operationError, operationBusy, operationReady, operationAction, retryOperation, runOperation } = usePageFeedback()

const route = useRoute()
const router = useRouter()
const bookStore = useBookStore()
const loanStore = useLoanStore()
const today = useToday()
const loanForm = useLoanForm(today)
const { form, loan, touched, schedule, rateMonths, finishedQuarters, draft, problem } = loanForm

const bookId = route.params.id ? Number(route.params.id) : null
const termId = route.params.termId || null
const showDelete = ref(false)
const toast = ref("")

const title = computed(() => {
  if (!bookId) return "New Share Loan"
  if (termId) return "Edit Share Loan"
  return form.value.kind === "renewal" ? "Renew Loan" : "New Loan Term"
})

const backRoute = computed(() => (bookId ? { name: "loan-details", params: { id: bookId } } : { name: "dashboard" }))

onMounted(() => {
  window.scrollTo(0, 0)
  return runOperation(async () => {
    if (!bookId) {
      form.value.name = String(window.history.state?.loanName || "")
      return
    }
    const book = await bookStore.getBook(bookId)
    if (!isLoanBook(book)) throw new Error("This loan is no longer available")
    if (termId) loanForm.loadTerm(book, termId)
    else loanForm.loadRenewal(book)
  }, "Could not load this loan.", true)
})

function save() {
  if (problem.value) {
    toast.value = problem.value
    return
  }
  toast.value = ""
  return runOperation(async () => {
    const { name, bank } = form.value
    let id = bookId
    if (!bookId) id = await loanStore.createLoan({ name, bank, term: draft.value })
    else if (termId) await loanStore.updateTerm(bookId, termId, draft.value, { name, bank })
    else await loanStore.addTerm(bookId, draft.value, { name, bank })
    router.replace({ name: "loan-details", params: { id } })
  }, "Could not save this loan.")
}

function deleteTerm() {
  return runOperation(async () => {
    await loanStore.deleteTerm(bookId, termId)
    showDelete.value = false
    router.replace(backRoute.value)
  }, "Could not delete this loan term.")
}
</script>

<template>
  <PageLayout>
    <PageHeader :title="title" :back-route="backRoute">
      <template #actions>
        <button
          v-if="termId && loan.terms.length > 1"
          type="button"
          aria-label="Delete this loan term"
          class="rounded-lg px-3 py-1.5 text-red-600 transition-colors hover:bg-red-50 dark:hover:bg-red-900/20"
          @click="showDelete = true"
        >
          <IconTrash class="h-5 w-5" />
        </button>
      </template>
    </PageHeader>

    <main class="mx-auto max-w-2xl space-y-4 p-4">
      <BaseError :message="operationError" :action-label="operationAction" :busy="operationBusy" @retry="retryOperation" />
      <template v-if="operationReady">
        <LoanBasics :form="form" :touched="touched" :days="schedule.totals.days" />
        <LoanRates :form="form" :months="rateMonths" />
        <LoanFees :form="form" :touched="touched" />
        <LoanPayments
          v-if="finishedQuarters.length"
          :quarters="finishedQuarters"
          @change="loanForm.setPayment"
          @mark-all="loanForm.markAllPaid"
        />
      </template>
    </main>

    <FixedSaveButton :disabled="!operationReady" :loading="operationBusy" @click="save" />

    <BaseConfirm
      v-model="showDelete"
      title="Delete this loan term?"
      message="Its rates, fees and recorded payments are removed. Other terms in this book are kept. This cannot be undone."
      confirm-label="Delete"
      variant="danger"
      :loading="operationBusy"
      @confirm="deleteTerm"
    >
      <BaseError :message="operationError" action-label="" />
    </BaseConfirm>

    <BaseToast :show="!!toast" :message="toast" type="error" @close="toast = ''" />
  </PageLayout>
</template>
