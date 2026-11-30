<template>
  <div class="knowledge-workspace" :class="{ 'sidebar-closed': !sidebarOpen, 'is-library': isHome }">
    <div class="workspace-topbar">
      <div class="topbar-brand">
        <button v-if="!isHome" class="icon-btn" type="button" :aria-expanded="sidebarOpen" aria-controls="workspace-sidebar" :aria-label="sidebarOpen ? '收起侧栏' : '展开侧栏'" @click="sidebarOpen = !sidebarOpen"><AppIcon name="panel" /></button>
        <RouterLink :to="{ name: `${mode}-home` }" class="brand-link"><AppIcon name="book" /><span>知识库<span class="brand-caption"> / {{ readonly ? '阅读空间' : '创作空间' }}</span></span></RouterLink>
      </div>
      <span v-if="!isHome" class="topbar-location">{{ store.activeGroup?.name }}</span>
      <div class="topbar-status">
        <RouterLink
          v-if="!readonly"
          class="draft-chip"
          :to="{ name: 'admin-versions' }"
          title="查看草稿与提交记录"
        >
          <AppIcon name="commit" />
          <span>草稿</span>
          <span v-if="versions.pendingCount" class="draft-chip-count">{{ versions.pendingCount }}</span>
        </RouterLink>
        <span class="mode-badge"><span class="status-dot"></span>{{ readonly ? '已发布 · 只读' : '草稿工作区' }}</span>
      </div>
    </div>
    <button v-if="!isHome && sidebarOpen" class="sidebar-scrim" type="button" aria-label="收起侧栏" @click="sidebarOpen = false"></button>
    <aside v-if="!isHome && sidebarOpen" id="workspace-sidebar" class="workspace-sidebar">
      <div class="sidebar-collection"><span class="eyebrow">{{ readonly ? 'READING ROOM' : 'WORKSPACE' }}</span><strong>{{ store.activeGroup?.name || '数据组' }}</strong><p v-if="store.activeGroup?.description">{{ store.activeGroup.description }}</p></div>
      <nav class="sidebar-nav" aria-label="数据组导航">
        <RouterLink :to="{ name: `${mode}-dashboard` }" class="sidebar-link"><AppIcon name="grid" />仪表盘</RouterLink>
        <div class="sidebar-label"><span>项目</span><button v-if="!readonly" class="icon-btn" type="button" title="新建项目" aria-label="新建项目" @click="addProject"><AppIcon name="plus" /></button></div>
        <RouterLink :to="{ name: `${mode}-entries` }" class="sidebar-link"><AppIcon name="list" />全部条目<span class="nav-count">{{ store.allPages.length }}</span></RouterLink>
        <RouterLink v-for="tab in store.nav" :key="tab.id" :to="{ name: `${mode}-section`, params: { tabId: tab.id } }" class="sidebar-link"><AppIcon name="folder" /><span class="nav-label">{{ tab.name }}</span><span class="nav-count">{{ projectCount(tab.id) }}</span></RouterLink>
        <p v-if="!store.nav.length" class="sidebar-empty">{{ readonly ? '暂无项目' : '点击 + 建立第一个项目' }}</p>
        <template v-if="!readonly">
          <div class="sidebar-label"><span>操作</span></div>
          <RouterLink :to="{ name: 'admin-versions' }" class="sidebar-link"><AppIcon name="commit" />版本与提交<span v-if="versions.pendingCount" class="nav-count">{{ versions.pendingCount }}</span></RouterLink>
          <button class="sidebar-link" type="button" @click="ui.contextExportOpen = true"><AppIcon name="download" />导出上下文</button>
          <button class="sidebar-link" type="button" @click="ui.shareExportOpen = true"><AppIcon name="share" />分享阅读</button>
          <button class="sidebar-link sidebar-danger" type="button" :disabled="store.activeGroup?.isDefault || deleting" :title="store.activeGroup?.isDefault ? '默认数据组受保护' : '归档到首页回收站，可恢复'" @click="deleteGroup"><AppIcon name="trash" />归档数据组</button>
        </template>
      </nav>
      <RouterLink :to="{ name: `${mode}-home` }" class="sidebar-return"><AppIcon name="back" />返回数据组首页</RouterLink>
    </aside>
    <main class="workspace-main" :class="{ 'library-main': isHome }">
      <div v-if="error" class="workspace-empty" role="alert"><h2>暂时无法读取数据</h2><p>{{ error }}</p><button class="btn" type="button" @click="initialize">重新加载</button></div>
      <div v-else-if="!ready" class="workspace-empty" role="status">正在打开知识库…</div>
      <template v-else>
        <div v-if="!readonly && versions.pendingCount && !isVersionPage" class="draft-banner" role="status">
          <AppIcon name="commit" />
          <span><strong>{{ versions.pendingCount }}</strong> 个提交待审批，只读端仍显示已发布版本。</span>
          <RouterLink class="draft-banner-link" :to="{ name: 'admin-versions' }">查看提交<AppIcon name="arrow" /></RouterLink>
        </div>
        <RouterView v-slot="{ Component }">
          <Transition name="workspace-route" mode="out-in">
            <component :is="Component" :key="`${mode}:${store.activeDataGroupId}:${revision}`" />
          </Transition>
        </RouterView>
      </template>
    </main>
    <template v-if="!readonly">
      <ContextExportDialog :open="ui.contextExportOpen" @close="ui.contextExportOpen = false" />
      <ShareExportDialog :open="ui.shareExportOpen" @close="ui.shareExportOpen = false" />
    </template>
    <AppDialog /><ToastHost />
    <ReadonlyCursor v-if="readonly" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from './AppIcon.vue'
