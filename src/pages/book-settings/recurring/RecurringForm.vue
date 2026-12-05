<script setup>
import { usePageFeedback } from "@/composables/usePageFeedback"
import BaseError from "@/components/common/BaseError.vue"
import ResourceState from "@/components/common/ResourceState.vue"

import { ref, onMounted, computed, watch } from "vue"
import { useRoute, useRouter } from "vue-router"

import { db } from "@/db/dexie"
import { roundAmount } from "@/utils/dateUtils"
import { adToBs, bsNumber } from "@/utils/bikramSambat"
import { calendarSystem, isNepaliLocale } from "@/utils/locale"
import {
  CALENDARS,
  FREQUENCIES,
  describeRepeat,
  firstDueDate,
  formatDateOnly,
  normalizeCalendar,
  normalizeCustom,
  parseDateOnly,
  ruleSchedule,
  todayDateOnly,
} from "@/utils/recurrence"
import { useCategoryStore } from "@/store/categoryStore"
import { usePaymentModeStore } from "@/store/paymentModeStore"
import { useProductStore } from "@/store/productStore"
import { useRecurringStore } from "@/store/recurringStore"
import IconTrash from "@/assets/icons/IconTrash.vue"
import BaseConfirm from "@/components/common/BaseConfirm.vue"
import BaseInput from "@/components/common/BaseInput.vue"
import BaseSearchableSelect from "@/components/common/BaseSearchableSelect.vue"
import BsDateInput from "@/components/common/BsDateInput.vue"
import BaseToast from "@/components/common/BaseToast.vue"
import FixedSaveButton from "@/components/common/FixedSaveButton.vue"
import PageLayout from "@/components/layout/PageLayout.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import TransactionFields from "@/pages/transaction-form/TransactionFields.vue"
import CustomRepeatFields from "./CustomRepeatFields.vue"

const { operationError, operationBusy, operationReady, operationAction, retryOperation, runOperation } = usePageFeedback()

const route = useRoute()
const router = useRouter()
const categoryStore = useCategoryStore()
const paymentModeStore = usePaymentModeStore()
const productStore = useProductStore()
const recurringStore = useRecurringStore()

const bookId = parseInt(route.params.bookId)
const itemId = route.params.id ? parseInt(route.params.id) : null
const isNew = !itemId

// Same shape as the transaction form so the same fields component can edit it.
const form = ref({
  type: "out",
  amount: 0,
  description: "",
  category_ids: [],
  contact_id: "",
  payment_mode_id: "",
  products: isNew ? [{ id: Date.now(), name: "", quantity: 1, rate: 0, amount: 0 }] : [],
  discount: 0,
  charge: 0,
  frequency: "monthly",
  // New rules follow the display calendar; existing rules keep their own.
  calendar: normalizeCalendar(calendarSystem.value),
  start_date: todayDateOnly(),
  // Only used when frequency is "custom".
  custom: null,
})

const originalStartDate = ref("")
const originalFrequency = ref("")
const originalCalendar = ref("")
const originalCustom = ref("")
const saving = ref(false)
const showDelete = ref(false)
const showToast = ref(false)
const toastMessage = ref("")

const title = computed(() => (isNew ? "New Recurring Transaction" : "Edit Recurring Transaction"))

const frequencyOptions = FREQUENCIES.map((frequency) => ({ label: frequency.label, value: frequency.value }))
const calendarOptions = CALENDARS.map((calendar) => ({ label: calendar.label, value: calendar.value }))

// Picking "Custom…" suggests a pattern from the start date (e.g. its 2nd Saturday).
watch(
  () => form.value.frequency,
  (frequency) => {
    if (frequency === "custom" && !form.value.custom) {
      form.value.custom = normalizeCustom(null, form.value.start_date, form.value.calendar)
    }
  },
)

const previewRule = computed(() => ({
  frequency: form.value.frequency,
  calendar: normalizeCalendar(form.value.calendar),
  start_date: form.value.start_date || todayDateOnly(),
  custom: form.value.custom,
}))

