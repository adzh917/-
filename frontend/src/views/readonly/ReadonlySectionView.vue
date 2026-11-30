<template>
  <ReadonlyLoader :show="showLoader" />
  <div v-if="ready" class="container">
    <div class="breadcrumb">
      <RouterLink :to="{ name: 'readonly-home' }">首页</RouterLink>
      <span class="sep">/</span>
      <strong>{{ tabName }}</strong>
    </div>

    <div>
      <div v-if="groups.length === 0" class="empty-state">暂无分组</div>
      <div
        v-for="(group, index) in groups"
        :key="group.id"
        class="group-block intro-reveal"
        :class="{ collapsed: collapsed[group.id] }"
        :style="{ animationDelay: `${index * 0.02}s` }"
      >
        <div class="group-header" @click="toggleGroup(group.id)">{{ group.name }}</div>
        <ul
          :ref="(el) => setEntryListRef(group.id, el)"
          class="entry-list"
          :class="{ 'no-pointer': collapsed[group.id], 'is-scrollable': isScrollable(group.id) }"
          :style="listStyle(group.id)"
        >
          <li v-if="(pagesByGroup[group.id] || []).length === 0" class="empty-state">此组暂无条目</li>
          <li v-for="page in pagesByGroup[group.id] || []" :key="page.id" class="entry-item">
            <RouterLink
              class="entry-link"
              :class="{ 'is-final': page.status === 'final', 'is-incomplete': page.status === 'incomplete' }"
              :to="{ name: 'readonly-content', params: { pageId: page.id }, query: { tab: tabId, group: group.id } }"
            >
              {{ page.title }}
            </RouterLink>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import ReadonlyLoader from '../../components/ReadonlyLoader.vue'
import { knowledgeApi } from '../../api/knowledge'
import { useReadonlyLoadGate } from '../../composables/useReadonlyLoadGate'

const route = useRoute()
const tabId = computed(() => route.params.tabId)
const loading = ref(true)
const { ready, showLoader } = useReadonlyLoadGate(loading)
const tabName = ref('项目')
const groups = ref([])
const pagesByGroup = ref({})
const collapsed = ref({})
const listHeights = ref({})
const listScrollHeights = ref({})
const entryListRefs = new Map()
const maxVisibleEntries = 10

function setEntryListRef(groupId, element) {
  if (element) {
    entryListRefs.set(groupId, element)
  } else {
    entryListRefs.delete(groupId)
  }
}

function updateListHeight(groupId) {
  const element = entryListRefs.get(groupId)
  if (!element) return
  const entryItems = Array.from(element.querySelectorAll('.entry-item'))
  const cappedHeight = entryItems.length > maxVisibleEntries
    ? entryItems.slice(0, maxVisibleEntries).reduce((total, item) => total + item.offsetHeight, 0)
    : element.scrollHeight
  listScrollHeights.value[groupId] = element.scrollHeight
  listHeights.value[groupId] = Math.max(0, cappedHeight || element.scrollHeight)
}

function updateAllListHeights() {
  groups.value.forEach((group) => updateListHeight(group.id))
}

async function loadData() {
  loading.value = true
  try {
    const [nav, groupData] = await Promise.all([
      knowledgeApi.getNav(),
      knowledgeApi.getSections(tabId.value)
    ])
    const tab = nav.find((item) => item.id === tabId.value)
    tabName.value = tab ? tab.name : tabId.value
    groups.value = groupData
    collapsed.value = Object.fromEntries(groupData.map((group) => [group.id, true]))
    const entries = await Promise.all(groupData.map(async (group) => [group.id, await knowledgeApi.getPages(group.id)]))
    pagesByGroup.value = Object.fromEntries(entries)
    await nextTick()
    updateAllListHeights()
  } finally {
    loading.value = false
  }
}

async function toggleGroup(groupId) {
  updateListHeight(groupId)
  collapsed.value[groupId] = !collapsed.value[groupId]
  if (!collapsed.value[groupId]) {
    await nextTick()
    updateListHeight(groupId)
  }
}

function listStyle(groupId) {
  return {
    maxHeight: collapsed.value[groupId] ? '0px' : `${listHeights.value[groupId] || 0}px`
  }
}

function isScrollable(groupId) {
  return !collapsed.value[groupId] && (listScrollHeights.value[groupId] || 0) > (listHeights.value[groupId] || 0) + 1
}

onMounted(loadData)
watch(tabId, loadData)
watch(ready, async (isReady) => {
  if (!isReady) return
  await nextTick()
  updateAllListHeights()
})
</script>
