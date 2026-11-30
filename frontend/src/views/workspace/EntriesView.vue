<template>
  <div class="workspace-heading"><div><span class="eyebrow">ALL ENTRIES</span><h1>全部条目 <span class="count-chip">{{ store.allPages.length }}</span></h1></div></div>
  <div class="search-toolbar"><label class="search-field"><AppIcon name="search" /><input v-model="query" type="search" placeholder="搜索标题、摘要、标签或所属项目…" aria-label="搜索全部条目"><button v-if="query" class="icon-btn" type="button" aria-label="清空搜索" @click="query = ''"><AppIcon name="close" /></button></label><label class="sort-field"><span>排序</span><select v-model="sort" aria-label="条目排序"><option value="default">默认顺序</option><option value="updated">最近更新</option><option value="title">标题</option></select></label></div>
  <p class="results-caption">{{ query ? `找到 ${filtered.length} 个匹配条目` : `共 ${filtered.length} 个条目` }}</p>
  <div v-if="error" class="form-error" role="alert">{{ error }}</div>
  <div v-if="filtered.length" class="entry-grid"><EntryCard v-for="page in filtered" :key="page.pageId" :page="page" :readonly="readonly" show-location @changed="refresh" /></div>
  <div v-else class="workspace-empty"><AppIcon :name="query ? 'search' : 'book'" /><h2>{{ query ? '没有找到匹配条目' : '这里还没有条目' }}</h2><p>{{ query ? '试试更短的关键词，或清空搜索。' : readonly ? '此数据组暂无可阅读的条目。' : '从侧栏打开一个项目，在组别中建立条目。' }}</p></div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '../../components/AppIcon.vue'
import EntryCard from '../../components/EntryCard.vue'
import { useKnowledgeStore } from '../../stores/knowledge'
const route = useRoute()
const store = useKnowledgeStore()
const readonly = computed(() => route.path.startsWith('/readonly'))
const query = ref('')
const sort = ref('default')
const error = ref('')
const filtered = computed(() => {
  const terms = query.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  const pages = store.allPages.filter((page) => {
    const text = [page.title, page.summary, page.tabName, page.groupName, ...(page.tags || [])].join(' ').toLocaleLowerCase()
    return terms.every((term) => text.includes(term))
  })
  if (sort.value === 'updated') pages.sort((left, right) => (right.updatedAt || '').localeCompare(left.updatedAt || ''))
  if (sort.value === 'title') pages.sort((left, right) => left.title.localeCompare(right.title, 'zh-CN'))
  return pages
})
async function refresh() {
  try { await store.loadShellData() } catch (failure) { error.value = failure.message }
}
</script>
