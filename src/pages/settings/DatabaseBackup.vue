<script setup>
import { computed, ref, nextTick } from "vue"

import { db } from "@/db/dexie"
import { runLocalRecovery } from '@/db/firebase/local'
import { SYNC_TABLES } from '@/db/sync/protocol'
import { useFirebaseStore } from '@/store/firebaseStore'
import { useDatabaseExport } from "@/composables/useDatabaseExport"
import { useBackupHealth } from "@/composables/useBackupHealth"
import { useSettingsStore } from "@/store/settingsStore"
import { formatDateTime } from "@/utils/dateUtils"
import BaseError from "@/components/common/BaseError.vue"
import BaseButton from "@/components/common/BaseButton.vue"
import Modal from "@/components/common/BaseModal.vue"

function reloadApp() { window.location.reload() }

const { getDatabaseDump } = useDatabaseExport()
const settings = useSettingsStore()
const health = useBackupHealth()
const exportFeedback = ref('')
const exportFeedbackError = ref(false)
const reminderSaving = ref(false)
const reminderError = ref('')
const lastBackupLabel = computed(() => settings.lastBackupGeneratedAt
  ? `Last backup generated: ${formatDateTime(settings.lastBackupGeneratedAt)}`
  : 'No backup recorded on this device')

async function changeReminder(event) {
  reminderSaving.value = true
  reminderError.value = ''
  const result = await settings.setBackupReminderInterval(event.target.value)
  if (!result.success) reminderError.value = `Could not save backup reminders: ${result.message}`
  event.target.value = String(settings.backupReminderIntervalDays)
  reminderSaving.value = false
}

// Export/Import state
const isExporting = ref(false)
const firebase = useFirebaseStore()
const isImporting = ref(false)
const exportProgress = ref(0)
const importProgress = ref(0)
const importError = ref("")
const importComplete = ref(false)
const showImportModal = ref(false)
const selectedFile = ref(null)
const fileInput = ref(null)

async function exportDatabase() {
  if (isExporting.value || isImporting.value) return
  isExporting.value = true
  exportProgress.value = 0
  exportFeedback.value = ''
  exportFeedbackError.value = false

  try {
    const exportData = await getDatabaseDump((progress) => {
      exportProgress.value = progress
    })

    // Create and download file
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `expense-tracker-backup-${new Date().toISOString().split("T")[0]}.json`
    document.body.appendChild(a)
    try {
      a.click()
    } finally {
      a.remove()
      URL.revokeObjectURL(url)
    }

    exportProgress.value = 100
    const result = await settings.recordBackupGenerated()
    exportFeedbackError.value = !result.success
    exportFeedback.value = result.success
      ? 'Backup download started. Check that the file was saved somewhere safe.'
      : 'Backup download started, but its generation time could not be recorded. Check that the file was saved; reminders may still appear.'
    health.refresh()
  } catch (error) {
    console.error("Export failed:", error)
    exportFeedbackError.value = true
    exportFeedback.value = 'Could not generate a backup. Check available device storage and try Export again.'
  } finally {
    isExporting.value = false
    exportProgress.value = 0
  }
}

function openImportDialog() {
  if (firebase.binding || firebase.migration) return
  importComplete.value = false
  importError.value = ""
  selectedFile.value = null
  showImportModal.value = true
}

function handleFileSelect(event) {
  const file = event.target.files[0]
  if (file) {
    selectedFile.value = file
    importError.value = ""
  }
}

function cancelImport() {
  if (isImporting.value || importComplete.value) return
  showImportModal.value = false
  selectedFile.value = null
  importError.value = ""
  if (fileInput.value) {
    fileInput.value.value = ""
  }
}

