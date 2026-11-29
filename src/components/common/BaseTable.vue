<script setup>
import { ref, computed, watch } from "vue"
import BaseInput from "@/components/common/BaseInput.vue"
import BaseButton from "@/components/common/BaseButton.vue"
import IconChevronLeft from "@/assets/icons/IconChevronLeft.vue"
import IconChevronRight from "@/assets/icons/IconChevronRight.vue"
import IconSearch from "@/assets/icons/IconSearch.vue"

const props = defineProps({
  columns: {
    type: Array,
    required: true,
    // { key, label, sortable, format, align }
  },
  data: {
    type: Array,
    required: true,
  },
  defaultSort: {
    type: Object,
    default: () => ({ key: "", direction: "asc" }),
  },
  pageSize: {
    type: Number,
    default: 10,
  },
})

// State
const searchQuery = ref("")
const currentPage = ref(1)
const sortKey = ref(props.defaultSort.key)
const sortDirection = ref(props.defaultSort.direction)

// Reset page on search
watch(searchQuery, () => {
  currentPage.value = 1
})

function resetPage() {
  currentPage.value = 1
}

defineExpose({ resetPage })

// Sorting Logic
function toggleSort(key) {
  if (sortKey.value === key) {
    sortDirection.value = sortDirection.value === "asc" ? "desc" : "asc"
  } else {
    sortKey.value = key
    sortDirection.value = "desc" // Default to desc for new columns (often better for numbers)
  }
}

// Filtered & Sorted Data
const processedData = computed(() => {
  let result = [...props.data]

  // 1. Search
  if (searchQuery.value) {
    const query = searchQuery.value.toLowerCase()
    result = result.filter((row) => {
      return props.columns.some((col) => {
        const val = row[col.key]
        return String(val).toLowerCase().includes(query)
      })
    })
  }

  // 2. Sort
  if (sortKey.value) {
    result.sort((a, b) => {
      const valA = a[sortKey.value]
      const valB = b[sortKey.value]

      if (valA === valB) return 0

      const modifier = sortDirection.value === "asc" ? 1 : -1

      // Check if numbers
      if (!isNaN(parseFloat(valA)) && !isNaN(parseFloat(valB))) {
        return (valA - valB) * modifier
      }

      return String(valA).localeCompare(String(valB)) * modifier
    })
  }

  return result
})

// Pagination Logic
const totalPages = computed(() => Math.ceil(processedData.value.length / props.pageSize))

const paginatedData = computed(() => {
  const start = (currentPage.value - 1) * props.pageSize
  return processedData.value.slice(start, start + props.pageSize)
})

function nextPage() {
  if (currentPage.value < totalPages.value) currentPage.value++
}

function prevPage() {
  if (currentPage.value > 1) currentPage.value--
}
</script>

<template>
  <div
    class="md-card md-table bg-white rounded-lg shadow-sm border border-gray-100 overflow-hidden dark:bg-gray-900 dark:border-gray-800"
  >
    <!-- Header / Controls -->
    <div
      class="p-4 border-b border-gray-100 flex flex-col sm:flex-row justify-between items-center gap-4 dark:border-gray-800"
    >
      <h3 v-if="$slots.title" class="font-medium text-gray-900 dark:text-gray-100"><slot name="title"></slot></h3>
      <div class="w-full sm:w-64">
        <div class="relative">
          <input
            v-model="searchQuery"
            type="text"
            aria-label="Search table"
            placeholder="Search..."
            class="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 transition-colors dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:placeholder-gray-500"
          />
          <IconSearch class="absolute left-3 top-3 w-4 h-4 text-gray-400 dark:text-gray-500" />
        </div>
      </div>
    </div>

    <div v-if="$slots.filters" class="px-4 py-2">
      <slot name="filters"></slot>
    </div>

    <!-- Table -->
    <div class="md-table-scroll overflow-x-auto">
      <table class="w-full text-sm text-left">
        <thead
          class="bg-gray-50 text-gray-600 font-medium border-b border-gray-100 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700"
        >
          <tr>
            <th
              v-for="col in columns"
              :key="col.key"
              :tabindex="col.sortable ? 0 : undefined"
              :aria-sort="col.sortable && sortKey === col.key ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined"
              @keydown.enter.prevent="col.sortable ? toggleSort(col.key) : null"
              @keydown.space.prevent="col.sortable ? toggleSort(col.key) : null"
              @click="col.sortable ? toggleSort(col.key) : null"
              :class="[
                'px-4 py-3 select-none',
                col.align === 'right' ? 'text-right' : 'text-left',
                col.sortable ? 'cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700/50' : '',
              ]"
            >
              <div class="flex items-center gap-1" :class="{ 'justify-end': col.align === 'right' }">
                {{ col.label }}
                <span v-if="sortKey === col.key" class="text-xs text-indigo-500 dark:text-indigo-300">
                  {{ sortDirection === "asc" ? "↑" : "↓" }}
                </span>
              </div>
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-800">
          <tr
            v-for="(row, index) in paginatedData"
            :key="index"
            class="hover:bg-gray-50 transition-colors dark:hover:bg-gray-800"
            :class="{ 'cursor-pointer': $attrs.onRowClick }"
            @click="$emit('row-click', row)"
          >
            <template v-for="(col, columnIndex) in columns" :key="col.key">
              <td
                v-if="!col.hidden || !col.hidden(row)"
                :class="[
                  'px-4 py-3 text-gray-900 dark:text-gray-100',
                  row.classes || '',
                  col.align === 'right' ? 'text-right' : 'text-left',
                ]"
                :colspan="col.colspan ? col.colspan(row) : 1"
              >
                <slot :name="`cell-${col.key}`" :row="row" :value="row[col.key]">
                  <button v-if="$attrs.onRowClick && columnIndex === 0" type="button" class="md-table-row-action" @click.stop="$emit('row-click', row)">
                    {{ col.format ? col.format(row[col.key]) : row[col.key] }}
                  </button>
                  <template v-else>{{ col.format ? col.format(row[col.key]) : row[col.key] }}</template>
                </slot>
              </td>
            </template>
          </tr>
          <tr v-if="paginatedData.length === 0">
            <td :colspan="columns.length" class="px-4 py-8 text-center text-gray-500 dark:text-gray-400">
              No data found.
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Pagination -->
    <div
      v-if="totalPages > 1"
      class="p-4 border-t border-gray-100 flex items-center justify-between dark:border-gray-800"
    >
      <span class="text-xs text-gray-500 dark:text-gray-400"> Page {{ currentPage }} of {{ totalPages }} </span>
      <div class="flex gap-2">
        <button
          aria-label="Previous page"
          @click="prevPage"
          :disabled="currentPage === 1"
          class="p-1 rounded-md hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed dark:hover:bg-gray-800 dark:text-gray-100"
        >
          <IconChevronLeft class="w-5 h-5 text-gray-600 dark:text-gray-200" />
        </button>
        <button type="button" aria-label="Next page"
          @click="nextPage"
          :disabled="currentPage === totalPages"
          class="p-1 rounded-md hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed dark:hover:bg-gray-800 dark:text-gray-100"
        >
          <IconChevronRight class="w-5 h-5 text-gray-600 dark:text-gray-200" />
        </button>
      </div>
    </div>
  </div>
</template>
