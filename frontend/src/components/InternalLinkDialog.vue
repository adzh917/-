<template>
  <div v-if="open" class="modal-overlay" @click.self="$emit('close')">
    <div class="modal" style="max-width: 600px;">
      <h3>选择要链接的内部页面</h3>
      <div class="internal-link-list">
        <p v-if="loading" style="color: var(--text-tertiary);">加载中...</p>
        <p v-else-if="pages.length === 0" style="color: var(--text-tertiary);">暂无其他页面</p>
        <template v-else>
          <a
            v-for="page in pages"
            :key="page.pageId"
            href="#"
            class="internal-link-item"
            @click.prevent="$emit('select', page)"
          >
            {{ page.title }}
            <span class="internal-link-group">({{ page.groupName }})</span>
          </a>
        </template>
      </div>
      <div class="modal-actions">
        <button class="btn btn-sm" type="button" @click="$emit('close')">取消</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { knowledgeApi } from '../api/knowledge'

const props = defineProps({
  open: {
    type: Boolean,
    required: true
  }
})

defineEmits(['close', 'select'])

const pages = ref([])
const loading = ref(false)

async function loadPages() {
  if (!props.open) return
  loading.value = true
  try {
    pages.value = await knowledgeApi.getAllPages()
  } finally {
    loading.value = false
  }
}

onMounted(loadPages)
watch(() => props.open, loadPages)
</script>
