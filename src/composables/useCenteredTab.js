import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue"

// Scroll positions survive remounts so a strip that is re-rendered on every
// route change (book settings: one route per tab) reopens where the user left it.
const savedScroll = new Map()

// Keeps the active pill visible in a horizontally scrolling tab strip without
// moving the strip when the pill is already fully on screen. A pill that is
// partially or fully off-screen slides into view; on a first visit it jumps
// there instantly instead of animating.
export function useCenteredTab(activeTab, { key } = {}) {
  const scroller = ref(null)
  const buttons = new Map()

  function registerButton(id) {
    return (el) => {
      if (el) buttons.set(id, el)
      else buttons.delete(id)
    }
  }

  function ensureVisible({ smooth = true } = {}) {
    const container = scroller.value
    const button = buttons.get(activeTab.value)
    if (!container || !button) return

    const containerRect = container.getBoundingClientRect()
    const buttonRect = button.getBoundingClientRect()
    const fullyVisible = buttonRect.left >= containerRect.left && buttonRect.right <= containerRect.right
    if (fullyVisible) return

    const delta = buttonRect.left - containerRect.left - (containerRect.width - buttonRect.width) / 2
    container.scrollTo({
      left: Math.max(0, container.scrollLeft + delta),
      behavior: smooth ? "smooth" : "auto",
    })
  }

  function save() {
    if (key && scroller.value) savedScroll.set(key, scroller.value.scrollLeft)
  }

  onMounted(() => {
    const container = scroller.value
    if (!container) return

    // A saved position means the user just tapped another tab in this same
    // strip (route-per-tab remount), so reveal a partially hidden pill with
    // the same slide an in-page tab switch gets. First visits / reloads /
    // deep links jump straight there so the page doesn't open mid-animation.
    const continuing = Boolean(key && savedScroll.has(key))
    if (continuing) container.scrollLeft = savedScroll.get(key)
    container.addEventListener("scroll", save, { passive: true })
    ensureVisible({ smooth: continuing })
  })

  onBeforeUnmount(() => {
    save()
    scroller.value?.removeEventListener("scroll", save)
  })

  watch(activeTab, () => nextTick(() => ensureVisible({ smooth: true })))

  return { scroller, registerButton, ensureVisible }
}
