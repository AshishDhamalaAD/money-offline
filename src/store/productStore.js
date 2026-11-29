import { defineStore } from 'pinia'
import { useLiveResource } from '@/composables/useLiveResource'

import { formatDateTimeForDB, roundAmount } from '@/utils/dateUtils'
import { db } from '@/db/dexie'
import { addRow, updateRow, deleteRows, ledgerWrite } from '@/db/firebase/local'
import { resolveAttachmentRefs, discardUnusedUploads } from '@/services/uploadQueue'

export const useProductStore = defineStore('product', () => {
    const resource = useLiveResource([], 'Could not load products.')
    const products = resource.data
    const { loading, error, ready, retry } = resource

    function watchProducts(bookId) {
        resource.start(bookId ? async () => {
            const data = await db.products.where('book_id').equals(bookId).toArray()
            return data
        } : null, bookId)
    }

    async function addProduct(name, rate, description, quantityType, bookId, categoryId, attachments = []) {
        const resolvedAttachments = await resolveAttachmentRefs(attachments)

        return ledgerWrite(async () => {
            const productId = await addRow('products', {
                name,
                rate: roundAmount(rate),
                description,
                quantity_type: quantityType,
                book_id: bookId,
                category_id: categoryId,
                attachments: resolvedAttachments,
                created_at: formatDateTimeForDB(),
                updated_at: formatDateTimeForDB(),
                sync_status: 'pending'
            })
            await addProductRate({ product_id: productId, rate: roundAmount(rate) })
            return productId
        }, { atomic: true })
    }

    async function updateProduct(id, updates) {
        const updatedData = { ...updates }

        if (Array.isArray(updatedData.attachments)) {
            updatedData.attachments = await resolveAttachmentRefs(updatedData.attachments)
        }

        if (updatedData.rate !== undefined) {
            updatedData.rate = roundAmount(updatedData.rate)
        }

        let currentProduct
        const result = await ledgerWrite(async () => {
            currentProduct = await db.products.get(id)
            const changed = await updateRow('products', id, {
                ...updatedData,
                updated_at: formatDateTimeForDB(),
                sync_status: 'pending'
            })
            if (changed && updatedData.rate !== undefined && String(currentProduct.rate) !== String(updatedData.rate)) {
                await addProductRate({ product_id: id, rate: updatedData.rate })
            }
            return changed
        }, { atomic: true })

        if (Array.isArray(updatedData.attachments)) {
            await discardUnusedUploads((currentProduct?.attachments || []).filter(ref => !updatedData.attachments.includes(ref)))
        }

        return result
    }

    async function deleteProduct(id) {
        // Check if product is used in any transaction line items
        const transactions = await db.transactions.toArray()
        let usageCount = 0

        for (const transaction of transactions) {
            if (transaction.products && Array.isArray(transaction.products)) {
                const hasProduct = transaction.products.some(item => item.product_id === id)
                if (hasProduct) usageCount++
            }
        }

        if (usageCount > 0) {
            throw new Error(`Cannot delete product. It is being used in ${usageCount} transaction(s).`)
        }

        const product = await ledgerWrite(async () => {
            const row = await db.products.get(id)
            const rates = await db.product_rates.where('product_id').equals(id).primaryKeys()
            await deleteRows('product_rates', rates)
            await deleteRows('products', [id])
            return row
        })
        await discardUnusedUploads(product?.attachments || [])
    }

    // Product Rates
    async function getProductRates(productId) {
        return await db.product_rates
            .where('product_id')
            .equals(productId)
            .reverse()
            .sortBy('created_at')
    }

    async function addProductRate(rateData) {
        return await addRow('product_rates', {
            ...rateData,
            rate: roundAmount(rateData.rate),
            created_at: formatDateTimeForDB(),
            updated_at: formatDateTimeForDB(),
            sync_status: 'pending'
        })
    }

    async function updateProductRate(id, updates) {
        const updatedData = { ...updates }
        if (updatedData.rate !== undefined) {
            updatedData.rate = roundAmount(updatedData.rate)
        }
        return await updateRow('product_rates', id, {
            ...updatedData,
            updated_at: formatDateTimeForDB(),
            sync_status: 'pending'
        })
    }

    async function deleteProductRate(id) {
        return deleteRows('product_rates', [id])
    }

    return {
        products,
        loading, error, ready, retry,
        watchProducts,
        addProduct,
        updateProduct,
        deleteProduct,
        getProductRates,
        addProductRate,
        updateProductRate,
        deleteProductRate
    }
})
