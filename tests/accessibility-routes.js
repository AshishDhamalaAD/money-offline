import { createApp, h, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory, RouterView } from 'vue-router'
import applicationRouter from '/src/router/index.js'
import { db } from '/src/db/dexie.js'
import { useSettingsStore } from '/src/store/settingsStore.js'
import { sheetTerm } from './share-loan.js'
import { sheetTrades } from './share-trades.js'
import { useSharePrices } from '/src/composables/useSharePrices.js'

function check(value, message) { if (!value) throw new Error(message) }
async function waitFor(read, message) {
  for (let i = 0; i < 100; i++) {
    await nextTick()
    if (read()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw new Error(message)
}

// Render the affected routes with real stores. Vite's build alone does not
// detect missing template bindings or runtime subscription errors.
export async function runAccessibilityRouteTests() {
  const stamp = '2026-11-20 12:00:00'
  const bookId = await db.books.add({ name: 'Route fixture', created_at: stamp })
  const categoryId = await db.categories.add({ book_id: bookId, name: 'Route category', sort: 1 })
  const paymentId = await db.payment_modes.add({ book_id: bookId, name: 'Cash' })
  const contactId = await db.contacts.add({ name: 'Route contact' })
  const productId = await db.products.add({ book_id: bookId, name: 'Route product', rate: 10, quantity_type: 'unit', created_at: stamp, category_id: categoryId, attachments: [] })
  const budgetId = await db.budgets.add({ book_id: bookId, category_id: categoryId, amount: 100 })
  const recurringId = await db.recurring_transactions.add({ book_id: bookId, active: 1, type: 'out', amount: 10, description: 'Route schedule', category_ids: [categoryId], products: [], frequency: 'monthly', start_date: '2099-01-01', next_due_date: '2099-01-01' })
  const transactionId = await db.transactions.add({ book_id: bookId, type: 'out', amount: 10, date: stamp, category_ids: [categoryId], products: [], description: 'Route transaction', payment_mode_id: paymentId, attachments: [] })
  const loanTerms = [
    sheetTerm(),
    { ...sheetTerm(), id: 'renewal', kind: 'renewal', start_date: '2027-01-14', end_date: '2028-01-13', payments: {}, rates: { '2083-09': { value: 5, typed: 'base' }, '2083-10': { value: 7.1, typed: 'final' } } },
  ]
  const loanId = await db.books.add({ name: 'Loan fixture', type: 'share_loan', loan: { bank: 'Test bank', terms: loanTerms, trades: sheetTrades() }, created_at: stamp, updated_at: stamp })
  const routes = [
    ['loan-details', { id: loanId }, 'Loan fixture'],
    ['loan-details', { id: loanId }, 'Mark as paid'],
    ['dashboard', {}, 'if closed today'],
    ['book-details', { id: loanId }, 'Unpaid interest so far'],
    ['loan-new', {}, 'Agreed extra rate'],
    ['loan-renew', { id: loanId }, 'Agreed extra rate'],
    ['loan-edit', { id: loanId, termId: 'sheet' }, 'Interest already paid'],
    ['dashboard', {}, 'Loan fixture'],
    ['dashboard', {}, 'My Books'],
    ['book-details', { id: bookId }, 'Route fixture'],
    ['book-charts', { bookId }, 'Route fixture'],
    ['book-settings-products', { bookId }, 'Manage Products'],
    ['book-settings-categories', { bookId }, 'Manage Categories'],
    ['book-settings-payment-modes', { bookId }, 'Manage Payment'],
    ['book-settings-budgets', { bookId }, 'Monthly budgets'],
    ['book-settings-recurring', { bookId }, 'Recurring transactions'],
    ['book-settings-trash', { bookId }, 'Trash'],
    ['product-rates-history', { bookId, productId }, 'No history found.'],
    ['book-settings-products-edit', { bookId, id: productId }, 'Edit Product'],
    ['book-settings-categories-edit', { bookId, id: categoryId }, 'Edit Category'],
    ['book-settings-payment-modes-edit', { bookId, id: paymentId }, 'Edit Payment'],
    ['book-settings-budgets-edit', { bookId, id: budgetId }, 'Edit Budget'],
    ['book-settings-recurring-edit', { bookId, id: recurringId }, 'Edit Recurring'],
    ['book-settings-recurring-new', { bookId }, 'New Recurring Transaction'],
    ['edit-contact', { id: contactId }, 'Edit Contact'],
    ['edit-transaction', { bookId, id: transactionId }, 'Edit Transaction'],
    ['create-transaction', { bookId }, 'New Transaction'],
    ['settings', {}, 'Settings'],
  ]
  // Fresh prices, so opening the loan does not ask a real website for them.
  const { market } = useSharePrices()
  const originalMarket = market.value
  market.value = { prices: { NABIL: { price: 530, date: '2026-12-30' } }, date: '2026-12-30', source: 'Test prices', fetchedAt: Date.now() }
  let app, host, pinia
  const originalDark = document.documentElement.classList.contains('dark')
  try {
    for (let index = 0; index < routes.length; index++) {
      const [name, params, expected] = routes[index]
      pinia = createPinia(); setActivePinia(pinia)
      await useSettingsStore().init()
      document.documentElement.classList.toggle('dark', index % 2 === 1)
      const router = createRouter({ history: createMemoryHistory(), routes: applicationRouter.options.routes })
      await router.push({ name, params }); await router.isReady()
      const warnings = [], errors = []
      host = document.createElement('div'); document.body.appendChild(host)
      app = createApp({ render: () => h(RouterView) })
      app.config.warnHandler = message => { if (/not defined|Invalid prop|injection .*not found/.test(message)) warnings.push(message) }
      app.config.errorHandler = error => errors.push(error)
      app.use(pinia); app.use(router); app.mount(host)
      await waitFor(() => host.textContent.includes(expected), `${name} did not render expected content (${host.textContent.slice(0, 100)})`)
      await waitFor(() => !host.textContent.includes('Loading data...'), `${name} did not finish loading`)
      if (name === 'create-transaction' || name === 'book-settings-recurring-new') {
        await waitFor(() => host.querySelectorAll('[aria-label="Remove product line item"]').length === 1, 'New transaction must start with exactly one product item')
        const item = host.querySelector('[aria-label="Remove product line item"]')
        check(item.getClientRects().length > 0, 'Initial product item must be visible without expanding Products')
        const quantity = [...host.querySelectorAll('label')].find(label => label.textContent.includes('Qty'))
        check(host.querySelector(`#${quantity.htmlFor}`).value === '1', 'Initial product quantity must be one')
      }
      if (name === 'loan-details') {
        await waitFor(() => host.querySelector('[aria-label="Loan terms"]'), 'Loan term tabs are missing')
        host.querySelector('[aria-label="Loan terms"] button').click()
        await waitFor(() => host.querySelectorAll('section h3').length === 5, 'Loan quarters did not render')
        const due = [...host.querySelectorAll('section h3')].map(heading => heading.nextElementSibling.textContent.trim().split(' · ')[0].slice(-8))
        check(due.join() === 'Jan 2027,Oct 2026,Jul 2026,Apr 2026,Jan 2026', `Unpaid quarters must come first, then the latest paid: ${due.join()}`)
        const months = [...host.querySelectorAll('section h3')].map(heading => [...heading.closest('section').querySelectorAll('li')].map(row => row.textContent.trim().split(' ')[0]).join())
        check(months[0] === 'Poush,Mangsir,Kartik', `Months in a quarter must list the latest first: ${months[0]}`)
        ;[...host.querySelectorAll('[aria-label="Loan views"] button')].find(button => button.textContent.trim() === 'Rates').click()
        await waitFor(() => host.querySelector('canvas'), 'Rate chart did not render')
        const rates = [...host.querySelectorAll('tbody tr')].map(line => [...line.children].map(cell => cell.textContent.trim()).join(' ').trim())
        check(rates.length === 13 && rates[0] === 'Poush 2083 5.03% 7.03% -0.06%' && rates[12] === 'Poush 2082 5.74% 7.74%', `Rates must list the latest month first: ${rates[0]} ... ${rates.at(-1)}`)
        ;[...host.querySelectorAll('[aria-label="Loan views"] button')].find(button => button.textContent.trim() === 'Shares').click()
        await waitFor(() => host.textContent.includes('If you closed everything today') && host.querySelector('canvas'), 'Shares tab did not render')
        check(host.textContent.includes('100 shares') && host.textContent.includes('52,652.54') && host.textContent.includes('+4,000.00'), 'Holding, its value or the sale profit is missing')
        const press = async (label, expected) => {
          host.querySelector(`[aria-label="${label}"]`).click()
          await waitFor(() => document.querySelector('[role="dialog"]')?.textContent.includes(expected), `${label} did not open`)
          const inputs = [...document.querySelectorAll('[role="dialog"] input')]
          check(inputs.length && inputs.every(input => document.querySelector(`label[for="${input.id}"]`)), `${label} has a field without a label`)
          document.querySelector('[role="dialog"] [aria-label="Close dialog"]').click()
          await waitFor(() => !document.querySelector('[role="dialog"]'), `${label} did not close`)
        }
        await press('NABIL details', 'Break-even price')
        await press('Sell NABIL', 'you held 100 shares')
      }
      check(!warnings.length, `${name}: ${warnings.join('; ')}`)
      check(!errors.length, `${name}: ${errors.map(error => error.message).join('; ')}`)
      check(!host.querySelector('[role="alert"]'), `${name} rendered a failure on valid fixture data`)
      const unnamed = [...host.querySelectorAll('button')].filter(element => !element.textContent.trim() && !element.getAttribute('aria-label') && !element.getAttribute('title') && !element.getAttribute('aria-labelledby'))
      check(!unnamed.length, `${name} has unnamed buttons: ${unnamed.map(element => element.outerHTML.slice(0, 140)).join('; ')}`)
      app.unmount(); app = null; host.remove(); host = null
      pinia._s.forEach(store => store.$dispose()); pinia = null
    }
    return ['affected routes render real data without missing bindings, runtime errors, false empty states or unnamed buttons in light/dark themes']
  } finally {
    market.value = originalMarket
    app?.unmount(); host?.remove(); pinia?._s.forEach(store => store.$dispose())
    document.documentElement.classList.toggle('dark', originalDark)
    for (const table of ['transactions', 'categories', 'products', 'payment_modes', 'budgets', 'recurring_transactions']) await db[table].where('book_id').equals(bookId).delete()
    await db.books.bulkDelete([bookId, loanId]); await db.contacts.delete(contactId)
  }
}