const firstReminder = computed(() => {
  const rule = previewRule.value
  const date = firstDueDate(rule.start_date, rule.frequency, ruleSchedule(rule))
  return formatDateOnly(date, { calendar: rule.calendar })
})

const scheduleHint = computed(() => {
  if (form.value.frequency === "custom") return ""

  if (form.value.calendar !== "bs") {
    return "Start of month and end of month snap to the 1st or last day."
  }

  const bs = adToBs(parseDateOnly(form.value.start_date || todayDateOnly()))
  const day = bs ? bsNumber(bs.day, isNepaliLocale()) : ""

  switch (form.value.frequency) {
    case "monthly":
      return `Repeats on day ${day} of every Nepali month. In shorter months it falls on the last day.`
    case "yearly":
      return "Repeats on this Nepali date every year."
    case "month-start":
      return "Repeats on the 1st of every Nepali month."
    case "month-end":
      return "Repeats on the last day of every Nepali month."
    default:
      return "Dates follow the Nepali calendar."
  }
})

onMounted(async () => {
  return runOperation(async () => {
    categoryStore.watchCategories(bookId)
    paymentModeStore.watchPaymentModes(bookId)
    productStore.watchProducts(bookId)

    if (!isNew) {
      const rule = await db.recurring_transactions.get(itemId)
      if (!rule) throw new Error('This recurring transaction is no longer available')
      if (rule) {
        form.value = {
          type: rule.type || "out",
          amount: rule.amount || 0,
          description: rule.description || "",
          category_ids: [...(rule.category_ids || [])],
          contact_id: rule.contact_id || "",
          payment_mode_id: rule.payment_mode_id || "",
          products: [...(rule.products || [])],
          discount: rule.discount || 0,
          charge: rule.charge || 0,
          frequency: rule.frequency || "monthly",
          calendar: normalizeCalendar(rule.calendar),
          start_date: rule.start_date || todayDateOnly(),
          custom: rule.custom ? { ...rule.custom, weekdays: [...(rule.custom.weekdays || [])] } : null,
        }
        originalStartDate.value = form.value.start_date
        originalFrequency.value = form.value.frequency
        originalCalendar.value = form.value.calendar
        originalCustom.value = JSON.stringify(rule.custom || null)
      }
    }
  }, "Could not load recurring transaction.", true)
})

function notify(message) {
  toastMessage.value = message
  showToast.value = true
}

async function save() {
  return runOperation(async () => {
    if (saving.value) return

    if (form.value.products.length > 0) {
      for (const product of form.value.products) {
        if (productStore.products.length > 0) {
          if (!product.product_id) {
            notify("Please select a product for all items.")
            return
          }
        } else if (!product.name || !product.name.trim()) {
          notify("Please enter a name for all items.")
          return
        }
      }
    } else if (!(parseFloat(form.value.amount) > 0)) {
      notify("Enter an amount greater than zero.")
      return
    }

    if (form.value.frequency === "custom" && form.value.custom?.unit === "week" && !form.value.custom.weekdays?.length) {
      notify("Choose at least one weekday.")
      return
    }

    saving.value = true
    try {
      const startDate = form.value.start_date || todayDateOnly()
      const payload = {
        type: form.value.type,
        amount: roundAmount(form.value.amount),
        description: form.value.description.trim(),
        category_ids: form.value.category_ids || [],
        contact_id: form.value.contact_id || "",
        payment_mode_id: form.value.payment_mode_id || null,
        products: form.value.products || [],
        discount: roundAmount(form.value.discount || 0),
        charge: roundAmount(form.value.charge || 0),
        frequency: form.value.frequency,
        calendar: normalizeCalendar(form.value.calendar),
        start_date: startDate,
      }
      payload.custom = payload.frequency === "custom" ? normalizeCustom(form.value.custom, startDate, payload.calendar) : null
      const schedule = ruleSchedule(payload)

      if (isNew) {
        await recurringStore.addRule({ ...payload, next_due_date: firstDueDate(startDate, payload.frequency, schedule) }, bookId)
      } else {
        const updates = { ...payload }
        // Changing the schedule restarts the rule from the chosen date.
        if (
          startDate !== originalStartDate.value ||
          payload.frequency !== originalFrequency.value ||
          payload.calendar !== originalCalendar.value ||
          JSON.stringify(payload.custom) !== originalCustom.value
        ) {
          updates.next_due_date = firstDueDate(startDate, payload.frequency, schedule)
        }
        await recurringStore.updateRule(itemId, updates)
      }

      goBack()
    } catch (error) { throw error } finally {
      saving.value = false
    }
  }, "Could not save recurring transaction.", false)
}

