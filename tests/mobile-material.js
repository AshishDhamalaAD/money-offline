import { db } from '/src/db/dexie.js'

function check(value, message) {
  if (!value) throw new Error(message)
}

async function waitFor(read, message) {
  for (let attempts = 0; attempts < 150; attempts++) {
    const result = read()
    if (result) return result
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error(message)
}

export async function runMobileMaterialTests() {
  const bookName = 'A deliberately long book name with enough words to wrap on the smallest phone'
  const bookId = await db.books.add({ name: bookName, created_at: '2026-11-20 12:00:00' })
  const category = await db.categories.add({ book_id: bookId, sort: 1, name: 'Groceries and other everyday essentials' })
  const payment = await db.payment_modes.add({ book_id: bookId, name: 'A long payment method name' })
  const transaction = await db.transactions.add({
    book_id: bookId,
    date: '2026-11-20 12:00:00',
    type: 'out',
    amount: 25,
    category_ids: [category],
    payment_mode_id: payment,
    products: [],
    attachments: [],
  })
  const fixtureSettings = [
    { key: 'themePreference', value: 'light' },
    { key: 'pinEnabled', value: false },
    { key: 'biometricEnabled', value: false },
  ]
  const settingKeys = fixtureSettings.map(({ key }) => key)
  const originalSettings = await db.settings.bulkGet(settingKeys)
  const frame = document.createElement('iframe')
  frame.style.cssText = 'width:599px;height:820px;border:0;display:block'

  try {
    await db.settings.bulkPut(fixtureSettings)
    frame.src = '/'
    document.body.appendChild(frame)
    const page = await waitFor(() => frame.contentDocument?.querySelector('.money-app') && frame.contentDocument, 'App did not mount in compact viewport')
    const win = frame.contentWindow
    const find = (selector) => page.querySelector(selector)
    const style = (element) => win.getComputedStyle(element)
    const nav = await waitFor(() => find('nav[aria-label="Primary"]'), 'Primary navigation did not load')
    const active = nav.querySelector('[aria-current="page"]')

    check(win.innerWidth === 599 && style(page.body).backgroundColor === 'rgb(254, 247, 255)', '599px viewport must use the baseline Material surface')
    check(style(page.body).fontFamily.startsWith('Roboto'), 'Compact typography must use local Roboto')
    check(style(active.querySelector('.md-nav-icon')).backgroundColor === 'rgb(232, 222, 248)', 'Current destination must have a Material indicator')
    check(active.getBoundingClientRect().height >= 48, 'Navigation target too small')

    find('[aria-label="Create book"]').click()
    const dialog = await waitFor(() => find('.md-dialog'), 'Create Book dialog did not open')
    check(dialog.closest('[role="dialog"]').parentElement === page.body, 'Test must exercise an overlay teleported to body')
    check(style(dialog).borderRadius === '28px' && style(dialog).backgroundColor === 'rgb(236, 230, 240)', 'Teleported dialog did not inherit Material tokens')
    check(dialog.querySelector('input').getBoundingClientRect().height >= 56, 'Outlined text field too short')

    frame.style.width = '600px'
    await waitFor(() => win.innerWidth === 600 && style(dialog).borderRadius !== '28px', 'Desktop dialog styling did not return at 600px')
    check(!style(page.body).fontFamily.startsWith('Roboto'), 'Mobile font leaked to wider viewport')
    await waitFor(() => find('meta[name="theme-color"]').content === style(page.body).backgroundColor, 'Browser chrome did not follow the breakpoint')
    check(style(active.querySelector('.md-nav-icon')).display === 'contents', 'Desktop navigation gained the mobile indicator')
    dialog.querySelector('[aria-label="Close dialog"]').click()
    await waitFor(() => !find('.md-dialog'), 'Create Book dialog did not dismiss')

    frame.style.width = '320px'
    await waitFor(() => win.innerWidth === 320, 'Viewport did not resize to 320px')
    const book = await waitFor(() => [...page.querySelectorAll('.md-book-card h3 button')].find((button) => button.textContent.includes(bookName)), 'Fixture book was missing')
    book.click()
    const overflow = await waitFor(() => find('summary[aria-label="More book actions"]'), 'Mobile book actions were missing')
    check(overflow.getBoundingClientRect().width >= 48 && !find('.md-desktop-only[aria-label="Rename book"]').getClientRects().length, 'Book actions did not move into mobile overflow')
    overflow.click()
    const rename = [...overflow.parentElement.querySelectorAll('button')].find((button) => button.textContent.includes('Rename book'))
    rename.click()
    await waitFor(() => find('.md-dialog input')?.value === bookName, 'Rename from overflow did not retain the book name')
    find('.md-dialog [aria-label="Close dialog"]').click()
    await waitFor(() => page.activeElement === overflow, 'Closing Rename did not restore focus to the overflow trigger')
    check(page.documentElement.scrollWidth === page.documentElement.clientWidth, 'Book screen has page-level horizontal overflow at 320px')

    find('.md-fab').click()
    await waitFor(() => find('.md-save-bar') && find('.md-product-values'), 'Transaction form did not load')
    await waitFor(() => find('.md-input-chip')?.textContent.includes('Groceries'), 'Transaction form did not load its default category')
    check(page.documentElement.scrollWidth === page.documentElement.clientWidth, 'Transaction form has page-level horizontal overflow at 320px')
    const save = find('.md-save-bar').getBoundingClientRect()
    check(save.bottom <= win.innerHeight && save.height >= 48, 'Save bar is outside the visible viewport')

    frame.style.width = '390px'
    frame.src = '/settings?tab=appearance'
    const settings = await waitFor(() => frame.contentDocument?.querySelector('[role="tab"][aria-selected="true"]')?.textContent.includes('Appearance') && frame.contentDocument, 'Appearance did not load')
    const dark = [...settings.querySelectorAll('[role="tabpanel"] button')].find((button) => button.textContent.trim().startsWith('Dark'))
    check(dark, 'Dark theme action is missing')
    dark.click()
    await waitFor(() => win.getComputedStyle(settings.body).backgroundColor === 'rgb(20, 18, 24)', 'Dark theme did not pick up the baseline Material dark surface')
    check(win.getComputedStyle(settings.body).getPropertyValue('--md-sys-color-primary').trim() === '#d0bcff', 'Dark Material primary is incorrect')
    return ['Material 3 compact theme, teleported overlays, mobile navigation, dark mode and 600px desktop boundary']
  } finally {
    frame.remove()
    await db.transactions.delete(transaction)
    await db.categories.delete(category)
    await db.payment_modes.delete(payment)
    await db.books.delete(bookId)
    await db.settings.bulkDelete(settingKeys)
    await db.settings.bulkPut(originalSettings.filter(Boolean))
  }
}
