<template>
  <div v-if="group" class="workspace-modal" @click.self="close" @keydown.esc="close">
    <form class="workspace-dialog" role="dialog" aria-modal="true" aria-labelledby="collection-settings-title" @submit.prevent="save">
      <div class="dialog-heading"><h2 id="collection-settings-title">数据组设置</h2><button class="icon-btn" type="button" aria-label="关闭设置" :disabled="busy || uploading" @click="close"><AppIcon name="close" /></button></div>
      <label class="form-field">名称<input v-model="name" required maxlength="120" autofocus></label>
      <label class="form-field">简介<textarea v-model="description" rows="3" maxlength="2000" placeholder="数据组简介"></textarea></label>
      <div class="form-field"><span>数据组封面</span><ImageUpload v-model="cover" :data-group-id="group.id" :disabled="busy" label="上传封面" @busy="uploading = $event" /></div>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <div class="dialog-footer"><button class="btn" type="button" :disabled="busy || uploading" @click="close">取消</button><button class="btn btn-primary" :disabled="busy || uploading || !name.trim()">{{ busy ? '保存中…' : '保存设置' }}</button></div>
    </form>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { knowledgeApi } from '../api/knowledge'
import { useUiStore } from '../stores/ui'
import AppIcon from './AppIcon.vue'
import ImageUpload from './ImageUpload.vue'
const props = defineProps({ group: { type: Object, default: null } })
const emit = defineEmits(['close', 'saved'])
const ui = useUiStore()
const name = ref('')
const description = ref('')
const cover = ref('')
const error = ref('')
const busy = ref(false)
const uploading = ref(false)
watch(cover, () => { error.value = '' })
watch(() => props.group, (group) => {
  name.value = group?.name || ''
  description.value = group?.description || ''
  cover.value = group?.cover || ''
  error.value = ''
}, { immediate: true })
function close() { if (!busy.value && !uploading.value) emit('close') }
async function save() {
  if (busy.value || uploading.value) return
  busy.value = true
  try {
    const result = await knowledgeApi.updateDataGroup(props.group.id, { name: name.value, description: description.value, cover: cover.value })
    ui.toast('数据组设置已保存到草稿，待审批后发布')
    emit('saved', result.group)
    emit('close')
  } catch (failure) { error.value = failure.message } finally { busy.value = false }
}
</script>