async function startImport() {
  if (isImporting.value || importComplete.value) return
  if (!selectedFile.value) {
    importError.value = "Please select a file first"
    return
  }

  isImporting.value = true
  importProgress.value = 0
  importError.value = ""

  let replacementStarted = false
  let recoveryError = ''
  try {
    const text = await selectedFile.value.text()
    const importData = JSON.parse(text)

    // Validate import data
    if (!importData.version || !importData.data) {
      throw new Error("Invalid backup file format")
    }

    const tables = Object.keys(importData.data).filter(table => SYNC_TABLES.includes(table))
    if (!tables.length || tables.some(table => !Array.isArray(importData.data[table]))) throw new Error('Invalid backup tables')

    try {
      await runLocalRecovery('import', async () => {
        for (let i = 0; i < tables.length; i++) {
          const table = tables[i]
          importProgress.value = Math.round(((i + 1) / tables.length) * 100)
          replacementStarted = true
          await db[table].clear()
          const records = importData.data[table]
          if (records.length) await db[table].bulkAdd(records)
        }
      })
    } catch (error) {
      if (!replacementStarted) recoveryError = error.message
      throw error
    }

    importProgress.value = 100

    importComplete.value = true
    isImporting.value = false
    await nextTick()
    document.getElementById('reload-after-import')?.focus()
  } catch (error) {
    console.error('Import failed', error)
    importError.value = recoveryError || (replacementStarted
      ? 'Import stopped while replacing data. Some tables may already have changed. Review your records before choosing a trusted backup and trying again.'
      : 'Could not read this backup file. Choose a readable Money JSON backup and try again. No replacement was started.')
    isImporting.value = false
    importProgress.value = 0
  }
}
</script>

