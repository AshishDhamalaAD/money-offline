<script setup>
import { ref, computed, watch, onMounted, onUnmounted, reactive } from "vue"
import { useRouter } from "vue-router"
import { useLiveResource } from "@/composables/useLiveResource"
import ResourceState from "@/components/common/ResourceState.vue"
import BaseError from "@/components/common/BaseError.vue"

import { db } from "@/db/dexie"
import { useBookStore } from "@/store/bookStore"
import { useBudgetStore } from "@/store/budgetStore"
import { useCategoryStore } from "@/store/categoryStore"
import { formatCurrency } from "@/utils/moneyUtils"
import { getNepalDate } from "@/utils/dateUtils"
import { getLastBookId } from "@/utils/lastBook"
import { sortBooksByActivity } from "@/utils/bookActivity"
import { SHARE_LOAN, isLoanBook } from "@/utils/shareLoan"
import { useToday } from "@/composables/useToday"
import IconPlus from "@/assets/icons/IconPlus.vue"
import IconBook from "@/assets/icons/IconBook.vue"
import BaseButton from "@/components/common/BaseButton.vue"
import BaseInput from "@/components/common/BaseInput.vue"
import BaseModal from "@/components/common/BaseModal.vue"
import BudgetRing from "@/components/common/BudgetRing.vue"
import FloatingActionButton from "@/components/common/FloatingActionButton.vue"
import PageLayout from "@/components/layout/PageLayout.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import BookCard from "@/pages/dashboard/BookCard.vue"
import BookTypePicker from "@/pages/dashboard/BookTypePicker.vue"
import LoanBookCard from "@/pages/dashboard/LoanBookCard.vue"

const router = useRouter()
const bookStore = useBookStore()
const budgetStore = useBudgetStore()
const categoryStore = useCategoryStore()

const showCreateModal = ref(false)
const newBookName = ref("")
const newBookType = ref("regular")
const today = useToday()
const creating = ref(false)

// Per-book totals, filled from a live query so balances update as soon as a
// transaction is saved or deleted.
const summaries = ref({})
const overview = ref({ balance: 0, monthIn: 0, monthOut: 0 })
const categoryMonthSpend = ref({})

const summaryState = reactive(useLiveResource([], 'Could not load dashboard totals.'))
const activitySortedBooks = computed(() => sortBooksByActivity(bookStore.books, summaryState.data))
const createError = ref('')

// Balances, budgets and quick add only concern books that hold transactions.
const regularBooks = computed(() => bookStore.sortedBooks.filter((book) => !isLoanBook(book)))

function dayStart(date) {
  const value = new Date(date)
  value.setHours(0, 0, 0, 0)
  return value
}

function buildSummaries(transactions) {
  const now = getNepalDate()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const weekStart = dayStart(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6))

  const byBook = {}
  const spendByBook = {}
  const totals = { balance: 0, monthIn: 0, monthOut: 0 }

  for (const tx of transactions) {
    const bookId = tx.book_id
    if (bookId === undefined || bookId === null) continue

    const amount = parseFloat(tx.amount) || 0
    const isIncome = tx.type === "in"

    if (!byBook[bookId]) {
      byBook[bookId] = { balance: 0, monthIn: 0, monthOut: 0, sparkline: Array(7).fill(0) }
    }

    const summary = byBook[bookId]
    summary.balance += isIncome ? amount : -amount
    totals.balance += isIncome ? amount : -amount

    const txDate = new Date(tx.date)
    if (Number.isNaN(txDate.getTime())) continue

    if (txDate >= monthStart) {
      if (isIncome) {
        summary.monthIn += amount
        totals.monthIn += amount
      } else {
        summary.monthOut += amount
        totals.monthOut += amount

        // Category totals for budget progress
        if (!spendByBook[bookId]) spendByBook[bookId] = {}
        for (const categoryId of tx.category_ids || []) {
          spendByBook[bookId][categoryId] = (spendByBook[bookId][categoryId] || 0) + amount
        }
      }
    }

    if (!isIncome && txDate >= weekStart) {
      const index = Math.floor((dayStart(txDate) - weekStart) / 86400000)
      if (index >= 0 && index < 7) {
        summary.sparkline[index] += amount
      }
    }
  }

  summaries.value = byBook
  overview.value = totals
  categoryMonthSpend.value = spendByBook
}

