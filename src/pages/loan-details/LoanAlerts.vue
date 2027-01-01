<script setup>
import BaseButton from "@/components/common/BaseButton.vue"

defineProps({ alerts: { type: Array, required: true } })
defineEmits(["rate", "pay", "renew", "repaid"])

const tones = {
  danger: "border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100",
  warning: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100",
  info: "border-indigo-200 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-100",
}
</script>

<template>
  <ul v-if="alerts.length" class="space-y-3" aria-label="Needs attention">
    <li
      v-for="alert in alerts"
      :key="`${alert.type}-${alert.termId}-${alert.key}`"
      :class="['rounded-sm border p-3', tones[alert.tone]]"
    >
      <p class="text-sm font-semibold">{{ alert.title }}</p>
      <p class="mt-0.5 text-sm">{{ alert.message }}</p>
      <div v-if="alert.type !== 'maturity' || alert.canClose" class="mt-3 flex flex-wrap gap-2">
        <BaseButton v-if="alert.type === 'rate'" size="sm" @click="$emit('rate', alert)">Enter rate</BaseButton>
        <BaseButton v-else-if="alert.type === 'quarter'" size="sm" @click="$emit('pay', alert)">Mark as paid</BaseButton>
        <template v-else>
          <BaseButton size="sm" @click="$emit('renew')">Renew loan</BaseButton>
          <BaseButton size="sm" variant="secondary" @click="$emit('repaid', alert)">Mark as repaid</BaseButton>
        </template>
      </div>
    </li>
  </ul>
</template>
