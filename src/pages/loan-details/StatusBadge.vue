<script setup>
defineProps({ status: { type: String, required: true } })

const badges = {
  paid: ["Paid", "bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-200"],
  overdue: ["Overdue", "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200"],
  due: ["Due soon", "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200"],
  upcoming: ["Not due yet", "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200"],
  past: ["Past", "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200"],
  current: ["Current", "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-100"],
  future: ["Future", "text-gray-500 ring-1 ring-gray-200 dark:text-gray-400 dark:ring-gray-700"],
}
</script>

<template>
  <span :class="['inline-block shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', badges[status][1]]">
    {{ badges[status][0] }}
  </span>
</template>
