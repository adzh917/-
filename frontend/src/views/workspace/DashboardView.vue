<template>
  <div class="workspace-heading"><div><span class="eyebrow">OVERVIEW</span><h1>仪表盘</h1></div><button v-if="!readonly" class="btn" type="button" @click="settingsOpen = true"><AppIcon name="settings" />数据组设置</button></div>
  <p v-if="error" class="form-error" role="alert">{{ error }}</p>
  <div class="dashboard-grid">
    <section class="dashboard-overview panel">
      <div class="dashboard-cover" :class="{ 'has-cover': store.activeGroup?.cover }"><img v-if="store.activeGroup?.cover" :src="store.activeGroup.cover" alt="数据组封面"><div v-else class="dashboard-cover-pattern"><AppIcon name="book" /><span>暂无封面</span></div><div class="dashboard-identity"><img :src="useSpecialLogo ? '/readonly/special-logo.svg' : '/readonly/logo.svg'" alt="" width="48" height="48"><div><span class="eyebrow">{{ store.activeGroup?.name }}</span><h2>{{ store.siteTitle }}</h2></div></div></div>
      <div class="dashboard-overview-body"><div class="metric-grid"><div><span>项目</span><strong>{{ store.nav.length }}</strong></div><div><span>全部条目</span><strong>{{ store.allPages.length }}</strong></div><div><span>已定稿</span><strong>{{ finalCount }}</strong></div><div><span>未完善</span><strong>{{ incompleteCount }}</strong></div></div></div>
    </section>
    <section class="panel dashboard-status"><div class="section-label"><span>01</span><h2>内容状态</h2></div><div class="completion-value"><strong>{{ finalRatio }}<small>%</small></strong><span>条目定稿比例</span></div><div class="progress-track"><span :style="{ width: `${finalRatio}%` }"></span></div><div class="status-rows"><div v-for="status in statuses" :key="status.value"><span><i class="status-dot" :class="`status-${status.value}`"></i>{{ status.label }}</span><strong>{{ store.allPages.filter((page) => page.status === status.value).length }}</strong></div></div><RouterLink class="text-link" :to="{ name: `${mode}-entries` }">浏览全部条目<AppIcon name="arrow" /></RouterLink></section>
  </div>
  <section class="panel dashboard-intro"><div class="workspace-heading"><div class="section-label"><span>02</span><h2>简介</h2></div><div class="inline-actions"><button v-if="!readonly" class="icon-btn" type="button" title="编辑简介" aria-label="编辑简介" @click="settingsOpen = true"><AppIcon name="edit" /></button><RouterLink class="text-link" :to="{ name: `${mode}-intro` }">{{ readonly ? '阅读介绍页' : '打开介绍页' }}<AppIcon name="arrow" /></RouterLink></div></div><div class="dashboard-intro-content">{{ store.activeGroup?.description || '暂无简介' }}</div></section>
  <div class="dashboard-grid dashboard-bottom">
    <section class="panel"><div class="workspace-heading"><div class="section-label"><span>03</span><h2>项目导航</h2></div><span class="count-chip">{{ store.nav.length }}</span></div><div v-if="!store.nav.length" class="workspace-empty compact"><p>{{ readonly ? '暂无项目' : '点击侧栏“项目”旁的 +，建立第一个项目。' }}</p></div><div v-for="(tab, index) in store.nav" :key="tab.id" class="project-row"><RouterLink :to="{ name: `${mode}-section`, params: { tabId: tab.id } }"><AppIcon name="folder" /><strong>{{ tab.name }}</strong><span>{{ store.allPages.filter((page) => page.tabId === tab.id).length }} 条目</span></RouterLink><div v-if="!readonly" class="inline-actions"><button class="icon-btn" type="button" aria-label="上移项目" title="上移项目" :disabled="index === 0 || busy" @click="moveProject(index, -1)"><AppIcon name="up" /></button><button class="icon-btn" type="button" aria-label="下移项目" title="下移项目" :disabled="index === store.nav.length - 1 || busy" @click="moveProject(index, 1)"><AppIcon name="down" /></button><button class="icon-btn" type="button" aria-label="重命名项目" title="重命名项目" :disabled="busy" @click="renameProject(tab)"><AppIcon name="edit" /></button><button class="icon-btn danger" type="button" aria-label="删除项目" title="删除项目" :disabled="busy" @click="deleteProject(tab)"><AppIcon name="trash" /></button></div></div></section>
    <section class="panel"><div class="workspace-heading"><div class="section-label"><span>04</span><h2>{{ recentPages.some((page) => page.updatedAt) ? '最近更新' : '条目速览' }}</h2></div><RouterLink class="text-link" :to="{ name: `${mode}-entries` }">全部<AppIcon name="arrow" /></RouterLink></div><div v-if="!recentPages.length" class="workspace-empty compact"><p>暂无条目</p></div><RouterLink v-for="page in recentPages" :key="page.pageId" class="recent-entry" :to="{ name: `${mode}-content`, params: { pageId: page.pageId }, query: { tab: page.tabId, group: page.groupId } }"><AppIcon name="book" /><div><strong>{{ page.title }}</strong><span>{{ page.tabName }} / {{ page.groupName }}</span></div><time>{{ page.updatedAt ? new Date(page.updatedAt).toLocaleDateString('zh-CN') : '暂无时间记录' }}</time></RouterLink></section>
  </div>
  <details v-if="!readonly" class="panel workspace-options"><summary>阅读外观与标题</summary><div class="inline-actions"><button class="btn btn-sm" type="button" @click="editTitle"><AppIcon name="edit" />修改阅读标题</button><label class="page-option"><input :checked="useSpecialLogo" type="checkbox" :disabled="appearanceSaving" @change="changeLogo($event.target.checked)">使用特殊 logo</label></div></details>
  <DataGroupSettings v-if="!readonly" :group="settingsOpen ? store.activeGroup : null" @close="settingsOpen = false" @saved="store.applyDataGroupUpdate" />
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '../../components/AppIcon.vue'
import DataGroupSettings from '../../components/DataGroupSettings.vue'
import { knowledgeApi } from '../../api/knowledge'
import { useKnowledgeStore } from '../../stores/knowledge'
import { useUiStore } from '../../stores/ui'
import { PAGE_STATUS_OPTIONS } from '../../constants/pageStatus'
import { moveItem } from '../../utils/reorder'
const route = useRoute()
const store = useKnowledgeStore()
const ui = useUiStore()
const readonly = computed(() => route.path.startsWith('/readonly'))
const mode = computed(() => readonly.value ? 'readonly' : 'admin')
const settingsOpen = ref(false)
const useSpecialLogo = ref(false)
const appearanceSaving = ref(false)
const error = ref('')
const busy = ref(false)
const statuses = computed(() => PAGE_STATUS_OPTIONS.filter((status) => !readonly.value || status.value !== 'private'))
const finalCount = computed(() => store.allPages.filter((page) => page.status === 'final').length)
const incompleteCount = computed(() => store.allPages.filter((page) => page.status === 'incomplete').length)
const finalRatio = computed(() => store.allPages.length ? Math.round(finalCount.value / store.allPages.length * 100) : 0)
const recentPages = computed(() => [...store.allPages].sort((left, right) => (right.updatedAt || '').localeCompare(left.updatedAt || '')).slice(0, 5))
onMounted(async () => {
  try {
    const appearance = await knowledgeApi.getSiteAppearance()
    useSpecialLogo.value = appearance.useSpecialLogo === true
  } catch (failure) { error.value = failure.message }
})
async function changeLogo(value) {
  appearanceSaving.value = true
  try { await knowledgeApi.updateSiteAppearance({ useSpecialLogo: value }); useSpecialLogo.value = value } catch (failure) { ui.toast(failure.message) } finally { appearanceSaving.value = false }
}
async function editTitle() {
  const title = await ui.prompt({ title: '修改阅读标题', defaultValue: store.siteTitle, placeholder: '输入阅读标题' })
  if (!title?.trim()) return
  try { await knowledgeApi.updateSiteTitle(title.trim()); await store.refreshSiteTitle() } catch (failure) { ui.toast(failure.message) }
}
async function projectAction(action) {
  busy.value = true
  try { await action(); await store.loadShellData(); await store.loadDataGroups() } catch (failure) { ui.toast(failure.message) } finally { busy.value = false }
}
async function moveProject(index, offset) { await projectAction(() => knowledgeApi.reorderTabs(moveItem(store.nav, index, offset).map((tab) => tab.id))) }
async function renameProject(tab) {
  const name = await ui.prompt({ title: '重命名项目', defaultValue: tab.name, placeholder: '项目名称' })
  if (name?.trim()) await projectAction(() => knowledgeApi.renameTab(tab.id, name.trim()))
}
async function deleteProject(tab) {
  if (await ui.confirm({ title: '删除项目', message: `「${tab.name}」及其组别、条目将从当前草稿移除；批准后才会从只读端移除，历史提交里仍可找回。`, confirmText: '从草稿删除' })) await projectAction(() => knowledgeApi.deleteTab(tab.id))
}
</script>
