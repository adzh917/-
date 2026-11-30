<template>
  <Breadcrumb :items="breadcrumbItems" />
  <div class="page-meta">
    <div class="page-heading-copy"><span class="eyebrow">{{ currentTab?.name || '条目' }}</span><h1>{{ pageTitle }}</h1><p v-if="pageSummary" class="page-summary">{{ pageSummary }}</p><div v-if="pageTags.length" class="tag-list"><span v-for="tag in pageTags" :key="tag" class="tag">{{ tag }}</span></div></div>
    <div v-if="!editing" class="page-actions">
      <RouterLink v-if="isPending" class="pending-pill" :to="{ name: 'admin-versions' }">
        <AppIcon name="commit" />待审批
      </RouterLink>
      <label class="page-option page-status-option">
        <span>标记</span>
        <select v-model="pageStatus" :disabled="statusChanging" @change="changePageStatus">
          <option v-for="option in PAGE_STATUS_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>
      <template v-if="pageStatus !== 'final'">
        <label class="page-option">
          <input v-model="dropCap" type="checkbox">
          <span>首字下沉</span>
        </label>
        <label class="page-option">
          <input v-model="paragraphIndent" type="checkbox">
          <span>段首缩进</span>
        </label>
        <button class="btn btn-sm" type="button" title="重命名此页面" @click="renameCurrentPage">重命名</button>
        <button class="btn btn-sm" type="button" title="编辑条目资料" @click="metadataOpen = true">资料</button>
        <button class="btn btn-sm" type="button" title="编辑正文" @click="enterEditMode">编辑</button>
      </template>
      <span v-else class="page-lock-badge">定稿保护</span>
    </div>
  </div>

  <div v-if="pageCover" class="page-reference-image"><img :src="pageCover" alt="条目封面"></div>

  <p v-if="!editing && pageStatus === 'final'" class="page-protection-note">此条目已定稿，正文编辑已锁定。将标记改为“未定稿”后才能继续编辑。</p>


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
  <EntryMetadataDialog
    v-if="metadataOpen"
    :page="{ id: pageId, pageId, groupId: resolvedGroupId, title: pageTitle, summary: pageSummary, cover: pageCover, tags: pageTags }"
    @close="metadataOpen = false"
    @saved="metadataOpen = false; loadData()"
  />
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Breadcrumb from '../../components/Breadcrumb.vue'
import RichTextEditor from '../../components/RichTextEditor.vue'
import EntryMetadataDialog from '../../components/EntryMetadataDialog.vue'
import AppIcon from '../../components/AppIcon.vue'
import { knowledgeApi } from '../../api/knowledge'
import { useKnowledgeStore } from '../../stores/knowledge'
import { useUiStore } from '../../stores/ui'
import { useVersionStore } from '../../stores/versions'
import { navigateInternalPageLink } from '../../utils/internalLinks'
import { PAGE_STATUS_OPTIONS, normalizePageStatus } from '../../constants/pageStatus'

const route = useRoute()
const router = useRouter()
const store = useKnowledgeStore()
const ui = useUiStore()
const versions = useVersionStore()
const contentHtml = ref('<p>加载中...</p>')
const contentMarkdown = ref('')
const pageSummary = ref('')
const pageCover = ref('')
const pageTags = ref([])
const metadataOpen = ref(false)
const pageTitle = ref('页面')
const dropCap = ref(true)
const paragraphIndent = ref(true)
const pageStatus = ref('draft')
const editing = ref(false)
const loadingPage = ref(false)
const statusChanging = ref(false)
const revertingTypography = ref(false)
const resolvedGroupId = ref('')
const resolvedTabId = ref('')
const pageId = computed(() => route.params.pageId)
const isPending = computed(() => versions.isPagePending(pageId.value))
const tabId = computed(() => route.query.tab)
const groupId = computed(() => route.query.group)
const currentTab = computed(() => store.nav.find((tab) => tab.id === (resolvedTabId.value || tabId.value)))
const breadcrumbItems = computed(() => [
  { label: '首页', to: '/' },
  ...(currentTab.value ? [{ label: currentTab.value.name, to: { name: 'admin-section', params: { tabId: currentTab.value.id } } }] : []),
  { label: pageTitle.value }
])

