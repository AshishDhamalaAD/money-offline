<script setup>
defineProps({
  modelValue: { type: String, required: true },
  tabs: { type: Array, required: true },
  label: { type: String, required: true },
})
defineEmits(["update:modelValue"])
</script>

<template>
  <div class="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-1" role="group" :aria-label="label">
    <button
      v-for="tab in tabs"
      :key="tab.id"
      type="button"
      :aria-pressed="modelValue === tab.id"
      :class="[
        'whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors',
        modelValue === tab.id
          ? 'bg-indigo-600 text-white shadow-md dark:bg-indigo-500'
          : 'bg-white text-gray-600 shadow-sm ring-1 ring-gray-200 dark:bg-gray-900 dark:text-gray-200 dark:ring-gray-700',
      ]"
      @click="$emit('update:modelValue', tab.id)"
    >
      {{ tab.label }}
    </button>
  </div>
</template>
