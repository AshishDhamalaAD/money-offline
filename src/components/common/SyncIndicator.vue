<script setup>
import { storeToRefs } from "pinia"

import { useSyncStore } from "@/store/syncStore"
import { useFirebaseStore } from "@/store/firebaseStore"
import IconSpinner from "@/assets/icons/IconSpinner.vue"

const syncStore = useSyncStore()
const firebase = useFirebaseStore()
const { isSyncing, pendingChanges, uploadQueueState, online } = storeToRefs(syncStore)
</script>

<template>
  <div v-if="isSyncing || firebase.isSyncing" class="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-300">
    <IconSpinner />
    <span>Syncing...</span>
  </div>
  <RouterLink v-else-if="firebase.conflicts.length || firebase.connectionError && firebase.binding" :to="{ name: 'settings', query: { tab: 'sync' } }" class="text-xs font-medium text-amber-700 underline dark:text-amber-400">
    {{ firebase.conflicts.length ? 'Review sync conflicts' : 'Check Firebase sync' }}
  </RouterLink>
  <RouterLink v-else-if="firebase.migration?.frozen" :to="{ name: 'settings', query: { tab: 'sync' } }" class="text-xs font-medium underline">Firebase migration in progress</RouterLink>
  <div
    v-else-if="uploadQueueState.failed > 0"
    class="flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
  >
    <span class="inline-block h-1.5 w-1.5 rounded-full bg-red-500"></span>
    <button type="button" :disabled="!online" class="min-h-11 text-left disabled:opacity-60" @click="syncStore.retryUploads()">{{ uploadQueueState.failed }} photo{{ uploadQueueState.failed === 1 ? "" : "s" }} failed<span v-if="online"> · Retry now</span></button>
  </div>
  <div
    v-else-if="uploadQueueState.queued > 0"
    class="flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400"
  >
    <span class="inline-block h-1.5 w-1.5 rounded-full bg-indigo-500"></span>
    <span>{{ uploadQueueState.queued }} photo{{ uploadQueueState.queued === 1 ? "" : "s" }} to upload</span>
  </div>
  <div
    v-else-if="(firebase.binding ? firebase.pending : pendingChanges) > 0"
    class="flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400"
  >
    <span class="inline-block h-1.5 w-1.5 rounded-full bg-amber-500"></span>
    <span>{{ firebase.binding ? firebase.pending : pendingChanges }} to sync</span>
  </div>
</template>
