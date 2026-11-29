<script setup>
import { usePageFeedback } from "@/composables/usePageFeedback"

import { ref, computed, onMounted, onUnmounted, watch, nextTick } from "vue"
import { useRoute, useRouter } from "vue-router"
import { onClickOutside } from "@vueuse/core"

import { formatDate, formatMonthShort, formatMonthYear, getMonthKey, getNepalDate } from "@/utils/dateUtils"
import { descriptionToText } from "@/utils/description"
import { formatCurrency } from "@/utils/moneyUtils"
import { setLastBookId } from "@/utils/lastBook"
import BaseError from "@/components/common/BaseError.vue"
import ResourceState from "@/components/common/ResourceState.vue"
import { useBookStore } from "@/store/bookStore"
import { useTransactionStore } from "@/store/transactionStore"
import { useSyncStore } from "@/store/syncStore"
import { useCategoryStore } from "@/store/categoryStore"
import { useContactStore } from "@/store/contactStore"
import { usePaymentModeStore } from "@/store/paymentModeStore"
import { useProductStore } from "@/store/productStore"
import IconCaretDown from "@/assets/icons/IconCaretDown.vue"
import IconSettings from "@/assets/icons/IconSettings.vue"
import IconEdit from "@/assets/icons/IconEdit.vue"
import IconEllipsisVertical from "@/assets/icons/IconEllipsisVertical.vue"
import IconFilter from "@/assets/icons/IconFilter.vue"
import IconChartBar from "@/assets/icons/IconChartBar.vue"
import IconSelect from "@/assets/icons/IconSelect.vue"
import SyncIndicator from "@/components/common/SyncIndicator.vue"
import BaseSearchableSelect from "@/components/common/BaseSearchableSelect.vue"
import BaseInput from "@/components/common/BaseInput.vue"
import BaseModal from "@/components/common/BaseModal.vue"
import BaseButton from "@/components/common/BaseButton.vue"
import BaseSnackbar from "@/components/common/BaseSnackbar.vue"
import BaseToast from "@/components/common/BaseToast.vue"
import AttachmentViewer from "@/components/common/AttachmentViewer.vue"
import FloatingActionButton from "@/components/common/FloatingActionButton.vue"
import PullToRefresh from "@/components/common/PullToRefresh.vue"
import SwipeableTransaction from "@/components/common/SwipeableTransaction.vue"
import BaseSearchInput from "@/components/common/BaseSearchInput.vue"
import PageLayout from "@/components/layout/PageLayout.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import TransactionCard from "@/pages/book-details/TransactionCard.vue"
import StatsSummary from "@/pages/book-details/StatsSummary.vue"
import DeleteBook from "@/pages/book-details/DeleteBook.vue"
import DateRangeTabs from "@/components/common/DateRangeTabs.vue"
import PeriodNavigator from "@/components/common/PeriodNavigator.vue"
import ActiveFilterChips from "@/components/common/ActiveFilterChips.vue"
import BaseBottomSheet from "@/components/common/BaseBottomSheet.vue"

const { operationError, operationBusy, operationReady, operationAction, retryOperation, runOperation, reportFailure } = usePageFeedback()

const route = useRoute()
const router = useRouter()

// The filter watcher below keeps the URL in sync, and it flushes before this
// component's onMounted hook runs. Take a copy of the incoming query during
// setup so restoring a deep link does not read the already-rewritten URL.
const initialQuery = { ...route.query }

const bookStore = useBookStore()
const transactionStore = useTransactionStore()
const syncStore = useSyncStore()
const categoryStore = useCategoryStore()
const contactStore = useContactStore()
const paymentModeStore = usePaymentModeStore()
const productStore = useProductStore()

const book = ref(null)
const bookId = ref(null)
const selectedFilter = ref("month") // Default to month
const startDate = ref("")
const endDate = ref("")

// Chip values DateRangeTabs can emit, used to ignore junk in the URL.
const FILTER_VALUES = ["all", "month", "last-month", "today", "yesterday", "this-year", "last-year", "custom"]

// While the All chip is active an extra row lets the user walk through months
// or years. It starts on "All" so the chip behaves exactly like it always did;
// the month and year modes are one tap further.
const periodMode = ref("all") // all | month | year
const periodAnchor = ref(currentPeriodAnchor())

// The book's own date range. The picker never offers a period before the first
// record or after the current month, because there would be nothing to show.
const firstTransactionDate = ref("")
const periodBoundsReady = ref(false)
const periodError = ref('')
const statsError = ref('')
const statsReady = ref(false)

function currentPeriodAnchor() {
  const now = getNepalDate()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
}
const showActionSheet = ref(false)
const selectedTransaction = ref(null)

// Action Sheet & Copy/Move
const showTargetBookModal = ref(false)
const targetAction = ref("copy") // 'copy' | 'move'
const selectedTargetBookId = ref("")
const isBulkTarget = ref(false)
const isProcessing = ref(false)

// Swipe coordination: only one row is open at a time.
const openSwipeId = ref(null)

// Selection mode
const isSelecting = ref(false)
const selectedIds = ref([])

// Undo snackbar
const showSnackbar = ref(false)
const snackbarMessage = ref("")
const snackbarRevision = ref(0)
const pendingDeletes = ref([])

// Toast
const showToast = ref(false)
const toastMessage = ref("")
const toastType = ref("error")

// Attachment viewer
const showAttachmentViewer = ref(false)
const viewerImages = ref([])
const viewerIndex = ref(0)

const otherBooks = computed(() => {
  return bookStore.books.filter((b) => b.id !== bookId.value)
})

const selectedIdSet = computed(() => new Set(selectedIds.value))

function showToastMessage(message, type = "error") {
  if (type === "error") reportFailure(`${message} Review your records before trying this action again.`)
  showToast.value = false
  toastMessage.value = message
  toastType.value = type
  nextTick(() => {
    showToast.value = true
  })
}

