<template>
  <Breadcrumb :items="breadcrumbItems" />

  <EmptyState v-if="groups.length === 0">暂无组别，请新建一个组。</EmptyState>
  <section v-for="(group, groupIndex) in groups" :key="group.id" class="group-block">
    <div class="group-header">
      <span class="group-name">📂 {{ group.name }}</span>
      <div class="group-actions">
        <div class="order-controls" aria-label="组别排序">
          <button
            class="btn btn-sm order-btn"
            type="button"
            title="上移组别"
            aria-label="上移组别"
            :disabled="orderBusy || groupIndex === 0"
            @click="moveGroup(groupIndex, -1)"
          >↑</button>
          <button
            class="btn btn-sm order-btn"
            type="button"
            title="下移组别"
            aria-label="下移组别"
            :disabled="orderBusy || groupIndex === groups.length - 1"
            @click="moveGroup(groupIndex, 1)"
          >↓</button>
        </div>
        <button class="btn btn-sm rename-group-btn" type="button" @click="renameGroup(group)">✎ 重命名</button>
        <button class="btn btn-sm add-entry-btn" type="button" @click="addPage(group)">+ 条目</button>
        <button class="btn btn-sm btn-danger del-group-btn" type="button" @click="deleteGroup(group)">删除组</button>
      </div>
    </div>
    <div class="group-body">
      <div v-if="(pagesByGroup[group.id] || []).length === 0" class="empty-hint">此组暂无条目</div>
      <div v-for="(page, pageIndex) in pagesByGroup[group.id] || []" :key="page.id" class="entry-item">
        <RouterLink
          class="entry-link"
          :to="{ name: 'admin-content', params: { pageId: page.id }, query: { tab: tabId, group: group.id } }"
        >
          {{ page.title }}
        </RouterLink>
        <div class="entry-actions">
          <div class="order-controls" aria-label="条目排序">
            <button
              class="btn btn-sm order-btn"
              type="button"
              title="上移条目"
              aria-label="上移条目"
              :disabled="orderBusy || pageIndex === 0"
              @click="movePage(group.id, pageIndex, -1)"
            >↑</button>
            <button
              class="btn btn-sm order-btn"
              type="button"
              title="下移条目"
              aria-label="下移条目"
              :disabled="orderBusy || pageIndex === (pagesByGroup[group.id] || []).length - 1"
              @click="movePage(group.id, pageIndex, 1)"
            >↓</button>
          </div>
          <button class="btn btn-sm rename-page-btn" type="button" @click="renamePage(group, page)">✎</button>
          <button class="btn btn-sm btn-danger del-page-btn" type="button" @click="deletePage(group, page)">×</button>
        </div>
        <label class="entry-status-control" @click.stop>
          <span class="sr-only">条目标记</span>
          <select :value="page.status || 'draft'" :aria-label="`修改${page.title}的标记`" @change="changePageStatus(group, page, $event.target.value)">
            <option v-for="option in PAGE_STATUS_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
          </select>
        </label>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Breadcrumb from '../../components/Breadcrumb.vue'
import EmptyState from '../../components/EmptyState.vue'
import { knowledgeApi } from '../../api/knowledge'
import { useKnowledgeStore } from '../../stores/knowledge'
import { useUiStore } from '../../stores/ui'
import { useSectionActionsStore } from '../../stores/sectionActions'
import { generateId } from '../../utils/id'
import { moveItem } from '../../utils/reorder'
import { PAGE_STATUS_OPTIONS } from '../../constants/pageStatus'

const route = useRoute()
const store = useKnowledgeStore()
const ui = useUiStore()
const sectionActions = useSectionActionsStore()
const groups = ref([])
const pagesByGroup = ref({})
const orderBusy = ref(false)
const tabId = computed(() => route.params.tabId)
const currentTab = computed(() => store.nav.find((tab) => tab.id === tabId.value))
const breadcrumbItems = computed(() => [
  { label: '首页', to: '/' },
  { label: currentTab.value?.name || '项目' }
])

async function loadData() {
  await store.refreshNav()
  groups.value = await knowledgeApi.getSections(tabId.value)
  const entries = await Promise.all(groups.value.map(async (group) => [group.id, await knowledgeApi.getPages(group.id)]))
  pagesByGroup.value = Object.fromEntries(entries)
}

