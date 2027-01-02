<script setup>
import { computed, onMounted, onUnmounted, ref } from "vue"
import { Bar } from "vue-chartjs"
import { BarElement, CategoryScale, Chart as ChartJS, LinearScale, Tooltip } from "chart.js"

import { createChartOptions } from "@/utils/chartOptions"
import { signedMoney } from "@/utils/loanFormat"
import { appLocale } from "@/utils/locale"

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip)

const props = defineProps({ rows: { type: Array, required: true } })

// The same checked colour steps as the rate chart. The side of the zero line
// already tells profit from loss, so colour only supports it.
const THEMES = {
  light: { profit: "#257de0", loss: "#f47230", ink: "#4b5563", grid: "#e5e7eb", zero: "#9ca3af" },
  dark: { profit: "#338ced", loss: "#e76624", ink: "#d1d5db", grid: "#1f2937", zero: "#6b7280" },
}
const isDark = ref(document.documentElement.classList.contains("dark"))
const observer = new MutationObserver(() => {
  isDark.value = document.documentElement.classList.contains("dark")
})
onMounted(() => observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] }))
onUnmounted(() => observer.disconnect())
const colors = computed(() => (isDark.value ? THEMES.dark : THEMES.light))

const chartData = computed(() => ({
  labels: props.rows.map((row) => row.short),
  datasets: [
    {
      label: "Profit or loss",
      data: props.rows.map((row) => row.net),
      backgroundColor: props.rows.map((row) => (row.net >= 0 ? colors.value.profit : colors.value.loss)),
      borderRadius: 4,
      maxBarThickness: 28,
    },
  ],
}))

const chartOptions = computed(() => {
  const options = createChartOptions()
  const { ink, grid, zero } = colors.value
  const compact = new Intl.NumberFormat(appLocale.value, { notation: "compact", maximumFractionDigits: 1 })
  options.plugins.legend.display = false
  options.plugins.tooltip.callbacks = {
    title: ([item]) => props.rows[item.dataIndex].label,
    label: (item) => {
      const row = props.rows[item.dataIndex]
      return [
        `Profit or loss: ${signedMoney(row.net)}`,
        `Sales: ${signedMoney(row.sales)}`,
        `Dividends: ${signedMoney(row.dividends)}`,
        `Interest and fees: ${signedMoney(-row.interest - row.fees)}`,
      ]
    },
  }
  options.scales = {
    x: { grid: { display: false }, ticks: { color: ink, maxRotation: 0, autoSkipPadding: 12 } },
    y: {
      grid: { color: (context) => (context.tick?.value === 0 ? zero : grid) },
      border: { display: false },
      ticks: { color: ink, maxTicksLimit: 6, callback: (value) => compact.format(value) },
    },
  }
  return options
})
</script>

<template>
  <div class="h-64 md:h-80">
    <Bar :data="chartData" :options="chartOptions" aria-label="Profit or loss by month. The same figures are in the table below." />
  </div>
</template>
