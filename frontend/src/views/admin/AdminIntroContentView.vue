<template>
  <Breadcrumb :items="breadcrumbItems" />
  <div class="page-meta">
    <h1>{{ pageTitle }}</h1>
    <div v-if="!editing" class="page-actions">
      <RouterLink v-if="isPending" class="pending-pill" :to="{ name: 'admin-versions' }">
        <AppIcon name="commit" />待审批
      </RouterLink>
      <label class="page-option">
        <input v-model="dropCap" type="checkbox">
        <span>首字下沉</span>
      </label>
      <label class="page-option">
        <input v-model="paragraphIndent" type="checkbox">
        <span>段首缩进</span>
      </label>
      <button class="btn btn-sm" type="button" @click="enterEditMode">编辑介绍页</button>
    </div>
  </div>

  <article
    v-if="!editing"
    class="page-content"
    :class="{ 'has-drop-cap': dropCap, 'has-paragraph-indent': paragraphIndent }"
    v-html="contentHtml"
    @click="handleContentClick"
  ></article>
  <RichTextEditor
    v-else
    :model-value="contentHtml"
    :markdown-value="contentMarkdown"
    @save="saveContent"
    @cancel="cancelEdit"
  />
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Breadcrumb from '../../components/Breadcrumb.vue'
import RichTextEditor from '../../components/RichTextEditor.vue'
import AppIcon from '../../components/AppIcon.vue'
import { knowledgeApi } from '../../api/knowledge'
import { INTRO_PAGE_ID } from '../../constants/pages'
import { useKnowledgeStore } from '../../stores/knowledge'
import { useUiStore } from '../../stores/ui'
import { useVersionStore } from '../../stores/versions'
import { navigateInternalPageLink } from '../../utils/internalLinks'

const router = useRouter()
const store = useKnowledgeStore()
const ui = useUiStore()
const versions = useVersionStore()
const contentHtml = ref('<p>加载中...</p>')
const contentMarkdown = ref('')
const pageTitle = ref('知识库')
const dropCap = ref(true)
const paragraphIndent = ref(true)
const editing = ref(false)
const loadingPage = ref(false)
const revertingTypography = ref(false)

const isPending = computed(() => versions.isPagePending(INTRO_PAGE_ID))

const breadcrumbItems = computed(() => [
  { label: '首页', to: '/' },
  { label: pageTitle.value }
])

async function loadData() {
  loadingPage.value = true
  try {
    const [contentData, siteData] = await Promise.all([
      knowledgeApi.getPageContent(INTRO_PAGE_ID),
      knowledgeApi.getSiteTitle()
    ])
    pageTitle.value = siteData.title || '知识库'
    contentHtml.value = contentData.content || '<p>暂无介绍页内容</p>'
    contentMarkdown.value = contentData.markdown || ''
    dropCap.value = contentData.dropCap !== false
    paragraphIndent.value = contentData.paragraphIndent !== false
    await store.loadShellData()
  } finally {
    loadingPage.value = false
  }
}

function enterEditMode() {
  editing.value = true
}

function cancelEdit() {
  editing.value = false
}

function typographyOptions() {
  return {
    dropCap: dropCap.value,
    paragraphIndent: paragraphIndent.value
  }
}

async function saveContent(payload) {
  const html = typeof payload === 'string' ? payload : payload.html
  const markdown = typeof payload === 'string' ? contentMarkdown.value : payload.markdown
  try {
    await knowledgeApi.updatePageContent(INTRO_PAGE_ID, html, { ...typographyOptions(), markdown })
    contentHtml.value = html
    contentMarkdown.value = markdown
    editing.value = false
    ui.toast('已保存到草稿，待审批后发布')
  } catch (error) {
    ui.toast(`保存失败：${error.message}`)
  }
}

watch([dropCap, paragraphIndent], async ([enabledDropCap, enabledIndent], [previousDropCap, previousIndent]) => {
  if (previousDropCap === undefined || editing.value || loadingPage.value || revertingTypography.value) return
  try {
    await knowledgeApi.updatePageContent(INTRO_PAGE_ID, contentHtml.value, { ...typographyOptions(), markdown: contentMarkdown.value })
    const messages = []
    if (enabledDropCap !== previousDropCap) messages.push(enabledDropCap ? '首字下沉已开启' : '首字下沉已关闭')
    if (enabledIndent !== previousIndent) messages.push(enabledIndent ? '段首缩进已开启' : '段首缩进已关闭')
    ui.toast(`排版已保存到草稿：${messages.join('；')}，待审批后发布`)
  } catch (error) {
    revertingTypography.value = true
    dropCap.value = previousDropCap
    paragraphIndent.value = previousIndent
    await Promise.resolve()
    revertingTypography.value = false
    ui.toast(`保存失败：${error.message}`)
  }
})

async function handleContentClick(event) {
  await navigateInternalPageLink(event, router, 'admin')
}

onMounted(loadData)
</script>
