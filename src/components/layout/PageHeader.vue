<script setup>
import { onMounted, onUnmounted, ref } from "vue"
import { useRouter } from "vue-router"

const props = defineProps({
  title: {
    type: String,
    required: true,
  },
  showBack: {
    type: Boolean,
    default: true,
  },
  backRoute: {
    type: [String, Object],
    default: null,
  },
})

const router = useRouter()
const scrolled = ref(false)
const updateScrolled = () => { scrolled.value = window.scrollY > 0 }

onMounted(() => {
  updateScrolled()
  window.addEventListener("scroll", updateScrolled, { passive: true })
})
onUnmounted(() => window.removeEventListener("scroll", updateScrolled))

function handleBack() {
  if (props.backRoute) {
    router.push(props.backRoute)
  } else {
    router.back()
  }
}
</script>

<template>
  <header
    class="md-app-bar bg-white px-4 pb-4 shadow-sm sticky z-20 flex items-center justify-between dark:bg-gray-900 dark:shadow-gray-900/20 transition-colors"
    :class="{ 'md-app-bar-scrolled': scrolled }"
    data-page-header
    :style="{
      top: 'var(--status-banner-height, 0px)',
      paddingTop: 'calc(var(--md-app-bar-top-padding, 1rem) + var(--status-banner-inset, env(safe-area-inset-top, 0px)))',
    }"
  >
    <div class="md-app-bar-title flex items-center gap-3">
      <button
        v-if="showBack"
        type="button"
        @click="handleBack"
        aria-label="Go back"
        class="flex min-h-11 min-w-11 items-center justify-center rounded-full p-2 text-gray-600 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800"
      >
        <svg class="md-app-bar-chevron h-6 w-6" aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
        </svg>
        <svg class="md-mobile-only" width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.42-1.41L7.83 13H20z" />
        </svg>
      </button>
      <h1 class="text-xl font-bold text-gray-900 dark:text-gray-50">{{ title }}</h1>
    </div>

    <div class="md-app-bar-actions flex items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>
