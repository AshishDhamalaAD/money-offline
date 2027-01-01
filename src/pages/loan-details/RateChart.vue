<script setup>
import { computed, onMounted, onUnmounted, ref } from "vue"
import { Line } from "vue-chartjs"
import { CategoryScale, Chart as ChartJS, Legend, LineElement, LinearScale, PointElement, Tooltip } from "chart.js"

import { createChartOptions } from "@/utils/chartOptions"
import { ratePercent } from "@/utils/loanFormat"

ChartJS.register(CategoryScale, Legend, LineElement, LinearScale, PointElement, Tooltip)

const props = defineProps({
  rows: { type: Array, required: true },
  hasPrevious: Boolean,
})

// Each theme has its own colour steps, checked for contrast and colour blindness.
const THEMES = {
  light: { final: "#257de0", base: "#f47230", previous: "#00b894", surface: "#ffffff", ink: "#4b5563", grid: "#e5e7eb" },
  dark: { final: "#338ced", base: "#e76624", previous: "#00a888", surface: "#101828", ink: "#d1d5db", grid: "#1f2937" },
}
const isDark = ref(document.documentElement.classList.contains("dark"))
const observer = new MutationObserver(() => {
  isDark.value = document.documentElement.classList.contains("dark")
})
onMounted(() => observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] }))
onUnmounted(() => observer.disconnect())
const colors = computed(() => (isDark.value ? THEMES.dark : THEMES.light))

function series(label, key, color, borderDash = []) {
  return {
    label,
    data: props.rows.map((row) => row[key]),
    borderColor: color,
    backgroundColor: color,
    borderWidth: 2,
    borderDash,
    pointRadius: 4,
    pointHoverRadius: 6,
    pointBorderWidth: 2,
    pointBorderColor: colors.value.surface,
    spanGaps: true,
  }
}

const chartData = computed(() => ({
  labels: props.rows.map((row) => row.short),
  datasets: [
    series("Final rate", "final", colors.value.final),
    series("Base rate", "base", colors.value.base),
    ...(props.hasPrevious ? [series("Final rate, last term", "previous", colors.value.previous, [6, 4])] : []),
  ],
}))

const chartOptions = computed(() => {
  const options = createChartOptions()
  const { ink, grid } = colors.value
  options.plugins.tooltip.callbacks = {
    title: ([item]) => props.rows[item.dataIndex].label,
    label: (item) => `${item.dataset.label}: ${ratePercent(item.parsed.y)}`,
  }
  options.plugins.legend.labels.color = ink
  options.scales = {
    x: { grid: { display: false }, ticks: { color: ink, maxRotation: 0, autoSkipPadding: 12 } },
    y: { grid: { color: grid }, border: { display: false }, ticks: { color: ink, maxTicksLimit: 6, callback: (value) => `${value}%` } },
  }
  return options
})
</script>

<template>
  <div class="h-64 md:h-80">
    <Line :data="chartData" :options="chartOptions" aria-label="Interest rate by month. The same figures are in the table below." />
  </div>
</template>
