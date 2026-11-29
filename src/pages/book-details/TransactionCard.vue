<script setup>
import { computed } from "vue"

import { formatTime } from "@/utils/dateUtils"
import { descriptionToText } from "@/utils/description"
import { formatCurrency } from "@/utils/moneyUtils"
import { resizedImageUrls } from "@/utils/imageUtils"
import { useCategoryStore } from "@/store/categoryStore"
import { usePaymentModeStore } from "@/store/paymentModeStore"

const props = defineProps({
  transaction: {
    type: Object,
    required: true,
  },
})

const emit = defineEmits(["view-attachments"])

const formattedTime = computed(() => {
  return formatTime(props.transaction.date)
})

const categoryStore = useCategoryStore()
const paymentModeStore = usePaymentModeStore()

const categories = computed(() => {
  return categoryStore.categories.filter((c) => props.transaction.category_ids.includes(c.id))
})

const paymentMode = computed(() => {
  if (!props.transaction.payment_mode_id) return null
  return paymentModeStore.paymentModes.find((p) => p.id === props.transaction.payment_mode_id)
})

const formattedAmount = computed(() => formatCurrency(props.transaction.amount))

const descriptionText = computed(() => descriptionToText(props.transaction.description))

const productsTotal = computed(() => {
  if (!props.transaction.products || props.transaction.products.length === 0) return 0
  return props.transaction.products.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0)
})

const discount = computed(() => parseFloat(props.transaction.discount) || 0)
const charge = computed(() => parseFloat(props.transaction.charge) || 0)

const allImages = computed(() => {
  const images = []
  // Transaction attachments
  if (props.transaction.attachments) {
    images.push(...props.transaction.attachments)
  }
  // Product attachments
  if (props.transaction.products) {
    props.transaction.products.forEach((p) => {
      if (p.attachments) {
        images.push(...p.attachments)
      }
    })
  }
  return images
})
</script>

<template>
  <div class="md-card rounded-sm bg-white p-4 shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
    <!-- Row 1: Type + Category + Calculation -->
    <div class="md-transaction-heading flex items-center justify-between mb-3">
      <div class="flex items-center gap-2">
        <span class="md-mobile-only md-transaction-tag md-transaction-type" :data-type="transaction.type">{{ transaction.type === 'in' ? 'Cash in' : 'Cash out' }}</span>
        <!-- Type Label -->
        <span
          v-if="paymentMode"
          :class="[
            'md-transaction-tag px-3 py-1 rounded-md text-xs font-medium',
            'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-100',
          ]"
        >
          {{ paymentMode.name }}
        </span>

        <!-- Category Label -->
        <span
          v-for="category in categories"
          :key="category.id"
          class="md-transaction-tag px-3 py-1 rounded-md text-xs font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-100"
        >
          {{ category.name }}
        </span>
      </div>

      <!-- Calculation / Final Amount -->
      <div class="text-right">
        <div class="text-sm text-gray-600 dark:text-gray-300">
          <span v-if="productsTotal > 0" :class="transaction.type === 'in' ? 'text-green-600' : 'text-red-600'">{{
            formatCurrency(productsTotal)
          }}</span>
          <span v-if="discount > 0" class="text-green-600"> - {{ formatCurrency(discount) }}</span>
          <span v-if="charge > 0" class="text-red-600"> + {{ formatCurrency(charge) }}</span>
          <span
            v-if="productsTotal !== transaction.amount"
            :class="transaction.type === 'in' ? 'text-green-600' : 'text-red-600'"
          >
            <span v-if="productsTotal > 0 || discount > 0 || charge > 0"> =</span> {{ formattedAmount }}
          </span>
        </div>
      </div>
    </div>

    <!-- Row 2: Product Items -->
    <div v-if="transaction.products && transaction.products.length > 0" class="space-y-1 mb-2">
      <div
        v-for="(product, index) in transaction.products"
        :key="index"
        class="flex items-center justify-between text-xs gap-2"
      >
        <div class="flex-1 flex items-center justify-between gap-2 text-gray-700 dark:text-gray-200">
          <span class="font-medium">{{ product.name }}</span>
          <span v-if="product.quantity > 1" class="text-gray-500 dark:text-gray-400"
            >{{ product.quantity }} × {{ formatCurrency(product.rate) }}</span
          >
        </div>
        <span class="text-gray-900 font-medium inline-block min-w-[50px] text-right dark:text-gray-100">{{
          formatCurrency(product.amount)
        }}</span>
      </div>
    </div>

    <!-- Row 3: Description + Time -->
    <div class="flex justify-between items-start gap-2">
      <span
        class="text-xs text-gray-600 flex-1 whitespace-pre-wrap break-words dark:text-gray-300"
      >{{ descriptionText }}</span>
      <span class="text-xs text-gray-500 shrink-0 dark:text-gray-400">{{ formattedTime }}</span>
    </div>

    <div
      v-if="allImages.length > 0"
      class="md-transaction-attachments flex items-start gap-2"
      :class="{
        'mt-2': descriptionText,
      }"
    >
      <button
        v-for="(attachment, index) in resizedImageUrls({ imageUrls: allImages })"
        :key="`${transaction.id}-${attachment}`"
        type="button"
        class="shrink-0 overflow-hidden rounded-sm ring-1 ring-gray-200 active:opacity-70 dark:ring-gray-700"
        aria-label="View attachment"
        @click.stop="emit('view-attachments', { images: allImages, index })"
      >
        <img alt="" class="h-11 w-11 object-cover" :src="attachment" loading="lazy" />
      </button>
    </div>
  </div>
</template>
