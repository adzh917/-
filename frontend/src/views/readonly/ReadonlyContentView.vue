<template>
  <ReadonlyLoader :show="showLoader" />
  <div
    v-if="ready"
    class="container readonly-content-container"
    :class="{
      'readonly-final-theme': pageStatus === 'final',
      'readonly-incomplete-theme': pageStatus === 'incomplete'
    }"
  >
    <div class="breadcrumb">
      <RouterLink :to="{ name: 'readonly-home' }">首页</RouterLink>
      <template v-if="currentTab">
        <span class="sep">/</span>
        <RouterLink :to="{ name: 'readonly-section', params: { tabId: currentTab.id } }">
          {{ currentTab.name }}
        </RouterLink>
      </template>
      <span class="sep">/</span>
      <strong>{{ pageTitle }}</strong>
    </div>
    <div class="readonly-entry-heading"><div><span class="eyebrow">{{ currentTab?.name || 'ENTRY' }}</span><h1 class="page-title">{{ pageTitle }}</h1><p v-if="pageSummary" class="page-summary">{{ pageSummary }}</p><div v-if="pageTags.length" class="tag-list"><span v-for="tag in pageTags" :key="tag" class="tag">{{ tag }}</span></div></div></div>
    <div v-if="pageCover" class="page-reference-image"><img :src="pageCover" alt="条目封面"></div>
    <div
      class="page-content intro-reveal"
      :class="{ 'has-drop-cap': dropCap, 'has-paragraph-indent': paragraphIndent }"
      v-html="contentHtml"
      @click="handleContentClick"
    ></div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ReadonlyLoader from '../../components/ReadonlyLoader.vue'
import { knowledgeApi } from '../../api/knowledge'
import { useReadonlyLoadGate } from '../../composables/useReadonlyLoadGate'
import { navigateInternalPageLink } from '../../utils/internalLinks'

const route = useRoute()
const router = useRouter()
const pageId = computed(() => route.params.pageId)
const tabId = ref(route.query.tab || '')
const groupId = ref(route.query.group || '')
const loading = ref(true)
const { ready, showLoader } = useReadonlyLoadGate(loading)
const nav = ref([])
const pageTitle = ref('页面')
const pageSummary = ref('')
const pageCover = ref('')
const pageTags = ref([])
const contentHtml = ref('<p>暂无内容</p>')
const dropCap = ref(true)
const paragraphIndent = ref(true)
const pageStatus = ref('draft')
const currentTab = computed(() => nav.value.find((tab) => tab.id === tabId.value))

async function loadData() {
  loading.value = true
  try {
    tabId.value = route.query.tab || ''
    groupId.value = route.query.group || ''
    const [contentData, navData, allPages] = await Promise.all([
      knowledgeApi.getPageContent(pageId.value),
      knowledgeApi.getNav(),
      (!tabId.value || !groupId.value) ? knowledgeApi.getAllPages() : null
    ])
    nav.value = navData

    if (!tabId.value || !groupId.value) {
      const found = allPages?.find((page) => page.pageId === pageId.value)
      if (found) {
        tabId.value = tabId.value || found.tabId
        groupId.value = groupId.value || found.groupId
      }
    }

    if (groupId.value) {
      const pages = await knowledgeApi.getPages(groupId.value)
      const page = pages.find((item) => item.id === pageId.value)
      pageTitle.value = page?.title || '页面'
    }
    contentHtml.value = contentData.content || '<p>暂无内容</p>'
    pageSummary.value = contentData.summary || ''
    pageCover.value = contentData.cover || ''
    pageTags.value = contentData.tags || []
    dropCap.value = contentData.dropCap !== false
    paragraphIndent.value = contentData.paragraphIndent !== false
    pageStatus.value = contentData.status || 'draft'
  } finally {
    loading.value = false
  }
}

async function handleContentClick(event) {
  await navigateInternalPageLink(event, router, 'readonly')
}

onMounted(loadData)
watch(() => route.fullPath, () => {
  loadData()
})
</script>
