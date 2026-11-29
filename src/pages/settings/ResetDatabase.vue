<script setup>
import { ref } from "vue"

import { db } from "@/db/dexie"
import { runLocalRecovery } from '@/db/firebase/local'
import { useFirebaseStore } from '@/store/firebaseStore'
import BaseError from "@/components/common/BaseError.vue"
import BaseButton from "@/components/common/BaseButton.vue"
import Modal from "@/components/common/BaseModal.vue"

const showResetModal = ref(false)
const resetting = ref(false)
const resetError = ref('')
const firebase = useFirebaseStore()

async function resetDatabase() {
  if (resetting.value) return
  resetting.value = true
  resetError.value = ''
  try {
    let resettingLocalData = false
    try {
      await runLocalRecovery('reset', async () => {
        resettingLocalData = true
        await db.delete()
      })
    } catch (error) {
      if (!resettingLocalData) {
        resetError.value = error.message
        resetting.value = false
        return
      }
      throw error
    }
    window.location.reload()
  } catch (e) {
    console.error("Failed to reset database:", e)
    resetError.value = 'Could not reset the database. Close other Money tabs, then retry, or cancel to review your records.'
    resetting.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <h2 class="text-lg font-semibold text-red-600">Danger Zone</h2>
    <div class="bg-red-50 border border-red-100 rounded-sm p-4 dark:bg-red-900/30 dark:border-red-800">
      <div class="">
        <div>
          <h3 class="font-medium text-red-800 dark:text-red-100">Reset Database</h3>
          <p class="text-sm text-red-600 mt-1 dark:text-red-200">
            {{ firebase.binding ? 'Clear local records and settings on this device. Reconnect to download your Firebase ledger again.' : 'This will permanently delete all your data. This action cannot be undone.' }}
          </p>
        </div>
        <BaseButton variant="danger" class="mt-4" @click="showResetModal = true"> Reset Database </BaseButton>
      </div>
    </div>

    <!-- Reset Confirmation Modal -->
    <Modal :show="showResetModal" title="Reset Database" :dismissible="!resetting" initial-focus="[data-dialog-cancel]" @close="showResetModal = false">
      <div class="space-y-4">
        <BaseError :message="resetError" :busy="resetting" @retry="resetDatabase" />
        <p class="text-gray-600 dark:text-gray-300">
          {{ firebase.binding ? "Clear this device's local ledger, settings, and Trash?" : 'Are you sure you want to reset the database? This will wipe all your data including books, transactions, contacts, and settings.' }}
        </p>

        <div class="bg-red-50 border border-red-200 rounded-lg p-3 dark:bg-red-900/30 dark:border-red-800">
          <p class="text-sm text-red-800 dark:text-red-200"><strong>Warning:</strong> This action is irreversible!</p>
        </div>

        <div class="flex justify-end gap-3 mt-6">
          <BaseButton data-dialog-cancel :disabled="resetting" variant="ghost" @click="showResetModal = false">Cancel</BaseButton>
          <BaseButton variant="danger" :loading="resetting" @click="resetDatabase">Yes, Reset Everything</BaseButton>
        </div>
      </div>
    </Modal>
  </div>
</template>
