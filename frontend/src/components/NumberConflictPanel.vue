<template>
  <button class="number-floating-btn" type="button" title="编号管理" @click="toggle">📋</button>
  <aside v-if="open" class="number-panel">
    <div class="number-panel-header">
      <span>📋 页面编号管理</span>
      <button class="btn btn-sm" type="button" @click="open = false">×</button>
    </div>
    <div class="number-panel-body">
      <p v-if="loading" class="empty-hint">加载中...</p>
      <p v-else-if="conflicts.length === 0" class="empty-hint">无编号冲突</p>
      <div v-for="[num, pages] in conflicts" v-else :key="num" class="number-conflict-item">
        <div class="number-conflict-title">{{ num }} ⚠️ 冲突</div>
        <ul>
          <li v-for="page in pages" :key="page.pageId">
            <RouterLink :to="{ name: 'admin-content', params: { pageId: page.pageId } }">
              {{ page.title }}
            </RouterLink>
          </li>
        </ul>
      </div>
    </div>
  </aside>
</template>

<script setup>
import { computed, ref } from 'vue'
import { knowledgeApi } from '../api/knowledge'

const open = ref(false)
const loading = ref(false)
const numbers = ref({})
const conflicts = computed(() => Object.entries(numbers.value)
  .filter(([, pages]) => pages.length > 1)
  .sort(([a], [b]) => a.localeCompare(b)))

async function refresh() {
  loading.value = true
  try {
    numbers.value = await knowledgeApi.getNumbers()
  } finally {
    loading.value = false
  }
}

async function toggle() {
  open.value = !open.value
  if (open.value) await refresh()
}

defineExpose({ refresh })
</script>
