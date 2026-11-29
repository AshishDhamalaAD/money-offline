<script setup>
import { computed } from "vue"
import { useRoute, useRouter } from "vue-router"

import { useCenteredTab } from "@/composables/useCenteredTab"

const props = defineProps({
  bookId: {
    type: [Number, String],
    required: true,
  },
})

const route = useRoute()
const router = useRouter()

const tabs = [
  { id: "trash", label: "Trash", routeName: "book-settings-trash" },
  { id: "products", label: "Products", routeName: "book-settings-products" },
  { id: "categories", label: "Categories", routeName: "book-settings-categories" },
  { id: "payment-modes", label: "Payment Modes", routeName: "book-settings-payment-modes" },
  { id: "budgets", label: "Budgets", routeName: "book-settings-budgets" },
  { id: "recurring", label: "Recurring", routeName: "book-settings-recurring" },
]

const activeTab = computed(() => {
  if (route.name?.includes("trash")) return "trash"
  if (route.name?.includes("products")) return "products"
  if (route.name?.includes("categories")) return "categories"
  if (route.name?.includes("payment-modes")) return "payment-modes"
  if (route.name?.includes("budgets")) return "budgets"
  if (route.name?.includes("recurring")) return "recurring"
  return "products"
})

// Each tab is a separate route, so the strip remounts at its start. Centre the
// active tab instead of leaving Budgets / Recurring hidden off-screen.
const { scroller, registerButton } = useCenteredTab(activeTab)

function navigateToTab(tab) {
  router.push({
    name: tab.routeName,
    params: { bookId: props.bookId },
  })
}
</script>

<template>
  <nav ref="scroller" class="md-tabs flex overflow-x-auto pb-2 pt-1 px-1 gap-2 no-scrollbar -mx-1" aria-label="Book settings">
    <button
      v-for="tab in tabs"
      :key="tab.id"
      :ref="registerButton(tab.id)"
      type="button"
      :aria-current="activeTab === tab.id ? 'page' : undefined"
      @click="navigateToTab(tab)"
      :class="[
        'rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors',
        activeTab === tab.id
          ? 'bg-indigo-600 text-white shadow-md dark:bg-indigo-500'
          : 'bg-white text-gray-600 ring-1 ring-gray-200 shadow-sm dark:bg-gray-900 dark:text-gray-200 dark:ring-gray-700',
      ]"
    >
      {{ tab.label }}
    </button>
  </nav>
</template>
