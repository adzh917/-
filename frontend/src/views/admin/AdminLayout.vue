<template>
  <AppHeader :title="store.siteTitle" :nav="store.nav">
    <template #actions>
      <div class="header-tools">
        <DataGroupSelector mode="admin" allow-create allow-delete @changed="handleDataGroupChanged" />
        <RouterView name="headerActions" />
      </div>
    </template>
  </AppHeader>
  <main class="main-content" :class="{ wide: route.name === 'admin-section', 'wide-text': route.name === 'admin-content' || route.name === 'admin-intro' }">
    <RouterView :key="viewKey" />
  </main>
  <ContextExportDialog :open="ui.contextExportOpen" @close="ui.contextExportOpen = false" />
  <RecycleBinPanel :open="ui.recycleBinOpen" @close="ui.recycleBinOpen = false" />
  <ShareExportDialog :open="ui.shareExportOpen" @close="ui.shareExportOpen = false" />
  <AppDialog />
  <ToastHost />
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from '../../components/AppHeader.vue'
import AppDialog from '../../components/AppDialog.vue'
import ContextExportDialog from '../../components/ContextExportDialog.vue'
import DataGroupSelector from '../../components/DataGroupSelector.vue'
import RecycleBinPanel from '../../components/RecycleBinPanel.vue'
import ShareExportDialog from '../../components/ShareExportDialog.vue'
import ToastHost from '../../components/ToastHost.vue'
import { useKnowledgeStore } from '../../stores/knowledge'
import { useUiStore } from '../../stores/ui'
import '../../styles/admin.css'
import '../../styles/admin-pages.css'

const store = useKnowledgeStore()
const ui = useUiStore()
const route = useRoute()
const router = useRouter()
const viewKey = ref(0)

onMounted(() => {
  store.loadShellData()
})

async function handleDataGroupChanged() {
  await store.loadShellData()
  viewKey.value += 1
  if (route.name !== 'admin-home') {
    router.push({ name: 'admin-home' })
  }
}
</script>
