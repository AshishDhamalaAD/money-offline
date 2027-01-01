import { createRouter, createWebHistory } from 'vue-router'
import { db } from '@/db/dexie'
import { isLoanBook } from '@/utils/shareLoan'
import Dashboard from '@/pages/dashboard/index.vue'

// A share loan has its own page. Old links and shortcuts to its book land there.
async function openLoanPage(to) {
    const id = Number(to.params.id ?? to.params.bookId)
    const book = id ? await db.books.get(id).catch(() => null) : null
    return isLoanBook(book) ? { name: 'loan-details', params: { id } } : true
}

const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes: [
        {
            path: '/',
            name: 'dashboard',
            component: Dashboard,
            meta: { tab: true }
        },
        {
            path: '/book/:id',
            name: 'book-details',
            component: () => import('@/pages/book-details/index.vue'),
            beforeEnter: openLoanPage,
            meta: { tab: true }
        },
        // Share loans
        {
            path: '/loan/new',
            name: 'loan-new',
            component: () => import('@/pages/loan-form/index.vue')
        },
        {
            path: '/loan/:id',
            name: 'loan-details',
            component: () => import('@/pages/loan-details/index.vue'),
            meta: { tab: true }
        },
        {
            path: '/loan/:id/renew',
            name: 'loan-renew',
            component: () => import('@/pages/loan-form/index.vue')
        },
        {
            path: '/loan/:id/term/:termId/edit',
            name: 'loan-edit',
            component: () => import('@/pages/loan-form/index.vue')
        },
        {
            path: '/book/:bookId/settings',
            redirect: to => {
                return { name: 'book-settings-products', params: { bookId: to.params.bookId } }
            }
        },
        {
            path: "/book/:bookId/settings/trash",
            name: "book-settings-trash",
            component: () => import("@/pages/book-settings/TrashList.vue")
        },
        // Products
        {
            path: '/book/:bookId/settings/products',
            name: 'book-settings-products',
            component: () => import('@/pages/book-settings/products/ProductList.vue')
        },
        {
            path: '/book/:bookId/settings/products/new',
            name: 'book-settings-products-new',
            component: () => import('@/pages/book-settings/products/ProductForm.vue')
        },
        {
            path: '/book/:bookId/settings/products/:id/edit',
            name: 'book-settings-products-edit',
            component: () => import('@/pages/book-settings/products/ProductForm.vue')
        },
        // Categories
        {
            path: '/book/:bookId/settings/categories',
            name: 'book-settings-categories',
            component: () => import('@/pages/book-settings/categories/CategoryList.vue')
        },
        {
            path: '/book/:bookId/settings/categories/new',
            name: 'book-settings-categories-new',
            component: () => import('@/pages/book-settings/categories/CategoryForm.vue')
        },
        {
            path: '/book/:bookId/settings/categories/:id/edit',
            name: 'book-settings-categories-edit',
            component: () => import('@/pages/book-settings/categories/CategoryForm.vue')
        },
        // Payment Modes
        {
            path: '/book/:bookId/settings/payment-modes',
            name: 'book-settings-payment-modes',
            component: () => import('@/pages/book-settings/payment-modes/PaymentModeList.vue')
        },
        {
            path: '/book/:bookId/settings/payment-modes/new',
            name: 'book-settings-payment-modes-new',
            component: () => import('@/pages/book-settings/payment-modes/PaymentModeForm.vue')
        },
        {
            path: '/book/:bookId/settings/payment-modes/:id/edit',
            name: 'book-settings-payment-modes-edit',
            component: () => import('@/pages/book-settings/payment-modes/PaymentModeForm.vue')
        },
        // Budgets
        {
            path: '/book/:bookId/settings/budgets',
            name: 'book-settings-budgets',
            component: () => import('@/pages/book-settings/budgets/BudgetList.vue')
        },
        {
            path: '/book/:bookId/settings/budgets/new',
            name: 'book-settings-budgets-new',
            component: () => import('@/pages/book-settings/budgets/BudgetForm.vue')
        },
        {
            path: '/book/:bookId/settings/budgets/:id/edit',
            name: 'book-settings-budgets-edit',
            component: () => import('@/pages/book-settings/budgets/BudgetForm.vue')
        },
        // Recurring transactions
        {
            path: '/book/:bookId/settings/recurring',
            name: 'book-settings-recurring',
            component: () => import('@/pages/book-settings/recurring/RecurringList.vue')
        },
        {
            path: '/book/:bookId/settings/recurring/new',
            name: 'book-settings-recurring-new',
            component: () => import('@/pages/book-settings/recurring/RecurringForm.vue')
        },
        {
            path: '/book/:bookId/settings/recurring/:id/edit',
            name: 'book-settings-recurring-edit',
            component: () => import('@/pages/book-settings/recurring/RecurringForm.vue')
        },
        {
            path: '/book/:bookId/products/:productId/history',
            name: 'product-rates-history',
            component: () => import('@/pages/product-rates-history/index.vue')
        },
        {
            path: '/book/:bookId/transaction/create',
            name: 'create-transaction',
            component: () => import('@/pages/transaction-form/index.vue')
        },
        {
            path: '/book/:bookId/transaction/:id/edit',
            name: 'edit-transaction',
            component: () => import('@/pages/transaction-form/index.vue')
        },
        {
            path: '/settings',
            name: 'settings',
            component: () => import('@/pages/settings/index.vue'),
            meta: { tab: true }
        },
        {
            path: '/settings/contacts/new',
            name: 'new-contact',
            component: () => import('@/pages/contact-edit/index.vue')
        },
        {
            path: '/settings/contacts/:id/edit',
            name: 'edit-contact',
            component: () => import('@/pages/contact-edit/index.vue')
        },
        {
            path: '/book/:bookId/charts',
            name: 'book-charts',
            component: () => import('@/pages/book-charts/index.vue'),
            beforeEnter: openLoanPage,
            meta: { tab: true }
        }
    ]
})

export default router
