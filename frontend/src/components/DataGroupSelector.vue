<template>
  <div class="data-group-selector">
    <label class="data-group-field">
      <span>数据组</span>
      <select v-model="selectedId" :disabled="loading || groups.length === 0" @change="changeDataGroup">
        <option v-for="group in groups" :key="group.id" :value="group.id">
          {{ group.name }}
        </option>
      </select>
    </label>
    <button
      v-if="allowCreate"
      class="btn btn-sm data-group-create"
      type="button"
      :disabled="creating"
      @click="createGroup"
    >
      + 数据组
    </button>
    <button
      v-if="allowDelete"
      class="btn btn-sm btn-danger data-group-delete"
      type="button"
      :disabled="loading || creating || deleting || !selectedId || selectedGroup?.isDefault"
      :title="selectedGroup?.isDefault ? '默认数据组受保护' : '移入回收站'"
      @click="deleteGroup"
    >
      {{ deleting ? '处理中…' : '删数据组' }}
    </button>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { knowledgeApi } from '../api/knowledge'
import { activateDataGroup, DATA_GROUP_CHANGED_EVENT, getActiveDataGroupId, setActiveDataGroupId } from '../utils/dataGroups'
import { useUiStore } from '../stores/ui'

const props = defineProps({
  mode: {
    type: String,
    required: true
  },
  allowCreate: {
    type: Boolean,
    default: false
  },
  allowDelete: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['changed'])
const ui = useUiStore()
const loading = ref(false)
const creating = ref(false)
const deleting = ref(false)
const groups = ref([])
const selectedId = ref('')
const selectedGroup = computed(() => groups.value.find((group) => group.id === selectedId.value))

async function loadGroups() {
  loading.value = true
  try {
    const data = await knowledgeApi.getDataGroups()
    groups.value = data.groups || []
    const savedId = getActiveDataGroupId(props.mode)
    const matched = groups.value.some((group) => group.id === savedId)
    selectedId.value = matched ? savedId : (data.defaultId || groups.value[0]?.id || '')
    if (!matched && selectedId.value) {
      setActiveDataGroupId(props.mode, selectedId.value)
    }
  } finally {
    loading.value = false
  }
}

function notifyChange() {
  if (!selectedId.value) return
  activateDataGroup(props.mode, selectedId.value)
  emit('changed', selectedId.value)
}

function changeDataGroup() {
  notifyChange()
}

async function createGroup() {
  const name = await ui.prompt({ title: '建立新数据组', placeholder: '输入数据组名称' })
  if (!name) return
  creating.value = true
  try {
    const data = await knowledgeApi.createDataGroup({ name })
    await loadGroups()
    selectedId.value = data.group.id
    notifyChange()
    ui.toast(`数据组「${data.group.name}」已建立`)
  } catch (error) {
    ui.toast(`建立失败：${error.message}`)
  } finally {
    creating.value = false
  }
}

async function deleteGroup() {
  const group = selectedGroup.value
  if (!group || group.isDefault || deleting.value) return
  const ok = await ui.confirm({
    title: '移入回收站',
    message: `数据组「${group.name}」及其中全部内容会先移入回收站，可从回收站恢复。只有手动清理回收站后才会永久删除。`,
    confirmText: '移入回收站'
  })
  if (!ok) return
  deleting.value = true
  try {
    await knowledgeApi.deleteDataGroup(group.id)
    await loadGroups()
    notifyChange()
    ui.toast(`数据组「${group.name}」已移入回收站`)
  } catch (error) {
    ui.toast(`删除失败：${error.message}`)
  } finally {
    deleting.value = false
  }
}

function handleExternalChange(event) {
  if (event.detail?.mode !== props.mode) return
  loadGroups()
}

onMounted(() => {
  loadGroups()
  window.addEventListener(DATA_GROUP_CHANGED_EVENT, handleExternalChange)
})
onBeforeUnmount(() => window.removeEventListener(DATA_GROUP_CHANGED_EVENT, handleExternalChange))
</script>
