<template>
  <div class="workspace-heading"><div><span class="eyebrow">PROJECT / {{ groups.length }} GROUPS</span><h1>{{ currentTab?.name || '项目' }}</h1></div><button v-if="!readonly && currentTab" class="btn btn-primary" type="button" :disabled="busy" @click="addGroup"><AppIcon name="plus" />新建组别</button></div>
  <p v-if="error" class="form-error" role="alert">{{ error }}</p>
  <div v-if="loading" class="workspace-empty" role="status">正在加载项目…</div>
  <div v-else-if="!currentTab" class="workspace-empty"><h2>项目不存在</h2><RouterLink :to="{ name: `${mode}-dashboard` }">返回仪表盘</RouterLink></div>
  <div v-else-if="!groups.length" class="workspace-empty"><AppIcon name="folder" /><h2>暂无组别</h2><button v-if="!readonly" class="btn" type="button" @click="addGroup">新建组别</button></div>
  <div v-else class="project-browser">
    <nav class="category-nav panel" aria-label="项目组别"><div class="category-caption">组别目录 <span>{{ groups.length }}</span></div><button v-for="group in groups" :key="group.id" class="category-link" :class="{ active: selectedId === group.id }" :aria-current="selectedId === group.id ? 'true' : undefined" type="button" @click="selectGroup(group.id)"><AppIcon name="folder" /><span>{{ group.name }}</span><small>{{ (pagesByGroup[group.id] || []).length }}</small></button></nav>
    <section v-if="selectedGroup" class="category-content">
      <div class="category-heading panel"><div class="category-title"><span class="category-icon"><AppIcon name="folder" /></span><div><h2>{{ selectedGroup.name }}</h2><span>{{ selectedPages.length }} 个条目</span></div></div><div class="inline-actions"><button class="icon-btn" type="button" :title="collapsed ? '展开条目' : '收起条目'" :aria-label="collapsed ? '展开条目' : '收起条目'" :aria-expanded="!collapsed" aria-controls="category-entries" @click="collapsed = !collapsed"><AppIcon :name="collapsed ? 'down' : 'up'" /></button><template v-if="!readonly"><span class="action-divider"></span><button class="icon-btn" type="button" title="上移组别" aria-label="上移组别" :disabled="busy || selectedIndex === 0" @click="moveGroup(-1)"><AppIcon name="up" /></button><button class="icon-btn" type="button" title="下移组别" aria-label="下移组别" :disabled="busy || selectedIndex === groups.length - 1" @click="moveGroup(1)"><AppIcon name="down" /></button><button class="icon-btn" type="button" title="重命名组别" aria-label="重命名组别" :disabled="busy" @click="renameGroup"><AppIcon name="edit" /></button><button class="icon-btn danger" type="button" title="删除组别" aria-label="删除组别" :disabled="busy" @click="deleteGroup"><AppIcon name="trash" /></button></template></div></div>
      <div id="category-entries" class="category-collapse" :class="{ collapsed }" :style="{ maxHeight: collapsed ? '0px' : `${entryHeight}px` }" :inert="collapsed ? true : undefined"><div ref="entryList" class="category-entry-inner"><div v-if="!readonly" class="category-toolbar"><button class="btn btn-sm" type="button" :disabled="busy" @click="addPage"><AppIcon name="plus" />新建条目</button></div><div v-if="selectedPages.length" class="entry-grid"><EntryCard v-for="(page, index) in selectedPages" :key="page.id" :page="{ ...page, tabId, groupId: selectedId }" :readonly="readonly" sortable :first="index === 0" :last="index === selectedPages.length - 1" :ordering="busy" @changed="loadData" @move="movePage(index, $event)" /></div><div v-else class="workspace-empty compact"><AppIcon name="book" /><p>{{ readonly ? '此组暂无公开条目' : '让第一个条目为这个组别赋予内容。' }}</p></div></div></div>
    </section>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '../../components/AppIcon.vue'
