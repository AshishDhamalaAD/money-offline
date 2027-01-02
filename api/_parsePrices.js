// Reads the public daily price tables. Kept apart from the request handler so it
// can be tested with saved pages.

const MINIMUM_ROWS = 50

export const SOURCES = [
  {
    name: "ShareSansar",
    url: "https://www.sharesansar.com/today-share-price",
    priceColumn: "Close",
    date: /As of\s*:?\s*(?:<[^>]*>\s*)*(\d{4})[-/](\d{2})[-/](\d{2})/,
  },
  {
    name: "MeroLagani",
    url: "https://merolagani.com/LatestMarket.aspx",
    priceColumn: "LTP",
    date: /As of\s*:?\s*(?:<[^>]*>\s*)*(\d{4})[-/](\d{2})[-/](\d{2})/,
  },
]

const text = (html) => html.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim()
const cells = (row) => [...row.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((match) => text(match[1]))

// Columns are found by name, so a site adding one does not shift the prices.
export function parsePrices(html, { priceColumn, date }) {
  const day = html.match(date)
  if (!day) throw new Error("The price table has no date")

  for (const [table] of html.matchAll(/<table\b[\s\S]*?<\/table>/gi)) {
    const rows = [...table.matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map((match) => cells(match[0]))
    const header = rows.find((row) => row.includes("Symbol") && row.includes(priceColumn))
    if (!header) continue

    const symbolIndex = header.indexOf("Symbol")
    const priceIndex = header.indexOf(priceColumn)
    const prices = {}
    for (const row of rows) {
      const symbol = (row[symbolIndex] || "").toUpperCase()
      const price = Number((row[priceIndex] || "").replace(/,/g, ""))
      if (/^[A-Z0-9][A-Z0-9./%-]{0,19}$/.test(symbol) && price > 0 && Number.isFinite(price)) prices[symbol] = price
    }
    if (Object.keys(prices).length >= MINIMUM_ROWS) return { date: day.slice(1, 4).join("-"), prices }
  }
  throw new Error("The price table was not found")
}

// Tries each site in turn and returns the first one that reads correctly.
export async function loadPrices(request = fetch) {
  for (const source of SOURCES) {
    try {
      const response = await request(source.url, {
        headers: { "User-Agent": "Mozilla/5.0", Accept: "text/html" },
        signal: AbortSignal.timeout(7000),
      })
      if (!response.ok) throw new Error(`Status ${response.status}`)
      return { source: source.name, ...parsePrices(await response.text(), source) }
    } catch (error) {
      console.error(`Could not read prices from ${source.name}: ${error.message}`)
    }
  }
  return null
}
