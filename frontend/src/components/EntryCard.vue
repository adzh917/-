<template>
  <article class="knowledge-card">
    <RouterLink v-if="page.cover" :to="destination" class="entry-cover" tabindex="-1" aria-hidden="true"><img :src="page.cover" alt="" loading="lazy"></RouterLink>
    <div class="knowledge-card-body">
      <div class="entry-card-heading"><span class="entry-status" :class="`status-${page.status || 'draft'}`">{{ statusLabel }}</span><details v-if="!readonly" class="card-menu"><summary aria-label="条目操作" title="条目操作">•••</summary><div class="card-menu-panel">
        <label>条目标记<select :value="page.status || 'draft'" :disabled="busy" aria-label="条目标记" @change="changeStatus($event.target.value)"><option v-for="option in PAGE_STATUS_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
        <div class="inline-actions"><button class="icon-btn" type="button" :disabled="busy || page.status === 'final'" title="编辑条目资料" aria-label="编辑条目资料" @click="metadataOpen = true"><AppIcon name="image" /></button><button class="icon-btn" type="button" :disabled="busy || page.status === 'final'" title="重命名条目" aria-label="重命名条目" @click="rename"><AppIcon name="edit" /></button><button v-if="sortable" class="icon-btn" type="button" title="上移条目" aria-label="上移条目" :disabled="busy || first || ordering" @click="$emit('move', -1)"><AppIcon name="up" /></button><button v-if="sortable" class="icon-btn" type="button" title="下移条目" aria-label="下移条目" :disabled="busy || last || ordering" @click="$emit('move', 1)"><AppIcon name="down" /></button><button class="icon-btn danger" type="button" :disabled="busy" title="删除条目" aria-label="删除条目" @click="remove"><AppIcon name="trash" /></button></div>
      </div></details></div>
      <RouterLink :to="destination" class="entry-card-link"><h3>{{ page.title }}</h3><p>{{ page.summary || '尚未添加摘要，打开条目阅读全文。' }}</p></RouterLink>
      <div v-if="page.tags?.length" class="tag-list"><span v-for="tag in page.tags" :key="tag" class="tag">{{ tag }}</span></div>
      <div class="entry-card-footer"><span>{{ showLocation ? [page.tabName, page.groupName].filter(Boolean).join(' / ') : '知识条目' }}</span><time v-if="page.updatedAt" :datetime="page.updatedAt">{{ new Date(page.updatedAt).toLocaleDateString('zh-CN') }}</time></div>
    </div>
    <Teleport to="body">
      <EntryMetadataDialog v-if="!readonly && metadataOpen" :page="metadataPage" @close="metadataOpen = false" @saved="emit('changed')" />
    </Teleport>
  </article>
</template>

<script setup>
import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import EntryMetadataDialog from './EntryMetadataDialog.vue'
import { knowledgeApi } from '../api/knowledge'
import { useUiStore } from '../stores/ui'
import { PAGE_STATUS_OPTIONS } from '../constants/pageStatus'
const props = defineProps({ page: { type: Object, required: true }, readonly: Boolean, showLocation: Boolean, sortable: Boolean, first: Boolean, last: Boolean, ordering: Boolean })
const emit = defineEmits(['changed', 'move'])
const ui = useUiStore()
const busy = ref(false)
const metadataOpen = ref(false)
const metadataPage = computed(() => ({ ...props.page, groupId: props.page.groupId, pageId: props.page.pageId || props.page.id }))
const destination = computed(() => ({ name: `${props.readonly ? 'readonly' : 'admin'}-content`, params: { pageId: props.page.pageId || props.page.id }, query: { tab: props.page.tabId, group: props.page.groupId } }))
const statusLabel = computed(() => PAGE_STATUS_OPTIONS.find((option) => option.value === (props.page.status || 'draft'))?.label || '未定稿')
async function execute(action) {
  if (busy.value) return
  busy.value = true
  try { await action(); emit('changed') } catch (failure) { ui.toast(failure.message) } finally { busy.value = false }
}
async function rename() {
  const title = await ui.prompt({ title: '重命名条目', defaultValue: props.page.title, placeholder: '输入条目标题' })
  if (title?.trim()) await execute(() => knowledgeApi.renamePage(props.page.groupId, props.page.pageId || props.page.id, title.trim()))
}
async function remove() {
  if (await ui.confirm({ title: '删除条目', message: `「${props.page.title}」将从当前草稿移除；批准后才会从只读端移除，历史提交里仍可找回。`, confirmText: '从草稿删除' })) await execute(() => knowledgeApi.deletePage(props.page.groupId, props.page.pageId || props.page.id))
}
async function changeStatus(status) { await execute(() => knowledgeApi.updatePageStatus(props.page.groupId, props.page.pageId || props.page.id, status)) }
</script>