onMounted(() => summaryState.start(() => db.transactions.toArray()))
watch(() => summaryState.data, buildSummaries)

// Budgets are per book, so the dashboard shows the book the user opened last.
const rememberedBookId = ref(getLastBookId())

const budgetBook = computed(
  () => regularBooks.value.find((book) => book.id === rememberedBookId.value) || regularBooks.value[0] || null,
)

watch(
  budgetBook,
  (book) => {
    if (!book) return
    budgetStore.watchBudgets(book.id)
    categoryStore.watchCategories(book.id)
  },
  { immediate: true },
)

const budgetRows = computed(() => {
  const book = budgetBook.value
  if (!book) return []

  return budgetStore.budgets
    .map((budget) => {
      const category = categoryStore.categories.find((item) => item.id === budget.category_id)
      const spent = categoryMonthSpend.value[book.id]?.[budget.category_id] || 0
      const percent = budget.amount > 0 ? (spent / budget.amount) * 100 : 0

      return {
        id: budget.id,
        name: category?.name || "Uncategorised",
        amount: budget.amount,
        spent,
        percent,
      }
    })
    .sort((a, b) => b.percent - a.percent)
})

const visibleBudgetRows = computed(() => budgetRows.value.slice(0, 4))

const budgetWarning = computed(() => {
  const over = budgetRows.value.filter((row) => row.percent >= 100).length
  const near = budgetRows.value.filter((row) => row.percent >= 80 && row.percent < 100).length

  if (over > 0) return { tone: "danger", text: `${over} budget${over > 1 ? "s" : ""} over limit` }
  if (near > 0) return { tone: "warning", text: `${near} budget${near > 1 ? "s" : ""} near the limit` }
  return null
})

function openBudgets() {
  if (!budgetBook.value) return
  router.push({ name: "book-settings-budgets", params: { bookId: budgetBook.value.id } })
}

async function handleCreateBook() {
  if (newBookType.value === SHARE_LOAN) {
    // A loan needs its terms first, so its own form creates the book.
    showCreateModal.value = false
    router.push({ name: "loan-new", state: { loanName: newBookName.value.trim() } })
    return
  }

  if (!newBookName.value.trim()) return

  createError.value = ''
  creating.value = true
  try {
    await bookStore.createBook(newBookName.value)
    showCreateModal.value = false
    newBookName.value = ""
  } catch (error) {
    console.error('Could not create book', error)
    createError.value = 'Could not create this book. Review your books before trying Create again. The name has been kept.'
  } finally {
    creating.value = false
  }
}

// The FAB records a transaction in the book that was opened last, so a repeat
// entry never needs the book picked again.
function quickAddTransaction() {
  const lastId = getLastBookId()
  const target = regularBooks.value.find((book) => book.id === lastId) || regularBooks.value[0]

  if (!target) {
    showCreateModal.value = true
    return
  }

  router.push({ name: "create-transaction", params: { bookId: target.id } })
}
</script>

