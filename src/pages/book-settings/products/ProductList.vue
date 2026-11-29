<script setup>
import { usePageFeedback } from "@/composables/usePageFeedback"
import BaseError from "@/components/common/BaseError.vue"

import ResourceState from "@/components/common/ResourceState.vue"
import { ref, onMounted, computed, watch } from "vue"
import { useRoute, useRouter } from "vue-router"

import { resizedImageUrls } from "@/utils/imageUtils"
import { formatCurrency } from "@/utils/moneyUtils"
import { useBookStore } from "@/store/bookStore"
import { useProductStore } from "@/store/productStore"
import IconChevronRight from "@/assets/icons/IconChevronRight.vue"
import BaseButton from "@/components/common/BaseButton.vue"
import BaseSearchInput from "@/components/common/BaseSearchInput.vue"
import ProductHistoryButton from "@/components/common/ProductHistoryButton.vue"
import PageLayout from "@/components/layout/PageLayout.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import SettingsTabs from "../components/SettingsTabs.vue"

const { operationError, operationBusy, operationReady, operationAction, retryOperation, runOperation, reportFailure } = usePageFeedback()

const route = useRoute()
const router = useRouter()
const bookStore = useBookStore()
const productStore = useProductStore()

const bookId = parseInt(route.params.bookId)
const book = ref(null)

onMounted(async () => {
  return runOperation(async () => {
    if (!bookId) return
    book.value = await bookStore.getBook(bookId)
    productStore.watchProducts(bookId)
  }, "Could not load products.", true)
})

const searchQuery = ref(route.query.search || "")

// Update URL when search changes
watch(searchQuery, (newQuery) => {
  const query = { ...route.query, search: newQuery || undefined }
  router.replace({ query })
})

const filteredItems = computed(() => {
  const items = productStore.products.sort((p1, p2) => new Date(p2.created_at) - new Date(p1.created_at))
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
    name: "book-settings-products-new",
    params: { bookId },
    query: {
      search: searchQuery.value || undefined,
      limit: visibleLimit.value !== paginationLimit ? visibleLimit.value : undefined,
    },
  })
}

function navigateToEdit(item) {
  router.push({
    name: "book-settings-products-edit",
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
    <PageHeader :title="`${book?.name || ''}`" :back-route="{ name: 'book-details', params: { id: bookId } }" />

    <main class="p-4 space-y-6">
      <BaseError :message="operationError" :action-label="operationAction" :busy="operationBusy" @retry="retryOperation" />
      <ResourceState :resources="[productStore]">
      <SettingsTabs :book-id="bookId" />

      <div class="space-y-4">
        <div class="flex flex-col gap-4">
          <div class="flex justify-between items-center">
            <h2 class="text-lg font-semibold text-gray-800 dark:text-gray-100">
              Manage Products
              <span class="text-sm font-normal" v-if="filteredItems.length > 0 && filteredItems.length > visibleLimit">
                ({{ paginatedItems.length }}/{{ filteredItems.length }})
              </span>
            </h2>
            <BaseButton size="sm" @click="navigateToAdd">Add New</BaseButton>
          </div>

          <div>
            <BaseSearchInput v-model="searchQuery" placeholder="Search products..." />
          </div>
        </div>

        <div class="space-y-3">
          <div
            v-for="item in paginatedItems"
            :key="item.id"
            @click="navigateToEdit(item)"
            class="md-card md-list-row flex justify-between items-center gap-2 bg-white p-4 rounded-sm shadow-sm cursor-pointer hover:bg-gray-50 transition-colors dark:bg-gray-900 dark:hover:bg-gray-800 dark:border dark:border-gray-800"
          >
            <div class="flex items-center gap-4">
              <div v-if="item.attachments && item.attachments.length > 0" class="shrink-0 relative">
                <span
                  v-if="item.attachments.length > 1"
                  class="absolute -top-2 -right-2 bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center"
                  >{{ item.attachments.length }}</span
                >
                <img
                  :src="resizedImageUrls({ imageUrls: item.attachments })[0]"
                  alt=""
                  class="w-8 h-8 object-cover rounded-full"
                />
              </div>
              <div>
                <p class="font-medium text-gray-900 dark:text-gray-100"><button type="button" class="rounded-sm text-left" @click.stop="navigateToEdit(item)">{{ item.name }}</button></p>
                <p class="text-xs text-gray-500 dark:text-gray-400">Rate: {{ formatCurrency(item.rate) }}</p>
                <p class="text-xs text-gray-400 dark:text-gray-500">{{ item.description }}</p>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <ProductHistoryButton :product-id="item.id" :book-id="bookId" />
              <IconChevronRight class="text-gray-400 dark:text-gray-500" />
            </div>
          </div>
          <div v-if="filteredItems.length === 0" class="text-center text-gray-500 py-8 dark:text-gray-400">
            No products found.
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
