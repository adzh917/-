<template>
  <ReadonlyLoader :show="showLoader" />
  <div v-if="ready" class="container">
    <div class="breadcrumb">
      <RouterLink :to="{ name: 'readonly-home' }">首页</RouterLink>
      <span class="sep">/</span>
      <strong>{{ pageTitle }}</strong>
    </div>
    <h1 class="page-title">{{ pageTitle }}</h1>
    <div
      class="page-content intro-reveal"
      :class="{ 'has-drop-cap': dropCap, 'has-paragraph-indent': paragraphIndent }"
      v-html="contentHtml"
      @click="handleContentClick"
    ></div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import ReadonlyLoader from '../../components/ReadonlyLoader.vue'
import { knowledgeApi } from '../../api/knowledge'
import { useReadonlyLoadGate } from '../../composables/useReadonlyLoadGate'
import { INTRO_PAGE_ID } from '../../constants/pages'
import { navigateInternalPageLink } from '../../utils/internalLinks'

const router = useRouter()
const loading = ref(true)
const { ready, showLoader } = useReadonlyLoadGate(loading)
const pageTitle = ref('知识库')
const contentHtml = ref('<p>暂无介绍页内容</p>')
const dropCap = ref(true)
const paragraphIndent = ref(true)

async function loadData() {
  loading.value = true
  try {
    const [contentData, siteData] = await Promise.all([
      knowledgeApi.getPageContent(INTRO_PAGE_ID),
      knowledgeApi.getSiteTitle()
    ])
    pageTitle.value = siteData.title || '知识库'
    contentHtml.value = contentData.content || '<p>暂无介绍页内容</p>'
    dropCap.value = contentData.dropCap !== false
    paragraphIndent.value = contentData.paragraphIndent !== false
  } finally {
    loading.value = false
  }
}

async function handleContentClick(event) {
  await navigateInternalPageLink(event, router, 'readonly')
}

onMounted(loadData)
</script>
