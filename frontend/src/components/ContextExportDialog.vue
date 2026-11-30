<template>
  <Teleport to="body">
    <div v-if="open" class="context-export-overlay" @click.self="close">
      <section class="context-export-dialog" role="dialog" aria-modal="true" aria-labelledby="context-export-title">
      <div class="context-export-head">
        <div>
          <h2 id="context-export-title">导出序列化上下文</h2>
          <p class="context-export-subtitle">选择当前数据组中要批量导出的条目。</p>
        </div>
        <button class="btn btn-icon" type="button" title="关闭" aria-label="关闭" @click="close">×</button>
      </div>

      <div v-if="loading" class="context-export-empty">正在读取数据组内容...</div>
      <div v-else-if="error" class="context-export-empty context-export-error">{{ error }}</div>
      <template v-else>
        <div class="context-export-toolbar">
          <label class="page-option">
            <input :checked="allSelected" type="checkbox" @change="toggleAll">
            <span>全选</span>
          </label>
          <button class="btn btn-sm" type="button" @click="clearSelection">清空</button>
          <span class="context-export-count">已选 {{ selectedIds.length }} / {{ documents.length }} 条</span>
        </div>

        <div class="context-export-tree">
          <div v-for="tab in tree" :key="tab.id" class="context-export-tab">
            <label class="context-export-node context-export-tab-node">
              <input
                type="checkbox"
                :checked="tabSelected(tab)"
                :indeterminate="tabIndeterminate(tab)"
                @change="toggleIds(tab.pages, $event.target.checked)"
              >
              <strong>{{ tab.name }}</strong>
            </label>
            <div v-for="group in tab.groups" :key="group.id" class="context-export-group">
              <label class="context-export-node">
                <input
                  type="checkbox"
                  :checked="groupSelected(group)"
                  :indeterminate="groupIndeterminate(group)"
                  @change="toggleIds(group.pages, $event.target.checked)"
                >
                <span>{{ group.name }}</span>
              </label>
              <label v-for="page in group.pages" :key="page.pageId" class="context-export-node context-export-page">
                <input v-model="selectedIds" type="checkbox" :value="page.pageId">
                <span>{{ page.pageTitle }}</span>
              </label>
            </div>
          </div>
          <div v-if="documents.length === 0" class="context-export-empty">当前数据组还没有可导出的条目。</div>
        </div>

        <label class="page-option context-export-intro">
          <input v-model="includeIntro" type="checkbox">
          <span>包含全局介绍</span>
        </label>

        <div class="context-export-footer">
          <span class="context-export-hint">导出内容将按来源顺序保存为纯文本。</span>
          <div class="modal-actions">
            <button class="btn btn-sm" type="button" @click="close">取消</button>
            <button class="btn btn-sm btn-primary" type="button" :disabled="exporting || selectedIds.length === 0" @click="exportText">
              {{ exporting ? '正在导出...' : '下载 TXT' }}
            </button>
          </div>
        </div>
      </template>
      </section>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { knowledgeApi } from '../api/knowledge'
import { useUiStore } from '../stores/ui'

const props = defineProps({ open: Boolean })
const emit = defineEmits(['close'])
const ui = useUiStore()
const loading = ref(false)
const exporting = ref(false)
const error = ref('')
const documents = ref([])
const selectedIds = ref([])
const includeIntro = ref(true)

const tree = computed(() => {
  const tabs = new Map()
  for (const doc of documents.value) {
    if (!tabs.has(doc.tabId)) tabs.set(doc.tabId, { id: doc.tabId, name: doc.tabName, pages: [], groups: [] })
    const tab = tabs.get(doc.tabId)
    tab.pages.push(doc)
    let group = tab.groups.find((item) => item.id === doc.groupId)
    if (!group) {
      group = { id: doc.groupId, name: doc.groupName, pages: [] }
      tab.groups.push(group)
    }
    group.pages.push(doc)
  }
  return [...tabs.values()]
})

const allSelected = computed(() => documents.value.length > 0 && selectedIds.value.length === documents.value.length)

function idsFor(items) { return items.map((item) => item.pageId) }
function tabSelected(tab) { return tab.pages.length > 0 && tab.pages.every((item) => selectedIds.value.includes(item.pageId)) }
function tabIndeterminate(tab) { return !tabSelected(tab) && tab.pages.some((item) => selectedIds.value.includes(item.pageId)) }
function groupSelected(group) { return group.pages.length > 0 && group.pages.every((item) => selectedIds.value.includes(item.pageId)) }
function groupIndeterminate(group) { return !groupSelected(group) && group.pages.some((item) => selectedIds.value.includes(item.pageId)) }

function toggleIds(items, enabled) {
  const ids = idsFor(items)
  selectedIds.value = enabled
    ? [...new Set([...selectedIds.value, ...ids])]
    : selectedIds.value.filter((id) => !ids.includes(id))
}

function toggleAll() {
  selectedIds.value = allSelected.value ? [] : idsFor(documents.value)
}

function clearSelection() { selectedIds.value = [] }
function close() { if (!exporting.value) emit('close') }

async function load() {
  loading.value = true
  error.value = ''
  try {
    const snapshot = await knowledgeApi.getContextSnapshot()
    documents.value = snapshot.documents || []
    selectedIds.value = idsFor(documents.value)
  } catch (err) {
    error.value = err.message || '读取失败'
  } finally {
    loading.value = false
  }
}

async function exportText() {
  exporting.value = true
  try {
    const result = await knowledgeApi.exportContext({
      scope: 'selected',
      scopeIds: selectedIds.value,
      includeIntro: includeIntro.value,
      contentMode: 'full',
      sortMode: 'source',
      topK: selectedIds.value.length
    })
    const url = URL.createObjectURL(result.blob)
    const link = document.createElement('a')
    link.href = url
    link.download = result.filename || 'knowledge-context.txt'
    link.click()
    URL.revokeObjectURL(url)
    ui.toast(`已导出 ${selectedIds.value.length} 条上下文`)
    close()
  } catch (err) {
    ui.toast(`导出失败：${err.message}`)
  } finally {
    exporting.value = false
  }
}

watch(() => props.open, (open) => { if (open) load() })
</script>