<template>
  <div class="space-y-4">
    <h2 class="text-lg font-semibold text-gray-800 dark:text-gray-100">Database Backup & Restore</h2>

    <div class="bg-white rounded-sm p-4 shadow-sm space-y-4 border border-gray-100 dark:bg-gray-900 dark:border-gray-800">
      <!-- Export Section -->
      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="font-medium text-gray-900 dark:text-gray-100">Export Database</h3>
            <p class="text-sm text-gray-500 dark:text-gray-400">Download your records as a JSON backup file</p>
          </div>
          <BaseButton @click="exportDatabase" :disabled="isExporting || isImporting" size="sm">
            <span v-if="isExporting" class="flex items-center gap-2">
              <svg class="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path
                  class="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                ></path>
              </svg>
              Exporting...
            </span>
            <span v-else>Export</span>
          </BaseButton>
        </div>

        <p class="text-sm font-medium text-gray-900 dark:text-gray-100" data-last-backup>{{ lastBackupLabel }}</p>
        <p class="text-xs text-gray-500 dark:text-gray-400">
          The recorded time means a download was generated on this device. It does not confirm the file was saved.
          Receipt files are not bundled. Uploaded photos rely on the server; photos waiting to upload remain on this device and are not included.
          Trash and device settings are excluded.
        </p>
        <p v-if="exportFeedback" :role="exportFeedbackError ? 'alert' : 'status'" class="text-sm" :class="exportFeedbackError ? 'text-amber-800 dark:text-amber-200' : 'text-gray-600 dark:text-gray-300'">{{ exportFeedback }}</p>

        <div class="space-y-2">
          <label for="backup-reminder-interval" class="block text-sm font-medium text-gray-700 dark:text-gray-200">Backup reminders</label>
          <select
            id="backup-reminder-interval"
            :value="settings.backupReminderIntervalDays"
            :disabled="reminderSaving"
            class="w-full rounded-sm border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            @change="changeReminder"
          >
            <option :value="0">Off</option>
            <option :value="7">Every 7 days</option>
            <option :value="14">Every 14 days</option>
            <option :value="30">Every 30 days</option>
          </select>
          <p class="text-xs text-gray-500 dark:text-gray-400">Reminders appear while the app is open. With no recorded backup, enabling reminders shows one immediately.</p>
          <p v-if="health.backupDue" role="status" class="text-sm text-amber-800 dark:text-amber-200">A backup reminder is due. Generate a backup using Export above.</p>
          <p v-if="reminderError || health.settingsError" role="alert" class="text-sm text-red-600 dark:text-red-300">{{ reminderError || health.settingsError }}</p>
        </div>

        <!-- Export Progress -->
        <div v-if="isExporting" class="space-y-2">
          <div class="flex items-center justify-between text-sm">
            <span class="text-gray-600 dark:text-gray-300">Exporting data...</span>
            <span class="font-medium text-indigo-600 dark:text-indigo-300">{{ exportProgress }}%</span>
          </div>
          <div role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="exportProgress" aria-label="Export progress" class="w-full bg-gray-200 rounded-full h-2 dark:bg-gray-700">
            <div
              class="bg-indigo-600 h-2 rounded-full transition-all duration-300"
              :style="{ width: exportProgress + '%' }"
            ></div>
          </div>
        </div>
      </div>

      <div class="border-t border-gray-200 dark:border-gray-800"></div>

      <!-- Import Section -->
      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="font-medium text-gray-900 dark:text-gray-100">Import Database</h3>
            <p class="text-sm text-gray-500 dark:text-gray-400">Restore data from a backup file</p>
          </div>
          <BaseButton @click="openImportDialog" :disabled="isImporting || isExporting || Boolean(firebase.binding || firebase.migration)" variant="secondary" size="sm">
            <span v-if="isImporting" class="flex items-center gap-2">
              <svg class="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path
                  class="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                ></path>
              </svg>
              Importing...
            </span>
            <span v-else>Import</span>
          </BaseButton>
        </div>
        <p v-if="firebase.binding || firebase.migration" class="text-sm text-gray-600 dark:text-gray-300">Restore JSON backups in a separate, unconnected Money browser profile.</p>
      </div>

      <div class="bg-yellow-50 border border-yellow-200 rounded-sm p-3 dark:bg-yellow-900/30 dark:border-yellow-800">
        <p class="text-xs text-yellow-800 dark:text-yellow-100">
          <strong>Warning:</strong> Importing will replace all existing data. Make sure to export your current data
          first!
        </p>
      </div>
    </div>

    <!-- Import Modal -->
    <Modal :show="showImportModal" title="Import Database" :dismissible="!isImporting && !importComplete" initial-focus="#backup-file" @close="cancelImport">
      <div v-if="importComplete" class="space-y-4">
        <p role="status">Database imported successfully. Reload the app to finish.</p>
        <BaseButton id="reload-after-import" @click="reloadApp">Reload app</BaseButton>
      </div>
      <div v-else class="space-y-4">
        <p class="text-gray-600 dark:text-gray-300">Select a backup file to import. This will replace all existing data.</p>

        <div class="bg-red-50 border border-red-200 rounded-sm p-3 dark:bg-red-900/40 dark:border-red-800">
          <p class="text-sm text-red-800 dark:text-red-100">
            <strong>Warning:</strong> This action cannot be undone. All current data will be permanently replaced.
          </p>
        </div>

        <!-- File Input -->
        <div class="space-y-2">
          <label for="backup-file" class="block text-sm font-medium text-gray-700 dark:text-gray-200">Select Backup File</label>
          <input
            id="backup-file"
            ref="fileInput"
            :disabled="isImporting"
            :aria-invalid="importError ? true : undefined"
            :aria-describedby="importError ? 'backup-import-error' : undefined"
            type="file"
            accept=".json"
            @change="handleFileSelect"
            class="block py-2 px-3 w-full text-sm text-gray-900 border border-gray-300 rounded-sm cursor-pointer bg-gray-50 focus:outline-none dark:text-gray-100 dark:border-gray-700 dark:bg-gray-900"
          />
          <p v-if="selectedFile" class="text-sm text-green-600 dark:text-green-400">✓ Selected: {{ selectedFile.name }}</p>
        </div>

        <!-- Import Progress -->
        <div v-if="isImporting" class="space-y-2">
          <div class="flex items-center justify-between text-sm">
            <span class="text-gray-600 dark:text-gray-300">Importing data...</span>
            <span class="font-medium text-indigo-600 dark:text-indigo-300">{{ importProgress }}%</span>
          </div>
          <div role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="importProgress" aria-label="Import progress" class="w-full bg-gray-200 rounded-full h-2 dark:bg-gray-700">
            <div
              class="bg-indigo-600 h-2 rounded-full transition-all duration-300"
              :style="{ width: importProgress + '%' }"
            ></div>
          </div>
        </div>

        <!-- Import Error -->
        <div id="backup-import-error" role="alert" v-if="importError" class="text-sm text-red-600 bg-red-50 p-3 rounded-sm dark:bg-red-900/40 dark:text-red-200">
          {{ importError }}
          <button type="button" class="mt-2 block rounded-sm px-2 py-1 font-semibold underline" @click="fileInput?.click()">Choose another backup</button>
          <button type="button" class="mt-2 rounded-sm px-2 py-1 font-semibold underline" @click="cancelImport">Review records</button>
        </div>

        <div class="flex justify-end gap-3 mt-6">
          <BaseButton variant="ghost" @click="cancelImport" :disabled="isImporting"> Cancel </BaseButton>
          <BaseButton variant="danger" @click="startImport" :disabled="!selectedFile || isImporting">
            <span v-if="isImporting" class="flex items-center gap-2">
              <svg class="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path
                  class="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                ></path>
              </svg>
              Importing...
            </span>
            <span v-else>Start Import</span>
          </BaseButton>
        </div>
      </div>
    </Modal>
  </div>
</template>
