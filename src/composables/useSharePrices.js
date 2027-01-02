import { ref } from "vue"

import { db } from "@/db/dexie"

// Fetched prices stay on this device and out of the loan, so a daily update
// never has to sync or conflict.
const STORAGE_KEY = "sharePrices"
const FRESH_MS = 60 * 60 * 1000
const TIMEOUT_MS = 20000

// Shared by the dashboard and every loan page.
const market = ref({ prices: {}, date: "", source: "", fetchedAt: 0 })
const loading = ref(false)
let reading = null
let lastTry = 0

function isPriceList(value) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value?.date) &&
    typeof value.prices === "object" &&
    value.prices !== null &&
    Object.values(value.prices).every((price) => Number.isFinite(price) && price > 0)
  )
}

export function useSharePrices() {
  function load() {
    reading ||= db.settings
      .get(STORAGE_KEY)
      .then((saved) => {
        if (saved?.value && saved.value.fetchedAt > market.value.fetchedAt) market.value = saved.value
      })
      .catch((error) => console.error("Could not read saved share prices", error))
      .finally(() => {
        reading = null
      })
    return reading
  }

  // Returns "" when prices were updated, or a message for the user.
  async function update() {
    if (loading.value) return ""
    if (!navigator.onLine) return "You are offline. The last saved prices are still shown."
    loading.value = true
    lastTry = Date.now()
    try {
      await load()
      const response = await fetch("/api/prices", { signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (!response.ok) throw new Error(`Status ${response.status}`)
      const latest = await response.json()
      if (!isPriceList(latest)) throw new Error("Unexpected price list")

      // A company that did not trade is missing from the list and keeps its last
      // price and date.
      const prices = { ...market.value.prices }
      for (const [symbol, price] of Object.entries(latest.prices)) {
        if (!(prices[symbol]?.date > latest.date)) prices[symbol] = { price, date: latest.date }
      }
      market.value = { prices, date: latest.date, source: String(latest.source || ""), fetchedAt: Date.now() }
      await db.settings.put({ key: STORAGE_KEY, value: JSON.parse(JSON.stringify(market.value)) })
      return ""
    } catch (error) {
      console.error("Could not update share prices", error)
      return "Could not get today's prices. Try again later, or tap a company to type its price."
    } finally {
      loading.value = false
    }
  }

  // For opening a screen: quiet, and at most once an hour even when it fails.
  async function updateIfOld() {
    await load()
    if (Date.now() - Math.max(market.value.fetchedAt, lastTry) > FRESH_MS) await update()
  }

  return { market, loading, load, update, updateIfOld }
}