<template>
  <PageLayout>
    <PageHeader title="My Books" :showBack="false">
      <template #actions>
        <button
          @click="showCreateModal = true"
          class="rounded-full bg-gray-100 p-2 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
          aria-label="Create book"
        >
          <IconPlus />
        </button>
      </template>
    </PageHeader>

    <!-- Content -->
    <main class="space-y-4 p-4">
      <ResourceState :resources="[bookStore]">
      <div v-if="bookStore.books.length === 0" class="mt-10 flex flex-col items-center justify-center text-center">
        <div class="mb-4 rounded-full bg-indigo-50 p-4 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-100">
          <IconBook class="h-10 w-10" />
        </div>
        <h3 class="text-lg font-medium text-gray-900 dark:text-gray-100">No books yet</h3>
        <p class="mt-1 text-gray-500 dark:text-gray-400">Create your first book to start tracking expenses.</p>
        <div class="mt-6">
          <BaseButton @click="showCreateModal = true">Create Book</BaseButton>
        </div>
      </div>

      <ResourceState v-else :resources="[summaryState]">
        <!-- Combined balance across every book -->
        <section
          v-if="regularBooks.length > 0"
          class="rounded-sm bg-indigo-600 p-5 text-white shadow-sm dark:bg-indigo-700"
          aria-label="Total balance"
        >
          <p class="text-xs font-medium uppercase tracking-wider text-indigo-100">Total balance</p>
          <p class="mt-1 text-3xl font-bold truncate">{{ formatCurrency(overview.balance) }}</p>

          <div class="mt-4 flex gap-6">
            <div>
              <p class="text-xs text-indigo-100">In this month</p>
              <p class="mt-0.5 text-sm font-semibold text-green-200">
                +{{ formatCurrency(overview.monthIn) }}
              </p>
            </div>
            <div>
              <p class="text-xs text-indigo-100">Out this month</p>
              <p class="mt-0.5 text-sm font-semibold text-red-200">
                -{{ formatCurrency(overview.monthOut) }}
              </p>
            </div>
          </div>
        </section>

        <!-- Budget progress for the last-used book -->
        <ResourceState v-if="budgetBook" :resources="[budgetStore, categoryStore]">
        <section
          v-if="budgetRows.length > 0"
          class="rounded-sm bg-white p-4 shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800"
          aria-label="Budgets"
        >
          <div class="flex items-start justify-between gap-2">
            <div>
              <h2 class="text-sm font-semibold text-gray-900 dark:text-gray-100">Budgets</h2>
              <p class="text-xs text-gray-500 dark:text-gray-400">{{ budgetBook.name }} · this month</p>
            </div>
            <button
              @click="openBudgets"
              class="shrink-0 text-xs font-medium text-indigo-600 dark:text-indigo-300"
            >
              Manage
            </button>
          </div>

          <p
            v-if="budgetWarning"
            :class="[
              'mt-2 text-xs font-medium',
              budgetWarning.tone === 'danger'
                ? 'text-red-600 dark:text-red-400'
                : 'text-amber-600 dark:text-amber-400',
            ]"
          >
            {{ budgetWarning.text }}
          </p>

          <div class="mt-3 grid grid-cols-2 gap-3">
            <div
              v-for="row in visibleBudgetRows"
              :key="row.id"
              class="flex items-center gap-2.5 rounded-sm bg-gray-50 p-2 dark:bg-gray-800"
            >
              <BudgetRing :percent="row.percent" :size="44" :stroke="4" />

              <div class="min-w-0">
                <p class="truncate text-xs font-medium text-gray-900 dark:text-gray-100">{{ row.name }}</p>
                <p class="text-[11px] text-gray-500 dark:text-gray-400">
                  {{ formatCurrency(row.spent) }} / {{ formatCurrency(row.amount) }}
                </p>
                <p v-if="row.percent >= 100" class="text-[11px] font-medium text-red-600 dark:text-red-400">Over</p>
                <p
                  v-else-if="row.percent >= 80"
                  class="text-[11px] font-medium text-amber-600 dark:text-amber-400"
                >
                  Near limit
                </p>
              </div>
            </div>
          </div>
        </section>
        </ResourceState>

        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <template v-for="book in activitySortedBooks" :key="book.id">
            <LoanBookCard v-if="isLoanBook(book)" :book="book" :today="today" />
            <BookCard v-else :book="book" :summary="summaries[book.id]" />
          </template>
        </div>
      </ResourceState>
      </ResourceState>
    </main>

    <!-- FAB (Floating Action Button) -->
    <FloatingActionButton
      :show="bookStore.sortedBooks.length > 0"
      raised
      @click="quickAddTransaction"
    />

    <!-- Create Book Modal -->
    <BaseModal :show="showCreateModal" title="Create New Book" :dismissible="!creating" @close="showCreateModal = false">
      <div class="space-y-4">
        <BaseError :message="createError" action-label="" />
        <BookTypePicker v-model="newBookType" />
        <BaseInput v-model="newBookName" label="Book Name" placeholder="e.g. Personal Expenses" autoFocus />
        <div class="flex justify-end gap-3 mt-6">
          <BaseButton :disabled="creating" variant="ghost" @click="showCreateModal = false">Cancel</BaseButton>
          <BaseButton :loading="creating" @click="handleCreateBook">{{ newBookType === SHARE_LOAN ? "Continue" : "Create" }}</BaseButton>
        </div>
      </div>
    </BaseModal>
  </PageLayout>
</template>
