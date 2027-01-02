// Vercel function: the latest public NEPSE prices as JSON. Price sites do not let
// other web apps read them, so the app asks this function instead. It takes no
// input and is never sent anything about the user.

import { loadPrices } from "./_parsePrices.js"

export default async function handler(request, response) {
  response.setHeader("Content-Type", "application/json; charset=utf-8")
  if (request.method !== "GET") {
    response.statusCode = 405
    response.setHeader("Allow", "GET")
    response.end(JSON.stringify({ error: "Only GET is supported" }))
    return
  }

  const result = await loadPrices()
  response.statusCode = result ? 200 : 502
  // Shared by every visit for 15 minutes, so the price sites are rarely asked.
  response.setHeader("Cache-Control", result ? "public, max-age=0, s-maxage=900" : "no-store")
  response.end(JSON.stringify(result || { error: "Prices are not available right now" }))
}