async function addGroup() {
  const name = await ui.prompt({ title: '新建组别', placeholder: '输入组别名称' })
  if (!name) return
  try {
    await knowledgeApi.createSection(tabId.value, { id: generateId(), name })
    ui.toast(`组别「${name}」已创建`)
    await loadData()
  } catch (error) {
    ui.toast(`创建失败：${error.message}`)
  }
}

async function renameGroup(group) {
  const name = await ui.prompt({ title: '重命名组别', placeholder: '输入新名称', defaultValue: group.name })
  if (!name) return
  try {
    await knowledgeApi.renameSection(tabId.value, group.id, name)
    ui.toast('组别已重命名')
    await loadData()
  } catch (error) {
    ui.toast(`重命名失败：${error.message}`)
  }
}

async function moveGroup(index, offset) {
  if (orderBusy.value) return
  const reordered = moveItem(groups.value, index, offset)
  if (reordered === groups.value) return

  orderBusy.value = true
  try {
    await knowledgeApi.reorderSections(tabId.value, reordered.map((group) => group.id))
    groups.value = reordered
  } catch (error) {
    ui.toast(`排序失败：${error.message}`)
  } finally {
    orderBusy.value = false
  }
}

async function deleteGroup(group) {
  const ok = await ui.confirm({
    title: '删除组别',
    message: `确定删除组「${group.name}」及其所有条目吗？`
  })
  if (!ok) return
  try {
    await knowledgeApi.deleteSection(tabId.value, group.id)
    ui.toast('组别已删除')
    await loadData()
  } catch (error) {
    ui.toast(`删除失败：${error.message}`)
  }
}

async function addPage(group) {
  const title = await ui.prompt({ title: '新建条目', placeholder: '输入条目标题' })
  if (!title) return
  try {
    await knowledgeApi.createPage(group.id, { id: generateId(), title })
    ui.toast(`条目「${title}」已创建`)
    await loadData()
  } catch (error) {
    ui.toast(`创建失败：${error.message}`)
  }
}

async function renamePage(group, page) {
  const title = await ui.prompt({ title: '重命名条目', placeholder: '输入新标题', defaultValue: page.title })
  if (!title) return
  try {
    await knowledgeApi.renamePage(group.id, page.id, title)
    ui.toast('条目已重命名')
    await loadData()
  } catch (error) {
    ui.toast(`重命名失败：${error.message}`)
  }
}

async function changePageStatus(group, page, status) {
  const previousStatus = page.status || 'draft'
  if (status === previousStatus) return
  try {
    await knowledgeApi.updatePageStatus(group.id, page.id, status)
    page.status = status
    ui.toast(`条目标记已改为${PAGE_STATUS_OPTIONS.find((option) => option.value === status)?.label || status}`)
  } catch (error) {
    ui.toast(`标记修改失败：${error.message}`)
  }
}

async function movePage(groupId, index, offset) {
  if (orderBusy.value) return
  const currentPages = pagesByGroup.value[groupId] || []
  const reordered = moveItem(currentPages, index, offset)
  if (reordered === currentPages) return

  orderBusy.value = true
  try {
    await knowledgeApi.reorderPages(groupId, reordered.map((page) => page.id))
    pagesByGroup.value = { ...pagesByGroup.value, [groupId]: reordered }
  } catch (error) {
    ui.toast(`排序失败：${error.message}`)
  } finally {
    orderBusy.value = false
  }
}

async function deletePage(group, page) {
  const ok = await ui.confirm({
    title: '删除条目',
    message: `确定删除条目「${page.title}」吗？`
  })
  if (!ok) return
  try {
    await knowledgeApi.deletePage(group.id, page.id)
    ui.toast('条目已删除')
    await loadData()
  } catch (error) {
    ui.toast(`删除失败：${error.message}`)
  }
}

onMounted(() => {
  sectionActions.setAddGroup(addGroup)
  loadData()
})

onBeforeUnmount(() => {
  sectionActions.clearAddGroup(addGroup)
})

watch(tabId, loadData)
</script>
