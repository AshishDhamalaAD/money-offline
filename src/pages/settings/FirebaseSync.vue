<script setup>
import { computed, reactive, ref, watch } from 'vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import { firebaseMessage } from '@/db/firebase/sync'
import { useFirebaseStore } from '@/store/firebaseStore'
import { useSyncStore } from '@/store/syncStore'

defineProps({ loginOnly: Boolean })

const firebase = useFirebaseStore()
const syncStore = useSyncStore()
const config = reactive({ apiKey: '', authDomain: '', projectId: '', appId: '' })
const busy = ref(false)
const error = ref('')
const feedback = ref('')
const preview = ref(null)
const migrationPhotoWarnings = ref([])
const backedUp = ref(false)
const editingConfig = ref(false)
const signedIn = computed(() => firebase.identity && firebase.canOpenLedger)
const lastSync = computed(() => firebase.lastConfirmed ? new Date(firebase.lastConfirmed).toLocaleString() : 'Waiting for confirmation')

const tableLabels = {
  books: 'Books', transactions: 'Transactions', categories: 'Categories', contacts: 'Contacts',
  payment_modes: 'Payment methods', products: 'Products', product_rates: 'Product rate history',
  recurring_transactions: 'Recurring transactions', budgets: 'Budgets',
}

watch(() => firebase.config, next => { if (next) Object.assign(config, next) }, { immediate: true })
watch(() => firebase.identity?.googleLinked, linked => { if (linked) error.value = '' })

async function run(action) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  feedback.value = ''
  try { await action() } catch (failure) { error.value = firebaseMessage(failure) }
  finally { busy.value = false }
}

function saveConfig() {
  return run(async () => {
    await firebase.saveConfig(config)
    editingConfig.value = false
    preview.value = null
    backedUp.value = false
    feedback.value = 'Configuration saved.'
  })
}

function signIn() {
  return run(() => firebase.signIn())
}

function linkGoogle() {
  return run(async () => {
    await firebase.linkGoogle()
    feedback.value = 'Google linked to your Firebase account.'
  })
}

function signOut() {
  return run(async () => {
    await firebase.signOut()
    preview.value = null
    backedUp.value = false
  })
}

function reviewMigration(checkPhotos = false) {
  return run(async () => { preview.value = await firebase.preview(checkPhotos) })
}

function connect(action) {
  return run(async () => {
    const result = await firebase.setupLedger(action)
    if (action === 'migrate') {
      migrationPhotoWarnings.value = preview.value?.unavailable || []
      feedback.value = `Migration verified for ${result.total} records. Firebase sync is active.`
    } else feedback.value = 'Ledger downloaded. Firebase sync is active.'
    preview.value = null
  })
}

function pauseMigration() {
  return run(async () => {
    await firebase.pauseMigration()
    feedback.value = 'Migration paused. You can use the local ledger and resume from here.'
  })
}

function syncNow() {
  return run(async () => {
    const result = await syncStore.triggerSync()
    if (!result.success) throw new Error(result.message)
    feedback.value = result.pending ? 'Sync checked. Review any waiting changes below.' : 'Firebase confirmed sync.'
  })
}

function resolve(id, choice) {
  return run(async () => {
    const resolved = await firebase.resolveConflict(id, choice)
    feedback.value = resolved ? 'Conflict resolved.' : 'Review the current versions before choosing again.'
  })
}

function entryRoute(record) {
  const { table, id } = record
  const bookId = record.bookId || record.row?.book_id || record.payload?.book_id
  if (table === 'books') return { name: 'book-details', params: { id } }
  if (table === 'contacts') return { name: 'edit-contact', params: { id } }
  if (!bookId) return null
  if (table === 'product_rates') {
    const productId = (record.row || record.payload)?.product_id
    return productId ? { name: 'product-rates-history', params: { bookId, productId } } : null
  }
  const names = { transactions: 'edit-transaction', products: 'book-settings-products-edit', categories: 'book-settings-categories-edit',
    payment_modes: 'book-settings-payment-modes-edit', recurring_transactions: 'book-settings-recurring-edit', budgets: 'book-settings-budgets-edit' }
  return names[table] ? { name: names[table], params: { bookId, id } } : null
}

function versionText(record) {
  if (!record) return 'No record'
  if (record.deleted) return 'Deleted'
  const { sync_status, ...payload } = record.row || record.payload
  return JSON.stringify(payload, null, 2)
}
</script>

