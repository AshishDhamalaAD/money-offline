<script setup>
import { usePageFeedback } from "@/composables/usePageFeedback"
import BaseError from "@/components/common/BaseError.vue"

import ResourceState from "@/components/common/ResourceState.vue"
import { ref, onMounted, computed, watch } from "vue"
import { useRoute, useRouter } from "vue-router"

import { useBookStore } from "@/store/bookStore"
import { usePaymentModeStore } from "@/store/paymentModeStore"
import IconChevronRight from "@/assets/icons/IconChevronRight.vue"
import BaseButton from "@/components/common/BaseButton.vue"
import BaseSearchInput from "@/components/common/BaseSearchInput.vue"
import PageLayout from "@/components/layout/PageLayout.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import SettingsTabs from "../components/SettingsTabs.vue"

const { operationError, operationBusy, operationReady, operationAction, retryOperation, runOperation, reportFailure } = usePageFeedback()

const route = useRoute()
const router = useRouter()
const bookStore = useBookStore()
const paymentModeStore = usePaymentModeStore()

const bookId = parseInt(route.params.bookId)
const book = ref(null)

onMounted(async () => {
  return runOperation(async () => {
    if (!bookId) return
    book.value = await bookStore.getBook(bookId)
    paymentModeStore.watchPaymentModes(bookId)
  }, "Could not load payment methods.", true)
})

const searchQuery = ref(route.query.search || "")

// Update URL when search changes
watch(searchQuery, (newQuery) => {
  const query = { ...route.query, search: newQuery || undefined }
  router.replace({ query })
})

const filteredItems = computed(() => {
  const items = paymentModeStore.paymentModes
  if (!searchQuery.value) return items

  const query = searchQuery.value.toLowerCase()
  return items.filter(
    (item) =>
      item.name.toLowerCase().includes(query) || (item.description && item.description.toLowerCase().includes(query))
  )
})

// Pagination
const paginationLimit = 10
const visibleLimit = ref(parseInt(route.query.limit) || paginationLimit)

const paginatedItems = computed(() => {
  return filteredItems.value.slice(0, visibleLimit.value)
})

const hasMoreItems = computed(() => {
  return visibleLimit.value < filteredItems.value.length
})

function loadMore() {
  visibleLimit.value += paginationLimit
}

// Reset pagination when filters change
watch(searchQuery, () => {
  visibleLimit.value = paginationLimit
})

// Update URL when pagination changes
watch(visibleLimit, (newLimit) => {
  if (newLimit !== paginationLimit) {
    const query = { ...route.query, limit: newLimit }
    router.replace({ query })
  } else {
    const query = { ...route.query }
    delete query.limit
    router.replace({ query })
  }
})

function navigateToAdd() {
  router.push({
    name: "book-settings-payment-modes-new",
    params: { bookId },
    query: {
      search: searchQuery.value || undefined,
      limit: visibleLimit.value !== paginationLimit ? visibleLimit.value : undefined,
    },
  })
}

function navigateToEdit(item) {
  router.push({
    name: "book-settings-payment-modes-edit",
    params: {
      bookId,
      id: item.id,
    },
    query: {
      search: searchQuery.value || undefined,
      limit: visibleLimit.value !== paginationLimit ? visibleLimit.value : undefined,
    },
  })
}
</script>

<template>
  <PageLayout>
    <PageHeader :title="`${book?.name || 'Book'}`" :back-route="{ name: 'book-details', params: { id: bookId } }" />

    <main class="p-4 space-y-6">
      <BaseError :message="operationError" :action-label="operationAction" :busy="operationBusy" @retry="retryOperation" />
      <ResourceState :resources="[paymentModeStore]">
      <SettingsTabs :book-id="bookId" />

      <div class="space-y-4">
        <div class="flex flex-col gap-4">
          <div class="flex justify-between items-center">
            <h2 class="text-lg font-semibold text-gray-800 dark:text-gray-100">
              Manage Payment Modes
              <span class="text-sm font-normal" v-if="filteredItems.length > 0 && filteredItems.length > visibleLimit">
                ({{ paginatedItems.length }}/{{ filteredItems.length }})
              </span>
            </h2>
            <BaseButton size="sm" @click="navigateToAdd">Add New</BaseButton>
          </div>

          <div>
            <BaseSearchInput v-model="searchQuery" placeholder="Search payment modes..." />
          </div>
        </div>

        <div class="space-y-3">
          <div
            v-for="item in paginatedItems"
            :key="item.id"
            @click="navigateToEdit(item)"
            role="button"
            tabindex="0"
            @keydown.enter.self.prevent="navigateToEdit(item)"
            @keydown.space.self.prevent="navigateToEdit(item)"
            class="md-card md-list-row flex justify-between items-center bg-white p-4 rounded-sm shadow-sm cursor-pointer hover:bg-gray-50 transition-colors dark:bg-gray-900 dark:hover:bg-gray-800 dark:border dark:border-gray-800"
          >
            <div>
              <p class="font-medium text-gray-900 dark:text-gray-100">{{ item.name }}</p>
              <p class="text-xs text-gray-500 dark:text-gray-400">{{ item.description }}</p>
            </div>
            <IconChevronRight class="text-gray-400 dark:text-gray-500" />
          </div>
          <div v-if="filteredItems.length === 0" class="text-center text-gray-500 py-8 dark:text-gray-400">
            No payment modes found.
          </div>
          <div v-if="hasMoreItems" class="flex justify-center py-4">
            <BaseButton variant="secondary" @click="loadMore">Load More</BaseButton>
          </div>
        </div>
      </div>
          </ResourceState>
    </main>
  </PageLayout>
</template>
