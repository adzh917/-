<template>
  <div v-if="page" class="workspace-modal" @click.self="close">
    <form class="workspace-dialog" role="dialog" aria-modal="true" aria-labelledby="entry-metadata-title" @submit.prevent="save">
      <div class="dialog-heading"><div><span class="eyebrow">ENTRY PROFILE</span><h2 id="entry-metadata-title">补充条目资料</h2></div><button class="icon-btn" type="button" aria-label="关闭" :disabled="busy || uploading" @click="close"><AppIcon name="close" /></button></div>
      <p class="field-hint entry-metadata-title">{{ page.title }}</p>
      <label class="form-field">摘要<textarea v-model="summary" rows="4" maxlength="2000" placeholder="用一两句话说明这个条目"></textarea></label>
      <label class="form-field">标签<span class="field-hint">用逗号分隔，例如：地点，设定，待完善</span><input v-model="tagsText" maxlength="600" placeholder="输入标签"></label>
      <div class="form-field"><span>条目封面</span><ImageUpload v-model="cover" :data-group-id="store.activeDataGroupId" :disabled="busy" label="上传封面" @busy="uploading = $event" /></div>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <div class="dialog-footer"><button class="btn" type="button" :disabled="busy || uploading" @click="close">取消</button><button class="btn btn-primary" :disabled="busy || uploading">{{ busy ? '保存中…' : '保存资料' }}</button></div>
    </form>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { knowledgeApi } from '../api/knowledge'
import { useKnowledgeStore } from '../stores/knowledge'
import AppIcon from './AppIcon.vue'
import ImageUpload from './ImageUpload.vue'
const props = defineProps({ page: { type: Object, default: null } })
const emit = defineEmits(['close', 'saved'])
const store = useKnowledgeStore()
const summary = ref('')
const tagsText = ref('')
const cover = ref('')
const busy = ref(false)
const uploading = ref(false)
watch(cover, () => { error.value = '' })
const error = ref('')
watch(() => props.page, (page) => {
  summary.value = page?.summary || ''
  tagsText.value = (page?.tags || []).join('，')
  cover.value = page?.cover || ''
  error.value = ''
}, { immediate: true })
function close() { if (!busy.value && !uploading.value) emit('close') }
async function save() {
  if (busy.value || uploading.value) return
  busy.value = true
  try {
    const tags = tagsText.value.split(/[，,]/).map((tag) => tag.trim()).filter(Boolean)
    await knowledgeApi.updatePageMeta(props.page.groupId, props.page.pageId || props.page.id, { summary: summary.value, tags, cover: cover.value })
    emit('saved')
    emit('close')
  } catch (failure) { error.value = failure.message } finally { busy.value = false }
}
</script>
