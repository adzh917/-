<template>
  <section class="intro-section">
    <div
      ref="introRef"
      class="intro-text"
      :contenteditable="introEditing"
      v-html="introHtml"
    ></div>
    <div v-if="!introEditing" class="intro-edit-bar">
      <button
        class="btn btn-sm intro-action-btn"
        type="button"
        @click="editIntro"
      >
        ✎ 编辑首页介绍
      </button>
      <RouterLink
        class="btn btn-sm intro-action-btn intro-page-link"
        :to="{ name: 'admin-intro' }"
      >
        编辑介绍页
      </RouterLink>
    </div>
    <div v-else class="intro-actions intro-edit-bar">
      <button class="btn btn-sm" type="button" @click="cancelIntro">取消</button>
      <button class="btn btn-sm btn-primary" type="button" @click="saveIntro">保存介绍</button>
    </div>
  </section>

  <section class="site-options">
    <h2 class="section-title">只读端外观</h2>
    <label class="page-option">
      <input v-model="useSpecialLogo" type="checkbox">
      <span>使用特殊 logo</span>
    </label>
  </section>

  <h2 class="section-title">项目</h2>

  <div class="tab-grid">
    <RouterLink
      v-for="(tab, index) in store.nav"
      :key="tab.id"
      class="tab-card"
      :to="{ name: 'admin-section', params: { tabId: tab.id } }"
    >
      <span class="tab-card-name">{{ tab.name }}</span>
      <div class="tab-card-actions" @click.prevent.stop>
        <div class="order-controls" aria-label="项目排序">
          <button
            class="btn btn-sm order-btn"
            type="button"
            title="上移项目"
            aria-label="上移项目"
            :disabled="tabOrderBusy || index === 0"
            @click="moveTab(index, -1)"
          >↑</button>
          <button
            class="btn btn-sm order-btn"
            type="button"
            title="下移项目"
            aria-label="下移项目"
            :disabled="tabOrderBusy || index === store.nav.length - 1"
            @click="moveTab(index, 1)"
          >↓</button>
        </div>
        <button class="btn btn-sm rename-tab-btn" type="button" title="重命名" @click="renameTab(tab)">✎</button>
        <button class="btn btn-sm btn-danger del-btn" type="button" title="删除项目" @click="deleteTab(tab)">×</button>
      </div>
    </RouterLink>
    <button class="tab-card add-card" type="button" @click="addTab">+ 新建项目</button>
  </div>
</template>

<script setup>
import { nextTick, onMounted, ref, watch } from 'vue'
import { knowledgeApi } from '../../api/knowledge'
import { useKnowledgeStore } from '../../stores/knowledge'
import { useUiStore } from '../../stores/ui'
import { generateId } from '../../utils/id'
import { moveItem } from '../../utils/reorder'

const store = useKnowledgeStore()
const ui = useUiStore()
const introHtml = ref('<p>加载中...</p>')
const introRef = ref(null)
const introEditing = ref(false)
const useSpecialLogo = ref(false)
const loadingAppearance = ref(false)
const revertingAppearance = ref(false)
const tabOrderBusy = ref(false)
let originalIntroHtml = ''

onMounted(async () => {
  loadingAppearance.value = true
  const [data, appearance] = await Promise.all([
    knowledgeApi.getIntro(),
    knowledgeApi.getSiteAppearance()
  ])
  originalIntroHtml = data.content || '<p>欢迎来到知识库。</p>'
  introHtml.value = originalIntroHtml
  useSpecialLogo.value = appearance.useSpecialLogo === true
  loadingAppearance.value = false
})

async function editIntro() {
  introEditing.value = true
  await nextTick()
  introRef.value?.focus()
}

function cancelIntro() {
  introHtml.value = originalIntroHtml
  introEditing.value = false
}

async function saveIntro() {
  const content = introRef.value?.innerHTML || ''
  try {
    await knowledgeApi.updateIntro(content)
    originalIntroHtml = content
    introHtml.value = content
    introEditing.value = false
    ui.toast('介绍已保存')
  } catch (error) {
    ui.toast(`保存失败：${error.message}`)
  }
}

watch(useSpecialLogo, async (enabled, previous) => {
  if (previous === undefined || loadingAppearance.value || revertingAppearance.value) return
  try {
    await knowledgeApi.updateSiteAppearance({ useSpecialLogo: enabled })
    ui.toast(enabled ? '只读端已使用特殊 logo' : '只读端已使用默认书本 logo')
  } catch (error) {
    revertingAppearance.value = true
    useSpecialLogo.value = previous
    await Promise.resolve()
    revertingAppearance.value = false
    ui.toast(`保存失败：${error.message}`)
  }
})

async function addTab() {
  const name = await ui.prompt({ title: '新建项目', placeholder: '输入项目名称' })
  if (!name) return
  try {
    await knowledgeApi.createTab({ id: generateId(), name })
    await store.refreshNav()
    ui.toast(`项目「${name}」已创建`)
  } catch (error) {
    ui.toast(`创建失败：${error.message}`)
  }
}

async function renameTab(tab) {
  const name = await ui.prompt({ title: '重命名项目', placeholder: '输入新名称', defaultValue: tab.name })
  if (!name) return
  try {
    await knowledgeApi.renameTab(tab.id, name)
    await store.refreshNav()
    ui.toast('项目已重命名')
  } catch (error) {
    ui.toast(`重命名失败：${error.message}`)
  }
}

async function moveTab(index, offset) {
  if (tabOrderBusy.value) return
  const reordered = moveItem(store.nav, index, offset)
  if (reordered === store.nav) return

  tabOrderBusy.value = true
  try {
    await knowledgeApi.reorderTabs(reordered.map((tab) => tab.id))
    store.nav = reordered
  } catch (error) {
    ui.toast(`排序失败：${error.message}`)
  } finally {
    tabOrderBusy.value = false
  }
}

async function deleteTab(tab) {
  const ok = await ui.confirm({
    title: '删除项目',
    message: `确定要删除项目「${tab.name}」吗？\n项目下的所有组别和页面将被永久删除。`
  })
  if (!ok) return
  try {
    await knowledgeApi.deleteTab(tab.id)
    await store.refreshNav()
    ui.toast('项目已删除')
  } catch (error) {
    ui.toast(`删除失败：${error.message}`)
  }
}
</script>