function closeOpenSwipe() {
  openSwipeId.value = null
}

function onSwipeClose(id) {
  if (openSwipeId.value === id) openSwipeId.value = null
}

function openTransactionActionSheet(transaction) {
  closeOpenSwipe()
  selectedTransaction.value = transaction
  showActionSheet.value = true
}

function onTransactionTap(transaction) {
  router.push({ name: "edit-transaction", params: { bookId: bookId.value, id: transaction.id } })
}

function onTransactionEdit(transaction) {
  router.push({ name: "edit-transaction", params: { bookId: bookId.value, id: transaction.id } })
}

function onTransactionDuplicate(transaction) {
  selectedTransaction.value = transaction
  initiateDuplicate()
}

function initiateCopy() {
  showActionSheet.value = false
  isBulkTarget.value = false
  targetAction.value = "copy"
  selectedTargetBookId.value = ""
  showTargetBookModal.value = true
}

function initiateMove() {
  showActionSheet.value = false
  isBulkTarget.value = false
  targetAction.value = "move"
  selectedTargetBookId.value = ""
  showTargetBookModal.value = true
}

function initiateBulkMove() {
  if (selectedIds.value.length === 0) return
  isBulkTarget.value = true
  targetAction.value = "move"
  selectedTargetBookId.value = ""
  showTargetBookModal.value = true
}

function closeTargetBookModal() {
  showTargetBookModal.value = false
  selectedTargetBookId.value = ""
  isBulkTarget.value = false
}

async function executeCopyOrMove() {
  if (!selectedTargetBookId.value) return

  const ids = isBulkTarget.value
    ? [...selectedIds.value]
    : selectedTransaction.value
      ? [selectedTransaction.value.id]
      : []

  if (ids.length === 0) return

  isProcessing.value = true
  try {
    for (const id of ids) {
      if (targetAction.value === "copy") {
        await transactionStore.copyTransaction(id, selectedTargetBookId.value)
      } else {
        await transactionStore.moveTransaction(id, selectedTargetBookId.value)
      }
    }

    const verb = targetAction.value === "copy" ? "copied" : "moved"
    showToastMessage(ids.length === 1 ? `Transaction ${verb}.` : `${ids.length} transactions ${verb}.`, "success")

    const wasBulk = isBulkTarget.value
    closeTargetBookModal()
    selectedTransaction.value = null
    if (wasBulk) exitSelection()
  } catch (e) {
    console.error("Failed to copy/move transaction:", e)
    showToastMessage(`Could not ${targetAction.value} transaction${ids.length > 1 ? "s" : ""}.`, "error")
  } finally {
    isProcessing.value = false
  }
}

const showDuplicateDescriptionModal = ref(false)

function initiateDuplicate() {
  showActionSheet.value = false
  if (!selectedTransaction.value) return

  const t = selectedTransaction.value

  // If the transaction has a description, ask via modal whether to include it
  if (t.description && t.description.trim()) {
    showDuplicateDescriptionModal.value = true
  } else {
    executeDuplicate(false)
  }
}

