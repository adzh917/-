<template>
  <AppHeader :title="store.siteTitle" :nav="store.nav">
    <template #actions>
      <RouterView name="headerActions" />
    </template>
  </AppHeader>
  <main class="main-content" :class="{ wide: route.name === 'admin-section', 'wide-text': route.name === 'admin-content' || route.name === 'admin-intro' }">
    <RouterView />
  </main>
  <AppDialog />
  <ToastHost />
</template>

<script setup>
import { onMounted } from 'vue'
import { useRoute } from 'vue-router'
import AppHeader from '../../components/AppHeader.vue'
import AppDialog from '../../components/AppDialog.vue'
import ToastHost from '../../components/ToastHost.vue'
import { useKnowledgeStore } from '../../stores/knowledge'
import '../../styles/admin.css'
import '../../styles/admin-pages.css'

const store = useKnowledgeStore()
const route = useRoute()

onMounted(() => {
  store.loadShellData()
})
</script>