async function loadData() {
  loadingPage.value = true
  try {
    await store.refreshNav()
    const contentData = await knowledgeApi.getPageContent(pageId.value)
    contentHtml.value = contentData.content || '<p>暂无内容</p>'
    contentMarkdown.value = contentData.markdown || ''
    pageSummary.value = contentData.summary || ''
    pageCover.value = contentData.cover || ''
    pageTags.value = contentData.tags || []
    dropCap.value = contentData.dropCap !== false
    paragraphIndent.value = contentData.paragraphIndent !== false
    pageStatus.value = normalizePageStatus(contentData.status)

    resolvedGroupId.value = groupId.value || ''
    resolvedTabId.value = tabId.value || ''
    if (!resolvedGroupId.value || !resolvedTabId.value) {
      const allPages = await knowledgeApi.getAllPages()
      const found = allPages.find((page) => page.pageId === pageId.value)
      if (found) {
        resolvedGroupId.value = found.groupId
        resolvedTabId.value = found.tabId
      }
    }

    if (resolvedGroupId.value) {
      const pages = await knowledgeApi.getPages(resolvedGroupId.value)
      const page = pages.find((item) => item.id === pageId.value)
      pageTitle.value = page?.title || '页面'
    }

  } finally {
    loadingPage.value = false
  }
}

function enterEditMode() {
  if (pageStatus.value === 'final') {
    ui.toast('定稿条目受保护，请先改为未定稿')
    return
  }
  editing.value = true
}

async function changePageStatus() {
  if (!resolvedGroupId.value) return
  statusChanging.value = true
  try {
    await knowledgeApi.updatePageStatus(resolvedGroupId.value, pageId.value, pageStatus.value)
    ui.toast(`标记已保存到草稿（${PAGE_STATUS_OPTIONS.find((option) => option.value === pageStatus.value)?.label || pageStatus.value}），待审批后发布`)
  } catch (error) {
    ui.toast(`标记修改失败：${error.message}`)
    await loadData()
  } finally {
    statusChanging.value = false
  }
}

function cancelEdit() {
  editing.value = false
}

async function saveContent(payload) {
  const html = typeof payload === 'string' ? payload : payload.html
  const markdown = typeof payload === 'string' ? contentMarkdown.value : payload.markdown
  try {
    await knowledgeApi.updatePageContent(pageId.value, html, { ...typographyOptions(), markdown })
    contentHtml.value = html
    contentMarkdown.value = markdown
    editing.value = false
    ui.toast('已保存到草稿，待审批后发布')
  } catch (error) {
    ui.toast(`保存失败：${error.message}`)
  }
}

function typographyOptions() {
  return {
    dropCap: dropCap.value,
    paragraphIndent: paragraphIndent.value
  }
}

watch([dropCap, paragraphIndent], async ([enabledDropCap, enabledIndent], [previousDropCap, previousIndent]) => {
  if (previousDropCap === undefined || editing.value || loadingPage.value || revertingTypography.value) return
  try {
    await knowledgeApi.updatePageContent(pageId.value, contentHtml.value, { ...typographyOptions(), markdown: contentMarkdown.value })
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

async function renameCurrentPage() {
  if (!resolvedGroupId.value) {
    ui.toast('无法重命名：缺少组别信息')
    return
  }
  const title = await ui.prompt({ title: '重命名页面', placeholder: '输入新标题', defaultValue: pageTitle.value })
  if (!title) return
  try {
    await knowledgeApi.renamePage(resolvedGroupId.value, pageId.value, title)
    pageTitle.value = title
    ui.toast('新标题已保存到草稿，待审批后发布')
  } catch (error) {
    ui.toast(`重命名失败：${error.message}`)
  }
}


async function handleContentClick(event) {
  await navigateInternalPageLink(event, router, 'admin')
}

onMounted(loadData)
watch(pageId, () => {
  editing.value = false
  loadData()
})
</script>
