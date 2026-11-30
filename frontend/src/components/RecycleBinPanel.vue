<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="open" class="recycle-bin-overlay" @click.self="$emit('close')">
        <section class="recycle-bin-dialog" role="dialog" aria-modal="true" aria-labelledby="recycle-bin-title">
          <div class="recycle-bin-header">
            <div>
              <h2 id="recycle-bin-title">回收站</h2>
              <p>已归档的数据组会出现在这里；恢复后回到首页。</p>
            </div>
            <button class="btn btn-sm" type="button" aria-label="关闭回收站" @click="$emit('close')">×</button>
          </div>

          <div v-if="loading" class="recycle-bin-empty">正在读取归档…</div>
          <div v-else-if="items.length === 0" class="recycle-bin-empty">还没有归档的数据组</div>
          <div v-else class="recycle-bin-list">
            <article v-for="item in items" :key="item.id" class="recycle-bin-item">
              <div class="recycle-bin-item-main">
                <strong>{{ item.dataGroupName }}</strong>
                <span>{{ formatDate(item.createdAt) }}</span>
              </div>
              <div class="recycle-bin-item-actions">
                <button class="btn btn-sm btn-primary" type="button" :disabled="busyId === item.id" @click="restore(item)">恢复数据组</button>
                <button class="btn btn-sm btn-danger" type="button" :disabled="busyId === item.id" @click="purge(item)">永久删除</button>
              </div>
            </article>
          </div>

          <div class="recycle-bin-footer">
            <span>{{ items.length }} 个数据组归档</span>
            <button class="btn btn-sm btn-danger" type="button" :disabled="loading || items.length === 0 || busyId === 'all'" @click="empty">清空回收站</button>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, watch } from 'vue'
import { knowledgeApi } from '../api/knowledge'
import { useUiStore } from '../stores/ui'
import { DATA_GROUP_CHANGED_EVENT } from '../utils/dataGroups'

const props = defineProps({
  open: {
    type: Boolean,
    default: false
  }
})

defineEmits(['close'])

const ui = useUiStore()
const loading = ref(false)
const items = ref([])
const busyId = ref('')

async function load() {
  loading.value = true
  try {
    const data = await knowledgeApi.getRecycleBin()
    items.value = (data.items || []).filter((item) => item.type === 'dataGroup')
  } catch (error) {
    ui.toast(`回收站读取失败：${error.message}`)
  } finally {
    loading.value = false
  }
}

function formatDate(value) {
  if (!value) return '未知时间'
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

async function restore(item) {
  busyId.value = item.id
  try {
    await knowledgeApi.restoreRecycleItem(item.id)
    window.dispatchEvent(new CustomEvent(DATA_GROUP_CHANGED_EVENT, {
      detail: { mode: 'admin', dataGroupId: item.dataGroupId, itemType: 'dataGroup' }
    }))
    ui.toast(`已恢复数据组：${item.dataGroupName}`)
    await load()
  } catch (error) {
    ui.toast(`恢复失败：${error.message}`)
  } finally {
    busyId.value = ''
  }
}

async function purge(item) {
  const ok = await ui.confirm({
    title: '永久删除数据组归档',
    message: `确定永久删除「${item.dataGroupName}」及其全部数据吗？此操作无法恢复。`,
    confirmText: '永久删除'
  })
  if (!ok) return
  busyId.value = item.id
  try {
    await knowledgeApi.purgeRecycleItem(item.id)
    ui.toast(`已永久删除：${item.dataGroupName}`)
    await load()
  } catch (error) {
    ui.toast(`清理失败：${error.message}`)
  } finally {
    busyId.value = ''
  }
}

async function empty() {
  const ok = await ui.confirm({
    title: '清空回收站',
    message: '确定永久删除全部数据组归档吗？此操作无法恢复。',
    confirmText: '清空并永久删除'
  })
  if (!ok) return
  busyId.value = 'all'
  try {
    await knowledgeApi.emptyRecycleBin()
    items.value = []
    ui.toast('数据组归档已清空')
  } catch (error) {
    ui.toast(`清空失败：${error.message}`)
  } finally {
    busyId.value = ''
  }
}

watch(() => props.open, (value) => {
  if (value) load()
})
</script>
