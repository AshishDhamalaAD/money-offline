<script setup>
import { computed, onMounted, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"

import { adDate } from "@/utils/loanFormat"
import { buildSchedule, currentTerm, isLoanBook, loanAlerts, sortTerms, termState } from "@/utils/shareLoan"
import { useBookStore } from "@/store/bookStore"
import { useSharePrices } from "@/composables/useSharePrices"
import { useToday } from "@/composables/useToday"
import IconEllipsisVertical from "@/assets/icons/IconEllipsisVertical.vue"
import BaseToast from "@/components/common/BaseToast.vue"
import ResourceState from "@/components/common/ResourceState.vue"
import SyncIndicator from "@/components/common/SyncIndicator.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import PageLayout from "@/components/layout/PageLayout.vue"
import CostTab from "@/pages/loan-details/CostTab.vue"
import FeeSheet from "@/pages/loan-details/FeeSheet.vue"
import LoanAlerts from "@/pages/loan-details/LoanAlerts.vue"
import LoanMenu from "@/pages/loan-details/LoanMenu.vue"
import LoanSummary from "@/pages/loan-details/LoanSummary.vue"
import PaymentSheet from "@/pages/loan-details/PaymentSheet.vue"
import PillTabs from "@/pages/loan-details/PillTabs.vue"
import QuarterCard from "@/pages/loan-details/QuarterCard.vue"
import RateSheet from "@/pages/loan-details/RateSheet.vue"
import RatesTab from "@/pages/loan-details/RatesTab.vue"
import RepaidSheet from "@/pages/loan-details/RepaidSheet.vue"
import ScheduleTable from "@/pages/loan-details/ScheduleTable.vue"
import SharesTab from "@/pages/loan-details/shares/SharesTab.vue"

const route = useRoute()
const router = useRouter()
const bookStore = useBookStore()
const today = useToday()

const bookId = Number(route.params.id)
const book = computed(() => bookStore.books.find((item) => item.id === bookId && isLoanBook(item)) || null)
const loan = computed(() => book.value?.loan)

const selectedTermId = ref("")
const terms = computed(() => sortTerms(loan.value?.terms))
const term = computed(
  () => terms.value.find((item) => item.id === selectedTermId.value) || currentTerm(loan.value, today.value),
)
const termTabs = computed(() =>
  terms.value.map((item) => ({
    id: item.id,
    label: `${adDate(item.start_date, { day: undefined })} – ${adDate(item.end_date, { day: undefined })}`,
  })),
)

const schedule = computed(() => buildSchedule(term.value, today.value))
const state = computed(() => termState(loan.value, term.value, today.value))
const alerts = computed(() => loanAlerts(loan.value, today.value))

const tabs = [
  { id: "schedule", label: "Schedule" },
  { id: "cost", label: "Cost" },
  { id: "rates", label: "Rates" },
  { id: "shares", label: "Shares" },
]
const activeTab = ref("schedule")

// Sheets hold keys, not rows, so they always show the latest saved values.
const rateKey = ref("")
const quarterKey = ref("")
const showFee = ref(false)
const editedFee = ref(null)
const showRepaid = ref(false)
const showMenu = ref(false)
const toast = ref({ show: false, message: "", type: "error" })
const rateMonth = computed(() => schedule.value.months.find((month) => month.key === rateKey.value) || null)
const payQuarter = computed(() => schedule.value.quarters.find((quarter) => quarter.key === quarterKey.value) || null)

// On a phone, what still has to be paid comes first, soonest on top. Paid
// quarters follow with the latest on top.
const quarterGroups = computed(() => {
  const paid = schedule.value.quarters.filter((quarter) => quarter.payment).reverse()
  const unpaid = schedule.value.quarters.filter((quarter) => !quarter.payment)
  return [
    { title: "To pay", quarters: unpaid },
    { title: "Paid", quarters: paid },
  ].filter((group) => group.quarters.length)
})

// The long loan form leaves the window scrolled down.
onMounted(() => window.scrollTo(0, 0))

// Opening a loan that owns shares refreshes old prices, for its dashboard card too.
const { updateIfOld } = useSharePrices()
watch(
  () => !!loan.value?.trades?.length,
  (hasTrades) => {
    if (hasTrades) updateIfOld()
  },
  { immediate: true },
)

function openFromAlert(alert, target) {
  selectedTermId.value = alert.termId
  target(alert.key)
}

function openFee(fee) {
  editedFee.value = fee
  showFee.value = true
}

function renew() {
  router.push({ name: "loan-renew", params: { id: bookId } })
}

function notify(message, type = "error") {
  toast.value = { show: true, message, type }
}
</script>

<template>
  <PageLayout>
    <PageHeader :title="book?.name || 'Share Loan'" :back-route="{ name: 'dashboard' }">
      <template #actions>
        <SyncIndicator />
        <button
          v-if="book"
          type="button"
          aria-label="Loan options"
          class="rounded-full bg-gray-100 p-2 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
          @click="showMenu = true"
        >
          <IconEllipsisVertical />
        </button>
      </template>
    </PageHeader>

    <main class="mx-auto max-w-5xl p-4">
      <ResourceState :resources="[bookStore]">
        <p v-if="!book" class="py-10 text-center text-gray-500 dark:text-gray-400">This loan is no longer available.</p>

        <div v-else class="space-y-4">
          <PillTabs
            v-if="terms.length > 1"
            :model-value="term.id"
            :tabs="termTabs"
            label="Loan terms"
            @update:model-value="selectedTermId = $event"
          />
          <LoanSummary :loan="loan" :term="term" :schedule="schedule" :today="today" />
          <LoanAlerts
            :alerts="alerts"
            @rate="openFromAlert($event, (key) => (rateKey = key))"
            @pay="openFromAlert($event, (key) => (quarterKey = key))"
            @renew="renew"
            @repaid="openFromAlert($event, () => (showRepaid = true))"
          />
          <PillTabs v-model="activeTab" :tabs="tabs" label="Loan views" />

          <template v-if="activeTab === 'schedule'">
            <div class="space-y-4 lg:hidden">
              <section v-for="group in quarterGroups" :key="group.title" class="space-y-3">
                <h2 class="text-sm font-semibold text-gray-700 dark:text-gray-200">{{ group.title }}</h2>
                <QuarterCard
                  v-for="quarter in group.quarters"
                  :key="quarter.key"
                  :quarter="quarter"
                  @rate="rateKey = $event.key"
                  @pay="quarterKey = $event.key"
                />
              </section>
            </div>
            <ScheduleTable
              class="hidden lg:block"
              :schedule="schedule"
              @rate="rateKey = $event.key"
              @pay="quarterKey = $event.key"
            />
          </template>
          <CostTab
            v-else-if="activeTab === 'cost'"
            :loan="loan"
            :term="term"
            :totals="schedule.totals"
            :today="today"
            @fee="openFee"
          />
          <RatesTab v-else-if="activeTab === 'rates'" :loan="loan" :term="term" :schedule="schedule" @rate="rateKey = $event.key" />
          <SharesTab v-else :book-id="bookId" :loan="loan" :term="term" :today="today" @notify="notify" />
        </div>
      </ResourceState>
    </main>

    <template v-if="book">
      <RateSheet :book-id="bookId" :term="term" :month="rateMonth" @close="rateKey = ''" />
      <PaymentSheet :book-id="bookId" :term="term" :quarter="payQuarter" :today="today" @close="quarterKey = ''" />
      <FeeSheet :book-id="bookId" :term-id="term.id" :show="showFee" :fee="editedFee" :today="today" @close="showFee = false" />
      <RepaidSheet
        :book-id="bookId"
        :term="term"
        :show="showRepaid"
        :unpaid="schedule.totals.unpaidTotal"
        :today="today"
        @close="showRepaid = false"
      />
      <LoanMenu v-model="showMenu" :book="book" :term="term" :state="state" :today="today" @notify="notify" @renew="renew" @repaid="showRepaid = true" />
    </template>

    <BaseToast :show="toast.show" :message="toast.message" :type="toast.type" @close="toast.show = false" />
  </PageLayout>
</template>