function executeDuplicate(includeDescription) {
  showDuplicateDescriptionModal.value = false
  if (!selectedTransaction.value) return

  const t = selectedTransaction.value

  // Normalize description for form (legacy HTML becomes plain text)
  let description = ""
  if (includeDescription && t.description) {
    description = descriptionToText(t.description)
  }

  // Build a current local timestamp for the new transaction
  const now = getNepalDate()
  const pad = (n) => String(n).padStart(2, "0")
  const dateLocal = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`

  // Strip enriched runtime fields from products before passing through state
  const products = (t.products || []).map(({ name, attachments, ...rest }) => rest)

  router.push({
    name: "create-transaction",
    params: { bookId: bookId.value },
    state: {
      prefill: JSON.stringify({
        type: t.type,
        date: dateLocal,
        amount: t.amount,
        category_ids: t.category_ids || [],
        payment_mode_id: t.payment_mode_id || "",
        contact_id: t.contact_id || "",
        description,
        products,
        discount: t.discount || 0,
        charge: t.charge || 0,
      }),
    },
  })
}

async function handleDeleteTransaction(transaction) {
  if (!transaction) return

  try {
    const snapshot = await transactionStore.deleteTransaction(transaction.id)
    if (selectedTransaction.value?.id === transaction.id) selectedTransaction.value = null
    queueUndo(snapshot ? [snapshot] : [])
  } catch (e) {
    console.error("Failed to delete transaction:", e)
    showToastMessage("Could not delete transaction.", "error")
  }
}

async function deleteSelectedFromSheet() {
  const transaction = selectedTransaction.value
  showActionSheet.value = false
  if (!transaction) return
  await handleDeleteTransaction(transaction)
}

// Edit Book
const showEditBookModal = ref(false)
const editBookName = ref("")

const showStats = ref(false)
const searchQuery = ref("")
const showFilterModal = ref(false)

// Actual filters applied
const filterCategory = ref("")
const filterPaymentMode = ref("")
const filterContact = ref("")
const filterProduct = ref("")

// Temporary filters for modal
const tempFilterCategory = ref("")
const tempFilterPaymentMode = ref("")
const tempFilterContact = ref("")
const tempFilterProduct = ref("")

// Sticky month headers
const headerOffset = ref(64)
const activeMonth = ref("")
let scrollFrame = null
let headerObserver = null
const bookActions = ref(null)
const bookActionsTrigger = ref(null)

function closeBookActions(restoreFocus = false) {
  if (!bookActions.value?.open) return
  bookActions.value.open = false
  if (restoreFocus) bookActionsTrigger.value?.focus()
}

onClickOutside(bookActions, () => closeBookActions())

function openCharts() {
  closeBookActions()
  router.push({ name: "book-charts", params: { bookId: bookId.value } })
}

function renameFromBookActions() {
  closeBookActions(true)
  openEditBook()
}

function measureHeader() {
  const header = document.querySelector("[data-page-header]")
  const banner = document.querySelector("[data-status-banner]")
  const bannerHeight = banner ? banner.offsetHeight : 0
  if (header) headerOffset.value = header.offsetHeight + bannerHeight
}

function updateActiveMonth() {
  scrollFrame = null
  const sections = Array.from(document.querySelectorAll("[data-month-key]"))
  if (sections.length === 0) return

  const threshold = headerOffset.value + 12
  let current = sections[0].dataset.monthKey

  for (const section of sections) {
    if (section.getBoundingClientRect().top <= threshold) current = section.dataset.monthKey
    else break
  }

  activeMonth.value = current
}

function onPageScroll() {
  if (scrollFrame) return
  scrollFrame = requestAnimationFrame(updateActiveMonth)
}

function jumpToMonth(key) {
  const section = document.querySelector(`[data-month-key="${key}"]`)
  if (!section) return

  const top = section.getBoundingClientRect().top + window.scrollY - headerOffset.value
  const reduceMotion = window.matchMedia("(width < 600px) and (prefers-reduced-motion: reduce)").matches
  window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? "auto" : "smooth" })
  activeMonth.value = key
}

onMounted(async () => {
  return runOperation(async () => {
    const bookIdParam = parseInt(route.params.id)
    if (!bookIdParam) return

    bookId.value = bookIdParam
    setLastBookId(bookIdParam)
    book.value = await bookStore.getBook(bookId.value)
    await refreshPeriodBounds()

    categoryStore.watchCategories(bookId.value)
    paymentModeStore.watchPaymentModes(bookId.value)
    productStore.watchProducts(bookId.value)
    // Contacts are global, already watched/loaded in store

    // Restore filters from the query the page was opened with. Reading
    // route.query here would see the URL the sync watcher has already rewritten.
    const query = initialQuery
    if (FILTER_VALUES.includes(query.filter)) selectedFilter.value = query.filter
    if (query.startDate) startDate.value = query.startDate
    if (query.endDate) endDate.value = query.endDate
    if (["all", "month", "year"].includes(query.period)) periodMode.value = query.period
    if (typeof query.periodAnchor === "string" && /^\d{4}-\d{2}$/.test(query.periodAnchor)) {
      periodAnchor.value = query.periodAnchor
    }
    if (query.category) filterCategory.value = parseInt(query.category)
    if (query.paymentMode) filterPaymentMode.value = parseInt(query.paymentMode)
    if (query.contact) filterContact.value = parseInt(query.contact)
    if (query.product) filterProduct.value = parseInt(query.product)
    if (query.search) searchQuery.value = query.search

    // A stale or hand-edited link may point at a period the book never had.
    clampPeriodAnchor()

    // The list itself is paged: Dexie reads only the loaded window, so the page
    // never holds the whole book in memory.
    transactionStore.openTransactionList(pageFilters.value)

    await nextTick()
    measureHeader()
    updateActiveMonth()
    const header = document.querySelector("[data-page-header]")
    if (header) {
      headerObserver ??= new ResizeObserver(measureHeader)
      headerObserver.observe(header)
    }

    window.addEventListener("scroll", onPageScroll, { passive: true })
    window.addEventListener("resize", measureHeader)
    window.addEventListener("status-banner-resize", measureHeader)
  }, "Could not load book.", true)
})

onUnmounted(() => {
  transactionStore.closeTransactionList()
  headerObserver?.disconnect()
  window.removeEventListener("scroll", onPageScroll)
  window.removeEventListener("resize", measureHeader)
  window.removeEventListener("status-banner-resize", measureHeader)
  if (scrollFrame) cancelAnimationFrame(scrollFrame)
})

// Persist filters to URL query params
watch(
  [
    selectedFilter,
    startDate,
    endDate,
    periodMode,
    periodAnchor,
    filterCategory,
    filterPaymentMode,
    filterContact,
    filterProduct,
    searchQuery,
  ],
  () => {
    const query = {}
    if (selectedFilter.value !== "month") query.filter = selectedFilter.value
    if (startDate.value) query.startDate = startDate.value
    if (endDate.value) query.endDate = endDate.value
    if (selectedFilter.value === "all") {
      query.period = periodMode.value
      if (periodMode.value !== "all") query.periodAnchor = periodAnchor.value
    }
    if (filterCategory.value) query.category = filterCategory.value
    if (filterPaymentMode.value) query.paymentMode = filterPaymentMode.value
    if (filterContact.value) query.contact = filterContact.value
    if (filterProduct.value) query.product = filterProduct.value
    if (searchQuery.value) query.search = searchQuery.value

    // Use replace to avoid adding to browser history
    router.replace({ query })
  },
)

const activeFiltersCount = computed(() => {
  let count = 0
  if (filterCategory.value) count++
  if (filterPaymentMode.value) count++
  if (filterContact.value) count++
  if (filterProduct.value) count++
  return count
})

function openFilterModal() {
  tempFilterCategory.value = filterCategory.value
  tempFilterPaymentMode.value = filterPaymentMode.value
  tempFilterContact.value = filterContact.value
  tempFilterProduct.value = filterProduct.value
  showFilterModal.value = true
}

function applyFilters() {
  filterCategory.value = tempFilterCategory.value
  filterPaymentMode.value = tempFilterPaymentMode.value
  filterContact.value = tempFilterContact.value
  filterProduct.value = tempFilterProduct.value
  showFilterModal.value = false
}

function resetFilters() {
  tempFilterCategory.value = ""
  tempFilterPaymentMode.value = ""
  tempFilterContact.value = ""
  tempFilterProduct.value = ""
}

function clearFilter(type) {
  switch (type) {
    case "category":
      filterCategory.value = ""
      break
    case "payment":
      filterPaymentMode.value = ""
      break
    case "contact":
      filterContact.value = ""
      break
    case "product":
      filterProduct.value = ""
      break
  }
}

// The window the All chip uses. "All" in the period row means every
// transaction, "Month" a single calendar month and "Year" a whole year.
const periodRange = computed(() => {
  if (selectedFilter.value !== "all" || periodMode.value === "all") {
    return { startDate: "", endDate: "" }
  }

  const [year, month] = periodAnchor.value.split("-").map(Number)

  if (periodMode.value === "year") {
    return { startDate: `${year}-01-01`, endDate: `${year}-12-31` }
  }

  const lastDay = new Date(year, month, 0).getDate()

  return {
    startDate: `${periodAnchor.value}-01`,
    endDate: `${periodAnchor.value}-${String(lastDay).padStart(2, "0")}`,
  }
})

// The month of the first record is the oldest period worth offering, and the
// current month is the newest: anything outside that range is empty by
// definition.
const periodLimits = computed(() => {
  const now = getNepalDate()
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
  const earliestMonth = firstTransactionDate.value
    ? firstTransactionDate.value.slice(0, 7)
    : currentMonth

  return {
    minMonth: earliestMonth > currentMonth ? currentMonth : earliestMonth,
    maxMonth: currentMonth,
  }
})

// Newest first, so the picker opens on the current month and the arrows read
// the same way as the list.
const periodOptions = computed(() => {
  const { minMonth, maxMonth } = periodLimits.value
  const anchorMonth = periodAnchor.value.split("-")[1] || "01"

  if (periodMode.value === "year") {
    const years = []

    for (let year = Number(maxMonth.slice(0, 4)); year >= Number(minMonth.slice(0, 4)); year -= 1) {
      years.push({ label: String(year), value: `${year}-${anchorMonth}` })
    }

    return years
  }

  const months = []
  let [year, month] = maxMonth.split("-").map(Number)
  const [firstYear, firstMonth] = minMonth.split("-").map(Number)

  while (year > firstYear || (year === firstYear && month >= firstMonth)) {
    months.push({
      label: formatMonthYear(new Date(year, month - 1, 1), { calendar: "ad" }),
      value: `${year}-${String(month).padStart(2, "0")}`,
    })

    month -= 1
    if (month === 0) {
      month = 12
      year -= 1
    }
  }

  return months
})

const periodCanPrev = computed(() => {
  if (periodMode.value === "year") {
    return Number(periodAnchor.value.slice(0, 4)) > Number(periodLimits.value.minMonth.slice(0, 4))
  }

  return periodAnchor.value > periodLimits.value.minMonth
})

const periodCanNext = computed(() => {
  if (periodMode.value === "year") {
    return Number(periodAnchor.value.slice(0, 4)) < Number(periodLimits.value.maxMonth.slice(0, 4))
  }

  return periodAnchor.value < periodLimits.value.maxMonth
})

function clampPeriodAnchor() {
  const anchor = periodAnchor.value
  const { minMonth, maxMonth } = periodLimits.value

  if (periodMode.value === "year") {
    const month = anchor.slice(5)
    const year = Number(anchor.slice(0, 4))
    const minYear = Number(minMonth.slice(0, 4))
    const maxYear = Number(maxMonth.slice(0, 4))

    if (year < minYear) periodAnchor.value = `${minYear}-${month}`
    else if (year > maxYear) periodAnchor.value = `${maxYear}-${month}`
    return
  }

  if (periodMode.value !== "month") return

  if (anchor < minMonth) periodAnchor.value = minMonth
  else if (anchor > maxMonth) periodAnchor.value = maxMonth
}

async function refreshPeriodBounds() {
  if (!bookId.value) return

  try {
    const { first } = await transactionStore.getBookDateBounds(bookId.value)
    firstTransactionDate.value = first
    periodError.value = ''
  } catch (error) {
    console.error("Could not read the book's date range:", error)
    periodError.value = 'Could not load the available date range. Try loading it again.'
  } finally {
    periodBoundsReady.value = true
  }
}

watch(periodOptions, () => {
  if (periodBoundsReady.value) clampPeriodAnchor()
})

// Keep the picker honest when the book gains or loses its oldest entry.
watch(() => transactionStore.listVersion, refreshPeriodBounds)

// Picking the All chip starts from All again; Month and Year are opt-in. Using
// an explicit handler (instead of v-model) means tapping All again resets it.
function handleFilterPick(value) {
  selectedFilter.value = value
  if (value === "all") periodMode.value = "all"
}

// The store reads this window straight from Dexie using the [book_id+date]
// index, so date ranges, advanced filters and search never load the whole book.
const pageFilters = computed(() => ({
  bookId: bookId.value,
  startDate: selectedFilter.value === "all" ? periodRange.value.startDate : startDate.value,
  endDate: selectedFilter.value === "all" ? periodRange.value.endDate : endDate.value,
  type: "all",
  categoryId: filterCategory.value || null,
  paymentModeId: filterPaymentMode.value || null,
  contactId: filterContact.value || null,
  productId: filterProduct.value || null,
  search: searchQuery.value || "",
}))

const filteredTransactions = computed(() => transactionStore.listTransactions)

const monthGroups = computed(() => {
  const months = new Map()

  filteredTransactions.value.forEach((transaction) => {
    const date = new Date(transaction.date)
    const monthKey = getMonthKey(date)
    const amount = parseFloat(transaction.amount) || 0

    if (!months.has(monthKey)) {
      months.set(monthKey, {
        key: monthKey,
        label: formatMonthYear(date),
        shortLabel: formatMonthShort(date),
        timestamp: date.getTime(),
        amount: 0,
        days: new Map(),
      })
    }

    const month = months.get(monthKey)
    month.amount += amount
    month.timestamp = Math.max(month.timestamp, date.getTime())

    const dateKey = formatDate(date)
    if (!month.days.has(dateKey)) {
      month.days.set(dateKey, {
        date: dateKey,
        timestamp: date.getTime(),
        transactions: [],
        amount: 0,
      })
    }

    const day = month.days.get(dateKey)
    day.transactions.push(transaction)
    day.amount += amount
  })

  return Array.from(months.values())
    .sort((a, b) => b.timestamp - a.timestamp)
    .map((month) => ({
      ...month,
      days: Array.from(month.days.values()).sort((a, b) => b.timestamp - a.timestamp),
    }))
})

const hasScrubber = computed(() => monthGroups.value.length > 1)

const hasMoreTransactions = computed(() => transactionStore.listHasMore)

function loadMore() {
  transactionStore.loadMoreTransactions()
}

// A filter change starts a fresh page from Dexie and clears any selection.
watch(pageFilters, (filters) => {
  transactionStore.setTransactionListFilters(filters)
  if (isSelecting.value) exitSelection()
})

watch(monthGroups, () => {
  nextTick(updateActiveMonth)
})

// Period totals are streamed from Dexie rather than derived from the loaded
// page, so "Show Stats" stays correct even when only one page is on screen.
const filteredStats = ref({
  totalIn: 0,
  totalOut: 0,
  netBalance: 0,
  openingBalance: 0,
  closingBalance: 0,
})

let statsRequest = 0

async function refreshStats() {
  const request = ++statsRequest
  statsReady.value = false
  statsError.value = ''
  const filters = pageFilters.value
  if (!filters.bookId) return

  try {
    const [totals, openingBalance] = await Promise.all([
      transactionStore.getTransactionTotals(filters),
      !filters.startDate ? 0 : transactionStore.getBalanceBefore(filters.bookId, filters.startDate),
    ])

    if (request !== statsRequest) return

    statsReady.value = true
    filteredStats.value = {
      totalIn: totals.totalIn,
      totalOut: totals.totalOut,
      netBalance: totals.netBalance,
      openingBalance,
      closingBalance: openingBalance + totals.netBalance,
    }
  } catch (e) {
    if (request !== statsRequest) return
    console.error("Failed to calculate transaction stats:", e)
    statsError.value = 'Could not calculate totals for these filters. Try loading totals again.'
  }
}

watch([pageFilters, () => transactionStore.listVersion], refreshStats, { immediate: true })


function goToCreateTransaction() {
  router.push({ name: "create-transaction", params: { bookId: bookId.value } })
}

function openEditBook() {
  editBookName.value = book.value.name
  showEditBookModal.value = true
}

async function saveBookName() {
  return runOperation(async () => {
    if (!editBookName.value.trim()) return
    await bookStore.updateBook(bookId.value, { name: editBookName.value })
    book.value.name = editBookName.value
    showEditBookModal.value = false
  }, "Could not update book.", false)
}

// Selection mode
function enterSelection() {
  closeOpenSwipe()
  showActionSheet.value = false
  isSelecting.value = true
  selectedIds.value = []
}

function exitSelection() {
  isSelecting.value = false
  selectedIds.value = []
}

function toggleSelection(id) {
  if (selectedIds.value.includes(id)) {
    selectedIds.value = selectedIds.value.filter((selectedId) => selectedId !== id)
  } else {
    selectedIds.value = [...selectedIds.value, id]
  }
}

const allFilteredSelected = computed(() => {
  return (
    filteredTransactions.value.length > 0 &&
    filteredTransactions.value.every((transaction) => selectedIdSet.value.has(transaction.id))
  )
})

function toggleSelectAll() {
  // Selects the rows loaded so far; older pages stay out of memory until the
  // user loads them.
  if (allFilteredSelected.value) {
    selectedIds.value = []
  } else {
    selectedIds.value = filteredTransactions.value.map((transaction) => transaction.id)
  }
}

async function bulkDeleteSelected() {
  const ids = [...selectedIds.value]
  if (ids.length === 0) return

  isProcessing.value = true
  try {
    const snapshots = await transactionStore.deleteTransactions(ids)
    exitSelection()
    queueUndo(snapshots)
  } catch (e) {
    console.error("Failed to delete transactions:", e)
    showToastMessage("Could not delete transactions.", "error")
  } finally {
    isProcessing.value = false
  }
}

// Undo
function queueUndo(snapshots) {
  if (!snapshots || snapshots.length === 0) return

  pendingDeletes.value = [...pendingDeletes.value, ...snapshots]
  const count = pendingDeletes.value.length
  snackbarMessage.value = count === 1 ? "Transaction moved to Trash" : `${count} transactions moved to Trash`
  snackbarRevision.value += 1
  showSnackbar.value = true
}

async function undoDeletes() {
  const snapshots = pendingDeletes.value
  pendingDeletes.value = []
  showSnackbar.value = false
  if (snapshots.length === 0) return

  try {
    await transactionStore.restoreTransactions(snapshots)
    showToastMessage(snapshots.length === 1 ? "Transaction restored." : `${snapshots.length} transactions restored.`, "success")
  } catch (e) {
    console.error("Failed to restore transactions:", e)
    showToastMessage("Could not restore transactions.", "error")
  }
}

function onSnackbarClose() {
  showSnackbar.value = false
  pendingDeletes.value = []
}

// Attachment viewer
function openAttachments({ images, index }) {
  viewerImages.value = images
  viewerIndex.value = index
  showAttachmentViewer.value = true
}

// Pull to refresh
async function handleRefresh() {
  const result = await syncStore.triggerSync()
  if (result?.success) {
    showToastMessage("Synced successfully.", "success")
  } else {
    showToastMessage(result?.message || "Sync failed.", "error")
  }
}
</script>

<template>
  <PageLayout>
    <PageHeader :title="book?.name || 'Book Details'" :back-route="{ name: 'dashboard' }">
      <template #actions>
        <button type="button"
          aria-label="View book charts"
          @click="openCharts"
          class="md-desktop-only rounded-full bg-gray-100 p-2 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
        >
          <IconChartBar class="h-5 w-5" />
        </button>
        <button type="button"
          aria-label="Open book settings"
          @click="router.push({ name: 'book-settings-products', params: { bookId } })"
          class="rounded-full bg-gray-100 p-2 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
        >
          <IconSettings />
        </button>
        <button type="button" aria-label="Rename book"
          @click="openEditBook"
          class="md-desktop-only rounded-full bg-gray-100 p-2 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
        >
          <IconEdit />
        </button>
        <details ref="bookActions" class="md-mobile-only md-overflow" @keydown.esc.stop="closeBookActions(true)" @focusout="!$event.currentTarget.contains($event.relatedTarget) && closeBookActions()">
          <summary ref="bookActionsTrigger" aria-label="More book actions"><IconEllipsisVertical /></summary>
          <div class="md-menu">
            <button type="button" @click="openCharts"><IconChartBar /> View charts</button>
            <button type="button" @click="renameFromBookActions"><IconEdit /> Rename book</button>
          </div>
        </details>
      </template>
    </PageHeader>

    <!-- Content -->
    <main class="pl-4 pt-4" :class="[hasScrubber ? 'pr-14' : 'pr-4', isSelecting ? 'pb-44' : 'pb-24']">
      <BaseError :message="operationError" :action-label="operationAction" :busy="operationBusy" @retry="retryOperation" />
      <PullToRefresh :on-refresh="handleRefresh" :disabled="isSelecting">
        <div class="space-y-4">
          <!-- Stats Toggle -->
          <div class="flex justify-between items-center">
            <DeleteBook v-if="bookId" :book-id="bookId" />

            <SyncIndicator />

            <button
              @click="showStats = !showStats"
              class="md-text-action text-[15px] text-[#007AFF] font-medium flex items-center gap-1"
            >
              {{ showStats ? "Hide Stats" : "Show Stats" }}
              <IconCaretDown class="transition-transform duration-200" :class="{ 'rotate-180': showStats }" />
            </button>
          </div>

          <!-- Stats -->
          <div v-show="showStats" class="transition-all duration-300 ease-in-out">
            <BaseError :message="statsError" @retry="refreshStats" />
            <StatsSummary v-if="statsReady" :stats="filteredStats" />
          </div>

          <!-- Date Filters -->
          <DateRangeTabs
            :model-value="selectedFilter"
            v-model:start-date="startDate"
            v-model:end-date="endDate"
            @update:model-value="handleFilterPick"
          />

          <!-- Month / year browser, only while the All chip is active -->
          <PeriodNavigator
            v-if="selectedFilter === 'all'"
            v-model="periodMode"
            v-model:anchor="periodAnchor"
            :options="periodOptions"
            :can-prev="periodCanPrev"
            :can-next="periodCanNext"
          />

          <!-- Search & Advanced Filters -->
          <div class="flex gap-2">
            <BaseSearchInput v-model="searchQuery" placeholder="Search transactions..." class="min-w-0 flex-1" />
            <button
              @click="enterSelection"
              :disabled="filteredTransactions.length === 0"
              class="md-filter-action flex items-center justify-center w-11 rounded-sm bg-white shadow-sm ring-1 ring-gray-200 text-gray-600 hover:bg-gray-50 active:bg-gray-100 disabled:opacity-40 dark:bg-gray-900 dark:ring-gray-800 dark:text-gray-200 dark:hover:bg-gray-800 dark:active:bg-gray-800"
              aria-label="Select transactions"
            >
              <IconSelect />
            </button>
            <button
              @click="openFilterModal()"
              aria-label="Filter transactions"
              class="md-filter-action flex items-center justify-center w-11 rounded-sm bg-white shadow-sm ring-1 ring-gray-200 text-gray-600 hover:bg-gray-50 active:bg-gray-100 relative dark:bg-gray-900 dark:ring-gray-800 dark:text-gray-200 dark:hover:bg-gray-800 dark:active:bg-gray-800"
            >
              <IconFilter />
              <div
                v-if="activeFiltersCount > 0"
                class="md-badge absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full border-2 border-[#F2F2F7] dark:border-gray-900"
              >
                {{ activeFiltersCount }}
              </div>
            </button>
          </div>

          <!-- Selected Filters -->
          <ActiveFilterChips
            v-if="activeFiltersCount > 0"
            :filters="{
              category: filterCategory,
              paymentMode: filterPaymentMode,
              contact: filterContact,
              product: filterProduct,
            }"
            @clear="clearFilter"
          />

          <BaseError :message="transactionStore.listError" :busy="transactionStore.listLoading" @retry="transactionStore.retryTransactionList" />
          <BaseError :message="periodError" @retry="refreshPeriodBounds" />
          <ResourceState :resources="[categoryStore, paymentModeStore, productStore, contactStore]" />
          <!-- Transactions -->
          <div class="space-y-6">
            <div v-if="monthGroups.length === 0 && !transactionStore.listError" class="py-10 text-center text-gray-500 dark:text-gray-400">
              {{ transactionStore.listLoading ? "Loading transactions..." : "No transactions found." }}
            </div>

            <section
              v-for="month in monthGroups"
              :key="month.key"
              :data-month-key="month.key"
              class="space-y-3"
            >
              <!-- Sticky month header -->
              <div
                class="md-date-heading sticky z-10 flex items-center justify-between rounded-sm bg-gray-50/95 py-2 backdrop-blur dark:bg-gray-950/95"
                :style="{ top: `${headerOffset}px` }"
              >
                <h2 class="text-sm font-semibold uppercase tracking-wide text-gray-700 dark:text-gray-200">
                  {{ month.label }}
                </h2>
                <span class="text-sm font-medium text-gray-600 dark:text-gray-300">
                  {{ formatCurrency(month.amount) }}
                </span>
              </div>

              <div v-for="group in month.days" :key="group.date" class="space-y-3">
                <!-- Date Header -->
                <div class="bg-gray-100 px-4 py-2 rounded-lg text-sm flex justify-between items-center dark:bg-gray-800">
                  <h3 class="font-bold text-gray-900 dark:text-gray-100">{{ group.date }}</h3>
                  <span class="text-gray-600 dark:text-gray-300">{{ formatCurrency(group.amount) }}</span>
                </div>

                <!-- Transactions for this date -->
                <SwipeableTransaction
                  v-for="t in group.transactions"
                  :key="t.id"
                  :transaction="t"
                  :open="openSwipeId === t.id"
                  :selecting="isSelecting"
                  :selected="selectedIdSet.has(t.id)"
                  @open="openSwipeId = $event"
                  @close="onSwipeClose"
                  @select="onTransactionTap"
                  @duplicate="onTransactionDuplicate"
                  @delete="handleDeleteTransaction"
                  @longpress="openTransactionActionSheet"
                  @toggle-select="toggleSelection"
                >
                  <TransactionCard :transaction="t" @view-attachments="openAttachments" />
                </SwipeableTransaction>
              </div>
            </section>

            <!-- Load More Button -->
            <div v-if="hasMoreTransactions && !transactionStore.listError" class="flex justify-center py-4">
              <BaseButton variant="secondary" @click="loadMore"> Load More </BaseButton>
            </div>
          </div>
        </div>
      </PullToRefresh>
    </main>

    <!-- Month scrubber -->
    <nav
      v-if="hasScrubber"
      class="md-month-scrubber fixed right-1 top-1/2 z-30 flex max-h-[60vh] -translate-y-1/2 flex-col items-center gap-0.5 overflow-y-auto rounded-full bg-white/85 px-1 py-2 shadow-sm ring-1 ring-gray-200 backdrop-blur no-scrollbar dark:bg-gray-900/85 dark:ring-gray-700"
      aria-label="Jump to month"
    >
      <button
        v-for="month in monthGroups"
        :key="month.key"
        type="button"
        class="w-9 rounded-full py-2 text-[11px] font-semibold uppercase leading-none transition-colors"
        :class="
          activeMonth === month.key
            ? 'bg-indigo-600 text-white'
            : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800'
        "
        :aria-label="month.label"
        :aria-current="activeMonth === month.key ? 'true' : undefined"
        @click="jumpToMonth(month.key)"
      >
        {{ month.shortLabel }}
      </button>
    </nav>

    <!-- Selection bar -->
    <div
      v-if="isSelecting"
      class="md-selection-bar fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white px-4 pt-3 pb-safe-4 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] dark:border-gray-800 dark:bg-gray-900"
    >
      <div class="mx-auto max-w-lg">
        <div class="flex items-center justify-between gap-3">
          <button
            type="button"
            class="text-sm font-medium text-gray-600 dark:text-gray-300"
            @click="exitSelection"
          >
            Cancel
          </button>
          <span class="text-sm font-semibold text-gray-900 dark:text-gray-100">
            {{ selectedIds.length }} selected
          </span>
          <button
            type="button"
            class="text-sm font-medium text-indigo-600 dark:text-indigo-300"
            @click="toggleSelectAll"
          >
            {{ allFilteredSelected ? "Clear" : "Select all" }}
          </button>
        </div>

        <div class="mt-3 grid grid-cols-2 gap-2">
          <BaseButton
            variant="secondary"
            :disabled="selectedIds.length === 0 || isProcessing"
            @click="initiateBulkMove"
          >
            Move
          </BaseButton>
          <BaseButton
            variant="danger"
            :disabled="selectedIds.length === 0 || isProcessing"
            :loading="isProcessing"
            @click="bulkDeleteSelected"
          >
            Delete
          </BaseButton>
        </div>
      </div>
    </div>

    <!-- Transaction Action Sheet -->
    <BaseBottomSheet v-model="showActionSheet" :title="'Transaction Options'">
      <BaseError :message="operationError" :action-label="operationAction" :busy="operationBusy" @retry="retryOperation" />
      <div class="flex flex-col gap-2">
        <button
          @click="initiateCopy"
          class="w-full text-left px-4 py-3 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg flex items-center gap-3 text-gray-700 dark:text-gray-200"
        >
          <span class="i-heroicons-document-duplicate w-5 h-5"></span>
          Copy Transaction
        </button>
        <button
          @click="initiateMove"
          class="w-full text-left px-4 py-3 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg flex items-center gap-3 text-gray-700 dark:text-gray-200"
        >
          <span class="i-heroicons-arrow-right-on-rectangle w-5 h-5"></span>
          Move Transaction
        </button>
        <button
          @click="initiateDuplicate"
          class="w-full text-left px-4 py-3 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg flex items-center gap-3 text-gray-700 dark:text-gray-200"
        >
          <span class="i-heroicons-clipboard-document w-5 h-5"></span>
          Duplicate Here
        </button>
        <button
          @click="deleteSelectedFromSheet"
          class="w-full text-left px-4 py-3 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg flex items-center gap-3 text-red-600"
        >
          <span class="i-heroicons-trash w-5 h-5"></span>
          Delete Transaction
        </button>
      </div>
    </BaseBottomSheet>

    <!-- Copy/Move Target Book Modal -->
    <BaseModal
      :show="showTargetBookModal"
      :title="
        isBulkTarget
          ? `${targetAction === 'copy' ? 'Copy' : 'Move'} ${selectedIds.length} transactions`
          : targetAction === 'copy'
            ? 'Copy Transaction'
            : 'Move Transaction'
      "
      @close="closeTargetBookModal"
    >
      <BaseError :message="operationError" :action-label="operationAction" :busy="operationBusy" @retry="retryOperation" />
      <div class="space-y-4">
        <p class="text-sm text-gray-600 dark:text-gray-400">
          Select the book where you want to {{ targetAction }}
          {{ isBulkTarget ? "these transactions" : "this transaction" }}.
        </p>

        <BaseSearchableSelect
          v-model="selectedTargetBookId"
          label="Target Book"
          :options="otherBooks.map((b) => ({ label: b.name, value: b.id }))"
          placeholder="Select a book"
        />

        <div
          v-if="selectedTargetBookId"
          class="text-xs bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 p-3 rounded-md space-y-1"
        >
          <p class="font-semibold">Note:</p>
          <ul class="list-disc list-inside space-y-0.5 ml-1">
            <li>Categories, Payment Modes, and Products will be created in the target book if they don't exist.</li>
            <li v-if="targetAction === 'move'" class="text-red-600 dark:text-red-400 font-semibold">
              {{ isBulkTarget ? "These transactions will be" : "This transaction will be" }} DELETED from the current
              book after moving.
            </li>
          </ul>
        </div>

        <div class="flex justify-end gap-3 mt-6">
          <BaseButton variant="ghost" @click="closeTargetBookModal">Cancel</BaseButton>
          <BaseButton
            :disabled="!selectedTargetBookId || isProcessing"
            :loading="isProcessing"
            @click="executeCopyOrMove"
          >
            {{ targetAction === "copy" ? "Copy" : "Move" }}
          </BaseButton>
        </div>
      </div>
    </BaseModal>

    <!-- Duplicate Description Confirmation Modal -->
    <BaseModal
      :show="showDuplicateDescriptionModal"
      title="Duplicate Description"
      @close="showDuplicateDescriptionModal = false"
    >
      <BaseError :message="operationError" :action-label="operationAction" :busy="operationBusy" @retry="retryOperation" />
      <p class="text-gray-600 dark:text-gray-300">
        Do you want to duplicate the description as well?
      </p>

      <div class="flex justify-end gap-3 mt-6">
        <BaseButton variant="ghost" @click="executeDuplicate(false)">No</BaseButton>
        <BaseButton @click="executeDuplicate(true)">Yes</BaseButton>
      </div>
    </BaseModal>

    <!-- Edit Book Modal -->
    <BaseModal :show="showEditBookModal" title="Edit Book Name" @close="showEditBookModal = false">
      <BaseError :message="operationError" :action-label="operationAction" :busy="operationBusy" @retry="retryOperation" />
      <div class="space-y-4">
        <BaseInput v-model="editBookName" label="Book Name" autoFocus />
        <div class="flex justify-end gap-3 mt-6">
          <BaseButton variant="ghost" @click="showEditBookModal = false">Cancel</BaseButton>
          <BaseButton @click="saveBookName">Save</BaseButton>
        </div>
      </div>
    </BaseModal>

    <!-- Filter Modal -->
    <BaseModal :show="showFilterModal" title="Filter Transactions" @close="showFilterModal = false">
      <BaseError :message="operationError" :action-label="operationAction" :busy="operationBusy" @retry="retryOperation" />
      <div class="space-y-4 max-h-[70vh] overflow-y-auto p-1">
        <BaseSearchableSelect
          v-model="tempFilterCategory"
          label="Category"
          :options="[
            { label: 'All Categories', value: '' },
            ...categoryStore.categories.map((c) => ({ label: c.name, value: c.id, description: c.description })),
          ]"
          placeholder="All Categories"
        />

        <BaseSearchableSelect
          v-model="tempFilterPaymentMode"
          label="Payment Mode"
          :options="[
            { label: 'All Payment Modes', value: '' },
            ...paymentModeStore.paymentModes.map((p) => ({ label: p.name, value: p.id, description: p.description })),
          ]"
          placeholder="All Payment Modes"
        />

        <BaseSearchableSelect
          v-model="tempFilterContact"
          label="Contact"
          :options="[
            { label: 'All Contacts', value: '' },
            ...contactStore.contacts.map((c) => ({ label: c.name, value: c.id, description: c.phone })),
          ]"
          placeholder="All Contacts"
        />

        <BaseSearchableSelect
          v-model="tempFilterProduct"
          label="Product"
          :options="[
            { label: 'All Products', value: '' },
            ...productStore.products.map((p) => ({ label: p.name, value: p.id, description: p.description })),
          ]"
          placeholder="All Products"
        />

        <div class="flex justify-end gap-3 mt-6">
          <BaseButton variant="ghost" @click="resetFilters">Reset</BaseButton>
          <BaseButton @click="applyFilters">Apply</BaseButton>
        </div>
      </div>
    </BaseModal>

    <BaseSnackbar
      :show="showSnackbar"
      :message="snackbarMessage"
      action-label="Undo"
      :revision="snackbarRevision"
      @action="undoDeletes"
      @close="onSnackbarClose"
    />

    <BaseToast :show="showToast" :message="toastMessage" :type="toastType" @close="showToast = false" />

    <AttachmentViewer
      v-model="showAttachmentViewer"
      :images="viewerImages"
      :start-index="viewerIndex"
    />
  </PageLayout>

  <!-- FAB -->
  <FloatingActionButton raised :show="!isSelecting && !showSnackbar" @click="goToCreateTransaction" />
</template>
