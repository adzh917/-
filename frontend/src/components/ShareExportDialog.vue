<template>
  <Teleport to="body">
  <div v-if="open" class="share-export-overlay" @click.self="close">
    <form class="share-export-dialog" role="dialog" aria-modal="true" aria-labelledby="share-export-title" @submit.prevent="exportShare">
      <div class="share-export-head">
        <div>
          <h2 id="share-export-title">导出分享阅读</h2>
          <p>导出的是可直接打开的静态页面，不依赖知识库服务继续运行。</p>
        </div>
        <button class="btn btn-sm" type="button" :disabled="exporting" aria-label="关闭导出窗口" @click="close">×</button>
      </div>

      <label class="share-export-field">
        <span>数据组（整组导出，自动排除私密条目）</span>
        <select v-model="dataGroupId" :disabled="exporting || loading">
          <option v-for="group in dataGroups" :key="group.id" :value="group.id">{{ group.name }}</option>
        </select>
      </label>
      <label class="share-export-field">
        <span>导出文件夹</span>
        <input
          v-model="outputDir"
          ref="pathInput"
          :disabled="exporting"
          type="text"
          placeholder="留空则使用项目目录下的 shared-exports"
          autocomplete="off"
          spellcheck="false"
        >
      </label>
      <p class="share-export-hint">填写运行知识库的电脑上的绝对路径，例如 <code>D:\Exports\分享阅读</code>，或留空使用默认目录。新目录会自动创建，非空目录不会覆盖。请分享整个文件夹，双击其中的 index.html 即可阅读；生成时需要运行知识库，阅读时不需要。</p>

      <div v-if="result" class="share-export-result">
        <strong>导出完成</strong>
        <span>已生成 {{ result.fileCount }} 个静态 HTML 页面。</span>
        <span>数据组：{{ result.dataGroup.name }}</span>
        <code>{{ result.indexPath }}</code>
        <span v-for="warning in result.warnings" :key="warning">{{ warning }}</span>
        <button class="btn btn-sm" type="button" @click="copyIndexPath">复制 index.html 路径</button>
      </div>
      <p v-if="errorMessage" class="share-export-error">{{ errorMessage }}</p>

      <div class="modal-actions">
        <button class="btn btn-sm" type="button" :disabled="exporting" @click="close">关闭</button>
        <button class="btn btn-sm btn-primary" type="submit" :disabled="exporting || loading || !dataGroupId">
          {{ exporting ? '导出中…' : '生成静态页面' }}
        </button>
      </div>
    </form>
  </div>
  </Teleport>
</template>

<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { knowledgeApi } from '../api/knowledge'
import { useUiStore } from '../stores/ui'
import { getActiveDataGroupId } from '../utils/dataGroups'

const props = defineProps({
  open: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close'])

const ui = useUiStore()
const outputDir = ref('')
const exporting = ref(false)
const result = ref(null)
const errorMessage = ref('')
const dataGroups = ref([])
const dataGroupId = ref('')
const loading = ref(false)
const pathInput = ref(null)

function close() {
  if (!exporting.value) emit('close')
}

function handleKeydown(event) {
  if (event.key === 'Escape') close()
}

async function exportShare() {
  if (exporting.value) return
  exporting.value = true
  errorMessage.value = ''
  result.value = null
  try {
    result.value = await knowledgeApi.createShareExport({ outputDir: outputDir.value.trim() }, dataGroupId.value)
    ui.toast(`已生成 ${result.value.fileCount} 个静态页面，可直接打开 index.html`)
  } catch (error) {
    errorMessage.value = error.message
    ui.toast(`分享导出失败：${error.message}`)
  } finally {
    exporting.value = false
  }
}

async function copyIndexPath() {
  if (!result.value?.indexPath) return
  try {
    await navigator.clipboard.writeText(result.value.indexPath)
    ui.toast('index.html 路径已复制')
  } catch {
    ui.toast('无法访问剪贴板，请手动复制路径')
  }
}

watch(() => props.open, async (open) => {
  document.removeEventListener('keydown', handleKeydown)
  if (!open) return
  document.addEventListener('keydown', handleKeydown)
  result.value = null
  errorMessage.value = ''
  loading.value = true
  try {
    const data = await knowledgeApi.getDataGroups()
    dataGroups.value = data.groups || []
    const active = getActiveDataGroupId('admin')
    dataGroupId.value = dataGroups.value.some((group) => group.id === active) ? active : data.defaultId
    await nextTick()
    pathInput.value?.focus()
  } catch (error) {
    errorMessage.value = error.message
  } finally {
    loading.value = false
  }
})
onBeforeUnmount(() => document.removeEventListener('keydown', handleKeydown))
</script>