import AppDialog from './AppDialog.vue'
import ToastHost from './ToastHost.vue'
import ContextExportDialog from './ContextExportDialog.vue'
import ShareExportDialog from './ShareExportDialog.vue'
import ReadonlyCursor from './ReadonlyCursor.vue'
import { useKnowledgeStore } from '../stores/knowledge'
import { useUiStore } from '../stores/ui'
import { useVersionStore } from '../stores/versions'
import { knowledgeApi } from '../api/knowledge'
import { DATA_GROUP_CHANGED_EVENT, getActiveDataGroupId, setActiveDataGroupId } from '../utils/dataGroups'
import { generateId } from '../utils/id'
const props = defineProps({ mode: { type: String, default: 'admin' } })
const readonly = computed(() => props.mode === 'readonly')
const mode = computed(() => props.mode)
const route = useRoute()
const router = useRouter()
const store = useKnowledgeStore()
const ui = useUiStore()
const versions = useVersionStore()
const isHome = computed(() => route.name === `${props.mode}-home`)
const isVersionPage = computed(() => route.name === 'admin-versions' || route.name === 'admin-commit')
const sidebarOpen = ref(true)
const ready = ref(false)
const error = ref('')
const deleting = ref(false)
const revision = ref(0)
let loadVersion = 0
let versionRefreshTimer = 0
function projectCount(tabId) { return store.allPages.filter((page) => page.tabId === tabId).length }
async function initialize() {
  const version = ++loadVersion
  ready.value = false
  error.value = ''
  versions.clear()
  try {
    const data = await store.loadDataGroups()
    if (version !== loadVersion) return
    const selected = String(route.query.dataGroup || getActiveDataGroupId(props.mode) || data.defaultId)
    const group = data.groups.find((item) => item.id === selected)
    if (!group && route.query.dataGroup) throw new Error('此数据组不存在或已移入回收站，请返回首页选择其他数据组。')
    store.activeDataGroupId = group?.id || data.defaultId
    setActiveDataGroupId(props.mode, store.activeDataGroupId)
    if (!isHome.value) await store.loadShellData()
    if (version === loadVersion) ready.value = true
    if (!readonly.value) void versions.loadStatus()
  } catch (failure) { if (version === loadVersion) error.value = failure.message }
}
async function addProject() {
  const name = await ui.prompt({ title: '新建项目', placeholder: '输入项目名称' })
  if (!name?.trim()) return
  try {
    const id = generateId()
    await knowledgeApi.createTab({ id, name: name.trim() })
    await store.loadShellData()
    await router.push({ name: `${props.mode}-section`, params: { tabId: id } })
  } catch (failure) { ui.toast(failure.message) }
}
async function deleteGroup() {
  const group = store.activeGroup
  if (!group || group.isDefault || deleting.value) return
  if (!await ui.confirm({ title: '归档数据组', message: `「${group.name}」及其中全部内容会移到首页回收站，可在首页恢复。`, confirmText: '归档到回收站' })) return
  deleting.value = true
  try {
    await knowledgeApi.deleteDataGroup(group.id)
    setActiveDataGroupId(props.mode, '')
    await router.push({ name: `${props.mode}-home` })
    ui.toast('数据组已归档，可在首页回收站恢复')
  } catch (failure) { ui.toast(failure.message) } finally { deleting.value = false }
}
async function refresh() { await initialize(); revision.value += 1 }
function handleGroupChange(event) { if (event.detail?.mode === props.mode) refresh() }
function handleVersionChanged() {
  if (readonly.value) return
  window.clearTimeout(versionRefreshTimer)
  versionRefreshTimer = window.setTimeout(() => {
    void versions.loadStatus()
  }, 120)
}
watch(() => [route.query.dataGroup, isHome.value], initialize, { immediate: true })
onMounted(() => {
  window.addEventListener(DATA_GROUP_CHANGED_EVENT, handleGroupChange)
  window.addEventListener('kb-version-changed', handleVersionChanged)
})
onBeforeUnmount(() => {
  loadVersion += 1
  window.clearTimeout(versionRefreshTimer)
  window.removeEventListener(DATA_GROUP_CHANGED_EVENT, handleGroupChange)
  window.removeEventListener('kb-version-changed', handleVersionChanged)
})
</script>