<template>
  <section class="space-y-4 rounded-sm border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
    <h2 v-if="!loginOnly" class="text-lg font-semibold text-gray-900 dark:text-gray-100">Firebase</h2>
    <p v-if="firebase.binding && !signedIn" class="text-sm text-gray-600 dark:text-gray-300">Use the Google account linked to the {{ firebase.binding.projectId }} ledger to open Money.</p>

    <form v-if="!firebase.config || editingConfig" class="space-y-3" @submit.prevent="saveConfig">
      <p class="text-sm text-gray-600 dark:text-gray-300">Enter the Web App configuration from Firebase Project Settings.</p>
      <div class="grid gap-3 sm:grid-cols-2">
        <BaseInput v-for="(_, field) in config" :key="field" v-model="config[field]" :label="field" autocapitalize="off" autocomplete="off" :readonly="field === 'projectId' && Boolean(firebase.binding || firebase.migration)" required />
      </div>
      <div class="flex flex-wrap gap-2">
        <BaseButton type="submit" :loading="busy" size="sm">Save Firebase configuration</BaseButton>
        <BaseButton v-if="editingConfig" size="sm" variant="secondary" @click="editingConfig = false">Cancel</BaseButton>
      </div>
    </form>

    <div v-else class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span><strong>Project</strong> {{ firebase.config.projectId }}</span>
        <button type="button" class="font-medium underline" :disabled="busy" @click="editingConfig = true">Edit configuration</button>
      </div>
      <BaseButton v-if="!signedIn" size="sm" :loading="firebase.signingIn" :disabled="busy" @click="signIn">Sign in with Google</BaseButton>
      <div v-else class="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span class="break-all"><strong>Account</strong> {{ firebase.identity.email }}</span>
        <div class="flex flex-wrap gap-2">
          <BaseButton v-if="!firebase.identity.googleLinked" size="sm" :disabled="busy" :loading="firebase.signingIn" @click="linkGoogle">Link Google account</BaseButton>
          <BaseButton size="sm" variant="secondary" :disabled="busy" @click="signOut">Sign out</BaseButton>
        </div>
        <p v-if="!firebase.identity.googleLinked" class="basis-full text-gray-600 dark:text-gray-300">Link Google before signing out to keep using this ledger with the same Firebase account.</p>
      </div>
      <div v-if="firebase.signingIn" class="flex flex-wrap items-center gap-2 text-sm">
        <p role="status">Waiting for Google. Finish in the Google window, then return to Money.</p>
        <BaseButton variant="secondary" size="sm" @click="firebase.cancelSignIn()">Stop waiting</BaseButton>
      </div>
    </div>

    <div v-if="signedIn && !firebase.binding && !loginOnly" class="space-y-3 border-t border-gray-200 pt-4 dark:border-gray-800">
      <p class="text-sm text-gray-600 dark:text-gray-300">Migrate from the device with the complete ledger. Connect other devices after verification.</p>
      <div class="flex flex-wrap gap-2">
        <BaseButton size="sm" :disabled="busy" @click="reviewMigration()">{{ firebase.migration ? 'Review migration' : 'Migrate this device' }}</BaseButton>
        <BaseButton v-if="!firebase.migration" size="sm" variant="secondary" :disabled="busy" @click="connect('join')">Connect to existing ledger</BaseButton>
        <BaseButton v-else-if="firebase.migration.frozen" size="sm" variant="secondary" :disabled="busy" @click="pauseMigration">Pause migration</BaseButton>
      </div>
      <div v-if="preview" class="space-y-3 rounded-sm bg-gray-50 p-3 text-sm dark:bg-gray-950">
        <h3 class="font-semibold">Migration preview</h3>
        <dl class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <div v-for="(count, table) in preview.counts" :key="table" class="flex justify-between gap-2"><dt>{{ tableLabels[table] }}</dt><dd>{{ count }}</dd></div>
        </dl>
        <p v-if="preview.waiting.length">{{ preview.waiting.length }} records have photos waiting to upload. Money will upload them through the existing photo host.</p>
        <details v-if="preview.waitingEntries.length">
          <summary>Review entries with waiting photos</summary>
          <ul class="list-disc pl-5">
            <li v-for="record in preview.waitingEntries" :key="record.key">
              <RouterLink v-if="entryRoute(record)" :to="entryRoute(record)" class="underline">{{ tableLabels[record.table] }} #{{ record.id }}</RouterLink>
              <span v-else>{{ tableLabels[record.table] }} #{{ record.id }}</span>
            </li>
          </ul>
        </details>
        <details v-if="preview.errors.length" open class="text-red-700 dark:text-red-300">
          <summary>{{ preview.errors.length }} records need attention before migration</summary>
          <ul class="list-disc pl-5"><li v-for="message in preview.errors" :key="message">{{ message }}</li></ul>
        </details>
        <details v-if="preview.warnings.length || preview.unavailable.length">
          <summary>{{ preview.warnings.length + preview.unavailable.length }} existing references to review</summary>
          <ul class="list-disc pl-5">
            <li v-for="(message, index) in preview.warnings" :key="index">{{ message }}</li>
            <li v-for="photo in preview.unavailable" :key="photo.link">Photo did not load for {{ photo.key }}. Its link will be kept.</li>
          </ul>
        </details>
        <button type="button" class="font-medium underline" :disabled="busy" @click="reviewMigration(true)">Check existing photo links</button>
        <label v-if="!firebase.migration" class="flex items-start gap-2">
          <input v-model="backedUp" type="checkbox" class="mt-1" />
          <span>I saved a JSON backup from <RouterLink :to="{ name: 'settings', query: { tab: 'data' } }" class="underline">Import / Export</RouterLink> and paused edits on other devices.</span>
        </label>
        <BaseButton size="sm" :disabled="busy || (!backedUp && !firebase.migration) || preview.errors.length > 0" @click="connect('migrate')">{{ firebase.migration ? 'Resume migration' : 'Start migration' }}</BaseButton>
      </div>
    </div>

    <div v-if="signedIn && firebase.binding && !loginOnly" class="space-y-3 border-t border-gray-200 pt-4 text-sm dark:border-gray-800">
      <dl class="space-y-1">
        <div class="flex justify-between gap-2"><dt>Last confirmed sync</dt><dd>{{ lastSync }}</dd></div>
        <div class="flex justify-between gap-2"><dt>Pending operations</dt><dd>{{ firebase.pending }}</dd></div>
        <div class="flex justify-between gap-2"><dt>Photos</dt><dd>{{ syncStore.uploadQueueState.queued }} waiting, {{ syncStore.uploadQueueState.failed }} failed</dd></div>
        <div class="flex justify-between gap-2"><dt>Unresolved conflicts</dt><dd>{{ firebase.conflicts.length }}</dd></div>
      </dl>
      <p v-if="!syncStore.online">Offline. Money will sync when you reconnect.</p>
      <details v-if="migrationPhotoWarnings.length">
        <summary>{{ migrationPhotoWarnings.length }} existing photo links could not be loaded</summary>
        <ul class="list-disc pl-5"><li v-for="photo in migrationPhotoWarnings" :key="photo.link">{{ photo.key }} kept its existing photo link.</li></ul>
      </details>
      <BaseButton size="sm" :disabled="busy || firebase.isSyncing || !syncStore.online" @click="syncNow">Sync now</BaseButton>
      <BaseButton v-if="syncStore.uploadQueueState.failed" class="ml-2" size="sm" variant="secondary" :disabled="busy || !syncStore.online" @click="run(() => syncStore.retryUploads())">Retry photos</BaseButton>
      <ul v-if="firebase.issues.length" class="space-y-2 text-red-700 dark:text-red-300">
        <li v-for="issue in firebase.issues" :key="issue.key">
          {{ issue.message }} <RouterLink v-if="entryRoute(issue.change)" :to="entryRoute(issue.change)" class="underline">Open record</RouterLink>
        </li>
      </ul>
      <article v-for="conflict in firebase.conflicts" :key="conflict.id" class="space-y-2 rounded-sm border border-amber-300 p-3 dark:border-amber-800">
        <h3 class="font-medium">{{ conflict.message }}</h3>
        <details v-for="record in conflict.records" :key="record.key">
          <summary>{{ tableLabels[record.key.split('~')[0]] }} #{{ record.key.split('~')[1] }}</summary>
          <RouterLink v-if="record.local && !record.local.deleted && entryRoute(record.local)" :to="entryRoute(record.local)" class="underline">Open record</RouterLink>
          <div class="grid gap-2 sm:grid-cols-2">
            <div><h4 class="font-medium">This device</h4><pre class="max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-sm bg-gray-50 p-2 text-xs dark:bg-gray-950">{{ versionText(record.local) }}</pre></div>
            <div><h4 class="font-medium">Firebase</h4><pre class="max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-sm bg-gray-50 p-2 text-xs dark:bg-gray-950">{{ versionText(record.remote) }}</pre></div>
          </div>
        </details>
        <div class="flex flex-wrap gap-2">
          <BaseButton variant="secondary" size="sm" :disabled="busy || !syncStore.online" @click="resolve(conflict.id, 'remote')">Keep Firebase version</BaseButton>
          <BaseButton size="sm" :disabled="busy || !syncStore.online || !conflict.canApply" @click="resolve(conflict.id, 'local')">Apply my changes</BaseButton>
        </div>
      </article>
    </div>

    <p v-if="firebase.progress || feedback" role="status" class="text-sm text-gray-700 dark:text-gray-200">{{ firebase.progress || feedback }}</p>
    <p v-if="error || firebase.connectionError || firebase.listenerError" role="alert" class="text-sm text-red-700 dark:text-red-300">{{ error || firebase.connectionError || firebase.listenerError }}</p>
  </section>
</template>
