<script setup>
import { ref, watch } from "vue"

import { roundAmount } from "@/utils/dateUtils"
import IconX from "@/assets/icons/IconX.vue"
import IconPlus from "@/assets/icons/IconPlus.vue"
import IconMinus from "@/assets/icons/IconMinus.vue"
import BaseInput from "@/components/common/BaseInput.vue"
import SearchableSelect from "@/components/common/BaseSearchableSelect.vue"

const props = defineProps({
  modelValue: {
    type: Object,
    required: true,
  },
  products: {
    type: Array,
    default: () => [],
  },
  productIndex: {
    type: Number,
    default: 0,
  },
})

const emit = defineEmits(["update:modelValue", "remove"])

const item = ref({ ...props.modelValue })

// Watch for external changes
watch(
  () => props.modelValue,
  (newVal) => {
    item.value = { ...newVal }
  },
  { deep: true }
)

// Auto-calc logic
function updateField(field, value) {
  const number = parseFloat(value)
  item.value[field] = Number.isFinite(number) ? number : ""
  if (field === "amount") updateQuantity()
  else updateAmount()
}

function updateAmount() {
  const qty = parseFloat(item.value.quantity) || 0
  const rate = parseFloat(item.value.rate) || 0
  item.value.amount = roundAmount(qty * rate)
  emitUpdate()
}

function updateQuantity() {
  const rate = parseFloat(item.value.rate) || 0
  const amount = parseFloat(item.value.amount) || 0
  if (rate !== 0) {
    item.value.quantity = roundAmount(amount / rate)
  }
  emitUpdate()
}

function emitUpdate() {
  emit("update:modelValue", item.value)
}

function incrementQuantity() {
  item.value.quantity++
  updateAmount()
}

function decrementQuantity() {
  if (item.value.quantity === 1) return
  item.value.quantity--
  updateAmount()
}

function onProductSelect(productId) {
  const product = props.products.find((p) => p.id === productId)
  if (product) {
    item.value.product_id = productId
    item.value.name = product.name
    item.value.rate = parseFloat(product.rate) || 0
    updateAmount()
  } else {
    // If no product selected, reset
    item.value.product_id = null
    item.value.name = ""
    emitUpdate()
  }
}
</script>

<template>
  <div :class="['md-product-line relative py-4', productIndex === 0 ? '-mt-4' : '']">
    <button type="button" aria-label="Remove product line item"
      @click="$emit('remove')"
      class="md-product-remove absolute top-5 -right-4 p-2 text-red-500 z-10 hover:bg-red-50 rounded-full dark:hover:bg-red-900/20"
    >
      <IconX class="h-5 w-5" />
    </button>

    <div class="grid grid-cols-1 gap-3">
      <!-- Product Select or Name Input -->
      <div>
        <SearchableSelect
          v-if="products.length > 0"
          :model-value="item.product_id"
          @update:model-value="onProductSelect($event)"
          :options="products.map((p) => ({ label: p.name, value: p.id, description: p.description }))"
          placeholder="Select Product"
        />
        <input
          v-else
          v-model="item.name"
          @input="emitUpdate"
          aria-label="Product name"
          placeholder="Product Name"
          class="w-full rounded-sm border-gray-200 bg-gray-50 px-4 py-2.5 text-gray-900 placeholder-gray-400 transition-colors focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder-gray-500"
        />
      </div>

      <div class="md-product-values grid grid-cols-3 gap-2">
        <BaseInput
          :model-value="item.quantity"
          type="number"
          step="0.01"
          label="Qty"
          placeholder="0"
          enterkeyhint="next"
          @update:model-value="updateField('quantity', $event)"
        >
          <template #after-input>
            <div class="md-quantity-actions flex flex-col justify-end gap-0.5 h-full">
              <button type="button" aria-label="Increase quantity"
                class="border rounded-sm border-gray-200 p-1 w-8 flex items-center justify-center dark:border-gray-700 dark:hover:bg-gray-800"
                @click.prevent="incrementQuantity"
              >
                <IconPlus class="h-3 w-3" />
              </button>
              <button type="button" aria-label="Decrease quantity"
                class="border rounded-sm border-gray-200 p-1 w-8 flex items-center justify-center dark:border-gray-700 dark:hover:bg-gray-800"
                @click.prevent="decrementQuantity"
              >
                <IconMinus class="h-3 w-3" />
              </button>
            </div>
          </template>
        </BaseInput>
        <BaseInput
          :model-value="item.rate"
          type="number"
          step="0.01"
          label="Rate"
          placeholder="0.00"
          enterkeyhint="next"
          @update:model-value="updateField('rate', $event)"
        />
        <BaseInput
          :model-value="item.amount"
          type="number"
          step="0.01"
          label="Amount"
          placeholder="0.00"
          enterkeyhint="done"
          @update:model-value="updateField('amount', $event)"
        />
      </div>
    </div>
  </div>
</template>