async function handleDelete() {
  return runOperation(async () => {
    await recurringStore.deleteRule(itemId)
    showDelete.value = false
    goBack()
  }, "Could not delete recurring transaction.", false)
}

function goBack() {
  router.push({ name: "book-settings-recurring", params: { bookId } })
}
</script>

<template>
  <PageLayout>
    <PageHeader :title="title" :back-route="{ name: 'book-settings-recurring', params: { bookId } }">
      <template #actions>
        <button
          v-if="!isNew"
          @click="showDelete = true"
          class="rounded-lg px-3 py-1.5 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 dark:hover:bg-red-900/20"
          aria-label="Delete recurring transaction"
        >
          <IconTrash class="h-5 w-5" />
        </button>
      </template>
    </PageHeader>

    <main class="space-y-6 p-4">
      <ResourceState :resources="[categoryStore, paymentModeStore, productStore]" />
      <BaseError :message="operationError" :action-label="operationAction" :busy="operationBusy" @retry="retryOperation" />
      <TransactionFields :book-id="bookId" :form="form" initial-show-products>
        <template #schedule>
          <BaseSearchableSelect
            v-model="form.calendar"
            label="Calendar"
            :options="calendarOptions"
            placeholder="Select calendar"
            required
          />

          <BaseSearchableSelect
            v-model="form.frequency"
            label="Repeats"
            :options="frequencyOptions"
            placeholder="Select frequency"
            required
          />

          <div class="space-y-3">
            <BsDateInput v-if="form.calendar === 'bs'" v-model="form.start_date" label="Start date (BS)" required />
            <BaseInput v-else v-model="form.start_date" type="date" label="Start date" required />

            <CustomRepeatFields
              v-if="form.frequency === 'custom' && form.custom"
              v-model="form.custom"
              :calendar="form.calendar"
              :start-date="form.start_date"
            />

            <div class="ml-1 space-y-1 text-xs text-gray-500 dark:text-gray-400">
              <p class="font-medium text-gray-700 dark:text-gray-200">
                {{ describeRepeat(previewRule) }} · First reminder {{ firstReminder }}
              </p>
              <p>
                {{ scheduleHint }} When a date arrives, the entry opens in the transaction form so you can review it
                before saving.
              </p>
            </div>
          </div>
        </template>
      </TransactionFields>
    </main>

    <FixedSaveButton :disabled="!operationReady || !categoryStore.ready || !!categoryStore.error || !paymentModeStore.ready || !!paymentModeStore.error || !productStore.ready || !!productStore.error" :loading="operationBusy" @click="save" />

    <BaseConfirm :loading="operationBusy"
      v-model="showDelete"
      title="Delete recurring transaction?"
      message="Future entries for this schedule will stop. Transactions already added are kept."
      confirm-label="Delete"
      variant="danger"
      @confirm="handleDelete"
    >
      <BaseError :message="operationError" :action-label="operationAction" :busy="operationBusy" @retry="retryOperation" />
    </BaseConfirm>

    <BaseToast :show="showToast" :message="toastMessage" type="error" @close="showToast = false" />
  </PageLayout>
</template>
