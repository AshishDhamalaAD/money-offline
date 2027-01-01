import { onMounted, onUnmounted, ref } from "vue"

import { todayDateOnly } from "@/utils/recurrence"

// Today's date in Nepal. It moves on when the app stays open past midnight or
// returns from the background the next day.
export function useToday() {
  const today = ref(todayDateOnly())
  let timer = null

  function refresh() {
    today.value = todayDateOnly()
  }

  onMounted(() => {
    timer = window.setInterval(refresh, 60 * 1000)
    document.addEventListener("visibilitychange", refresh)
  })

  onUnmounted(() => {
    window.clearInterval(timer)
    document.removeEventListener("visibilitychange", refresh)
  })

  return today
}
