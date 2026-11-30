<template>
  <div class="image-upload">
    <img v-if="modelValue" :src="modelValue" alt="已选图片" class="image-upload-preview">
    <div class="inline-actions">
      <label class="btn btn-sm" :class="{ 'is-disabled': busy || disabled }">
        <AppIcon name="image" />{{ busy ? '上传中…' : modelValue ? '更换图片' : label }}
        <input class="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" :disabled="busy || disabled" @change="upload">
      </label>
      <button v-if="modelValue" class="btn btn-sm" type="button" :disabled="busy || disabled" @click="$emit('update:modelValue', '')">移除图片</button>
    </div>
    <p class="field-hint">PNG / JPG / WebP / GIF / AVIF，最大 5 MB。</p>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { knowledgeApi } from '../api/knowledge'
import AppIcon from './AppIcon.vue'
const props = defineProps({ modelValue: { type: String, default: '' }, dataGroupId: { type: String, default: '' }, label: { type: String, default: '上传图片' }, disabled: { type: Boolean, default: false } })
const emit = defineEmits(['update:modelValue', 'busy'])
const busy = ref(false)
const error = ref('')
async function upload(event) {
  if (props.disabled || busy.value) return
  const file = event.target.files?.[0]
  if (!file) return
  error.value = ''
  if (file.size > 5 * 1024 * 1024) {
    error.value = '图片不能超过 5 MB'
    event.target.value = ''
    return
  }
  busy.value = true
  emit('busy', true)
  try {
    const result = await knowledgeApi.uploadImage(file, props.dataGroupId)
    emit('update:modelValue', result.location)
  } catch (failure) {
    error.value = failure.message
  } finally {
    busy.value = false
    emit('busy', false)
    event.target.value = ''
  }
}
</script>
