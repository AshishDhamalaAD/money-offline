<script setup>
import { nextTick, ref, useId, watch } from "vue"
import { useRouter, useRoute } from "vue-router"

import PageLayout from "@/components/layout/PageLayout.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import DatabaseBackup from "@/pages/settings/DatabaseBackup.vue"
import StorageHealth from "@/pages/settings/StorageHealth.vue"
import ExportData from "@/pages/settings/ExportData.vue"
import ServerSync from "@/pages/settings/ServerSync.vue"
import ContactsManager from "@/pages/settings/ContactsManager.vue"
import ResetDatabase from "@/pages/settings/ResetDatabase.vue"
import SecuritySettings from "@/pages/settings/SecuritySettings.vue"
import ThemeSettings from "@/pages/settings/ThemeSettings.vue"
import AppSettings from "@/pages/settings/AppSettings.vue"
import { useCenteredTab } from "@/composables/useCenteredTab"

const router = useRouter()
const route = useRoute()

const tabs = [
  { id: "contacts", label: "Manage Contacts" },
  { id: "appearance", label: "Appearance" },
  { id: "app", label: "App" },
  { id: "security", label: "Security" },
  { id: "data", label: "Import / Export" },
  { id: "reset", label: "Reset Database" },
]
const tabIds = tabs.map((tab) => tab.id)
const activeTab = ref(tabIds.includes(route.query.tab) ? route.query.tab : "contacts")
const tabsId = useId()

const { scroller, registerButton } = useCenteredTab(activeTab)

async function navigateTabs(event) {
  const index = tabIds.indexOf(activeTab.value)
  const target = {
    ArrowLeft: (index + tabIds.length - 1) % tabIds.length,
    ArrowRight: (index + 1) % tabIds.length,
    Home: 0,
    End: tabIds.length - 1,
  }[event.key]
  if (target === undefined) return

  event.preventDefault()
  activeTab.value = tabIds[target]
  await nextTick()
  document.getElementById(`${tabsId}-${activeTab.value}`)?.focus()
}

// Watch for tab changes to update URL
watch(activeTab, (newTab) => {
  router.replace({ query: { ...route.query, tab: newTab } })
})

// Watch route query to update activeTab (for back/forward navigation)
watch(
  () => route.query.tab,
  (newTab) => {
    if (newTab && tabIds.includes(newTab)) {
      activeTab.value = newTab
    }
  }
)
</script>

<template>
  <PageLayout>
    <PageHeader title="Settings" :backRoute="{ name: 'dashboard' }" />

    <main class="p-4 space-y-6">
      <!-- Tabs -->
      <div ref="scroller" class="md-tabs flex overflow-x-auto pb-2 pt-1 px-1 gap-2 no-scrollbar -mx-1" role="tablist" aria-label="App settings" @keydown="navigateTabs">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          :ref="registerButton(tab.id)"
          type="button"
          role="tab"
          :id="`${tabsId}-${tab.id}`"
          :aria-selected="activeTab === tab.id"
          :aria-controls="`${tabsId}-${tab.id}-panel`"
          :tabindex="activeTab === tab.id ? 0 : -1"
          @click="activeTab = tab.id"
          :class="[
            'rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors',
            activeTab === tab.id
              ? 'bg-indigo-600 text-white shadow-md dark:bg-indigo-500'
              : 'bg-white text-gray-600 ring-1 ring-gray-200 shadow-sm dark:bg-gray-800 dark:text-gray-200 dark:ring-gray-700',
          ]"
        >
          {{ tab.label }}
        </button>
      </div>

      <!-- Contacts Section -->
      <div v-if="activeTab === 'contacts'" :id="`${tabsId}-contacts-panel`" role="tabpanel" :aria-labelledby="`${tabsId}-contacts`" tabindex="0">
        <ContactsManager />
      </div>

      <!-- Appearance -->
      <div v-if="activeTab === 'appearance'" :id="`${tabsId}-appearance-panel`" role="tabpanel" :aria-labelledby="`${tabsId}-appearance`" tabindex="0">
        <ThemeSettings />
      </div>

      <!-- Install & reminders -->
      <div v-if="activeTab === 'app'" :id="`${tabsId}-app-panel`" role="tabpanel" :aria-labelledby="`${tabsId}-app`" tabindex="0">
        <AppSettings />
      </div>

      <!-- Database Backup & Restore -->
      <div v-if="activeTab === 'data'" :id="`${tabsId}-data-panel`" role="tabpanel" :aria-labelledby="`${tabsId}-data`" tabindex="0" class="space-y-6">
        <ExportData />

        <DatabaseBackup />

        <StorageHealth />

        <ServerSync />
      </div>

      <!-- Security Section -->
      <div v-if="activeTab === 'security'" :id="`${tabsId}-security-panel`" role="tabpanel" :aria-labelledby="`${tabsId}-security`" tabindex="0">
        <SecuritySettings />
      </div>

      <!-- Danger Zone -->
      <div v-if="activeTab === 'reset'" :id="`${tabsId}-reset-panel`" role="tabpanel" :aria-labelledby="`${tabsId}-reset`" tabindex="0">
        <ResetDatabase />
      </div>
    </main>
  </PageLayout>
</template>
