import { computed, ref, watch } from 'vue'
import { useMediaQuery, useMutationObserver } from '@vueuse/core'
import { formatCurrency } from '@/utils/moneyUtils'

function createChartOptions(theme, reduceMotion) {
  const tooltip = theme && {
    backgroundColor: theme.inverseSurface,
    titleColor: theme.inverseInk,
    bodyColor: theme.inverseInk,
  }
  const scale = theme && {
    ticks: { color: theme.ink, font: { family: 'Roboto' } },
    grid: { color: theme.grid },
  }

  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    elements: { point: { hitRadius: 24 } },
    ...(theme && { scales: { x: scale, y: scale } }),
    ...(theme && reduceMotion && { animation: false }),
    plugins: {
      tooltip: {
        padding: 12,
        titleFont: { size: 13 },
        bodyFont: { size: 14 },
        cornerRadius: 8,
        ...tooltip,
        callbacks: {
          label: context => `${context.dataset.label || ''}: ${formatCurrency(context.parsed.y)}`,
        },
      },
      legend: {
        labels: {
          usePointStyle: true, padding: 14, boxWidth: 16, boxHeight: 16,
          ...(theme && { color: theme.ink, font: { family: 'Roboto' } }),
        },
      },
    },
  }
}

export function useChartTheme() {
  const compact = useMediaQuery('(width < 600px)')
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const theme = ref(null)
  const root = document.documentElement

  function updateTheme() {
    if (!compact.value) {
      theme.value = null
      return
    }

    const style = getComputedStyle(root)
    const role = (name) => style.getPropertyValue(`--md-sys-color-${name}`).trim()
    theme.value = {
      ink: role('on-surface-variant'),
      grid: role('outline-variant'),
      inverseSurface: role('inverse-surface'),
      inverseInk: role('inverse-on-surface'),
      series: [
        role('primary'), role('tertiary'), style.getPropertyValue('--money-income').trim(),
        role('error'), style.getPropertyValue('--money-warning').trim(), role('secondary'),
      ],
    }
  }

  watch(compact, updateTheme, { immediate: true })
  useMutationObserver(root, updateTheme, { attributes: true, attributeFilter: ['class'] })

  return {
    series: computed(() => theme.value?.series),
    chartOptions: computed(() => createChartOptions(theme.value, reduceMotion.value)),
  }
}
