<template>
  <section class="library-hero">
    <h1>知识库</h1>
  </section>
  <div class="workspace-heading">
    <div class="section-label"><span>01</span><h2>我的数据组</h2><span class="count-chip">{{ store.dataGroups.length }}</span></div>
    <div v-if="!readonly" class="inline-actions"><button class="btn btn-sm" type="button" @click="ui.recycleBinOpen = true"><AppIcon name="trash" />回收站</button><button class="btn btn-primary" type="button" :disabled="creating" @click="createGroup"><AppIcon name="plus" />新建数据组</button></div>
  </div>
  <div class="collection-grid">
    <article v-for="group in store.dataGroups" :key="group.id" class="collection-card">
      <RouterLink :to="destination(group)" class="collection-cover" :aria-label="`打开${group.name}`">
        <img v-if="group.cover" :src="group.cover" alt="" loading="lazy">
        <div v-else class="cover-placeholder"><AppIcon name="book" /><span>暂无封面</span></div>
        <span class="cover-label">{{ group.isDefault ? '默认空间' : '独立数据组' }}</span>
      </RouterLink>
      <div class="collection-body">
        <div class="collection-title"><RouterLink :to="destination(group)"><h2>{{ group.name }}</h2></RouterLink><button v-if="!readonly" class="icon-btn" type="button" :aria-label="`设置${group.name}`" title="数据组设置" @click="editingGroup = group"><AppIcon name="settings" /></button></div>
        <p class="collection-description">{{ group.description || '暂无简介' }}</p>
        <div class="collection-stats"><div><span>项目</span><strong>{{ group.stats?.projects || 0 }}</strong></div><div><span>条目</span><strong>{{ group.stats?.entries || 0 }}</strong></div><div><span>已定稿</span><strong>{{ group.stats?.final || 0 }}</strong></div></div>
        <div class="collection-footer"><span>{{ dateLabel(group) }}</span><RouterLink :to="destination(group)" class="text-link">{{ readonly ? '开始阅读' : '进入工作台' }}<AppIcon name="arrow" /></RouterLink></div>
      </div>
    </article>
    <button v-if="!readonly" class="collection-create" type="button" :disabled="creating" @click="createGroup"><span class="create-symbol"><AppIcon name="plus" /></span><strong>新建数据组</strong></button>
  </div>
  <DataGroupSettings v-if="!readonly" :group="editingGroup" @close="editingGroup = null" @saved="store.applyDataGroupUpdate" />
  <RecycleBinPanel v-if="!readonly" :open="ui.recycleBinOpen" @close="ui.recycleBinOpen = false" />
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../../components/AppIcon.vue'
import DataGroupSettings from '../../components/DataGroupSettings.vue'
import RecycleBinPanel from '../../components/RecycleBinPanel.vue'
import { useKnowledgeStore } from '../../stores/knowledge'
import { useUiStore } from '../../stores/ui'
import { knowledgeApi } from '../../api/knowledge'
const route = useRoute()
const router = useRouter()
const store = useKnowledgeStore()
const ui = useUiStore()
const readonly = computed(() => route.path.startsWith('/readonly'))
const creating = ref(false)
const editingGroup = ref(null)
function destination(group) { return { name: `${readonly.value ? 'readonly' : 'admin'}-dashboard`, query: { dataGroup: group.id } } }
function dateLabel(group) {
  const date = group.stats?.updatedAt || group.createdAt
  return date ? `${group.stats?.updatedAt ? '更新' : '创建'}于 ${new Date(date).toLocaleDateString('zh-CN')}` : '本地数据组'
}
async function createGroup() {
  if (creating.value) return
  const name = await ui.prompt({ title: '新建数据组', placeholder: '数据组名称' })
  if (!name?.trim()) return
  creating.value = true
  try {
    const result = await knowledgeApi.createDataGroup({ name: name.trim() })
    await router.push(destination(result.group))
    ui.toast('数据组已创建')
  } catch (failure) { ui.toast(failure.message) } finally { creating.value = false }
}
</script>