import EntryCard from '../../components/EntryCard.vue'
import { knowledgeApi } from '../../api/knowledge'
import { useKnowledgeStore } from '../../stores/knowledge'
import { useUiStore } from '../../stores/ui'
import { generateId } from '../../utils/id'
import { moveItem } from '../../utils/reorder'
const route = useRoute()
const store = useKnowledgeStore()
const ui = useUiStore()
const readonly = computed(() => route.path.startsWith('/readonly'))
const mode = computed(() => readonly.value ? 'readonly' : 'admin')
const tabId = computed(() => route.params.tabId)
const currentTab = computed(() => store.nav.find((tab) => tab.id === tabId.value))
const groups = ref([])
const pagesByGroup = ref({})
const selectedId = ref('')
const selectedIndex = computed(() => groups.value.findIndex((group) => group.id === selectedId.value))
const selectedGroup = computed(() => groups.value[selectedIndex.value])
const selectedPages = computed(() => pagesByGroup.value[selectedId.value] || [])
const collapsed = ref(false)
const entryList = ref(null)
const entryHeight = ref(0)
const busy = ref(false)
const loading = ref(true)
const error = ref('')
let observer
let version = 0
async function measure() { await nextTick(); entryHeight.value = entryList.value?.scrollHeight || 0 }
watch(entryList, (element) => { observer?.disconnect(); if (element) observer?.observe(element); measure() })
onMounted(() => { observer = new ResizeObserver(measure); if (entryList.value) observer.observe(entryList.value) })
onBeforeUnmount(() => { observer?.disconnect(); version += 1 })
function selectGroup(id) { selectedId.value = id; collapsed.value = false; measure() }
async function loadData() {
  const currentVersion = ++version
  error.value = ''
  try {
    const groupData = await knowledgeApi.getSections(tabId.value)
    const entries = await Promise.all(groupData.map(async (group) => [group.id, await knowledgeApi.getPages(group.id)]))
    if (currentVersion !== version) return
    groups.value = groupData
    pagesByGroup.value = Object.fromEntries(entries)
    if (!groupData.some((group) => group.id === selectedId.value)) selectedId.value = groupData[0]?.id || ''
    await store.loadShellData()
  } catch (failure) { if (currentVersion === version) error.value = failure.message } finally { if (currentVersion === version) { loading.value = false; measure() } }
}
watch(tabId, () => { selectedId.value = ''; loading.value = true; collapsed.value = false; loadData() }, { immediate: true })
async function action(callback) {
  if (busy.value) return
  busy.value = true
  try { await callback(); await loadData() } catch (failure) { ui.toast(failure.message) } finally { busy.value = false }
}
async function addGroup() {
  const name = await ui.prompt({ title: '新建组别', placeholder: '输入组别名称' })
  if (!name?.trim()) return
  const id = generateId()
  await action(async () => { await knowledgeApi.createSection(tabId.value, { id, name: name.trim() }); selectedId.value = id; collapsed.value = false })
}
async function renameGroup() {
  const group = selectedGroup.value
  const name = await ui.prompt({ title: '重命名组别', defaultValue: group.name, placeholder: '输入组别名称' })
  if (name?.trim()) await action(() => knowledgeApi.renameSection(tabId.value, group.id, name.trim()))
}
async function deleteGroup() {
  const group = selectedGroup.value
  if (await ui.confirm({ title: '删除组别', message: `「${group.name}」及其全部条目将从当前草稿移除；批准后才会从只读端移除，历史提交里仍可找回。`, confirmText: '从草稿删除' })) await action(() => knowledgeApi.deleteSection(tabId.value, group.id))
}
async function moveGroup(offset) { await action(() => knowledgeApi.reorderSections(tabId.value, moveItem(groups.value, selectedIndex.value, offset).map((group) => group.id))) }
async function addPage() {
  const groupId = selectedId.value
  const title = await ui.prompt({ title: '新建条目', placeholder: '输入条目标题' })
  if (title?.trim()) await action(() => knowledgeApi.createPage(groupId, { id: generateId(), title: title.trim() }))
}
async function movePage(index, offset) { await action(() => knowledgeApi.reorderPages(selectedId.value, moveItem(selectedPages.value, index, offset).map((page) => page.id))) }
</script>
