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
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { knowledgeApi } from '../api/knowledge'
import { activateDataGroup, getActiveDataGroupId, setActiveDataGroupId } from '../utils/dataGroups'
import { useUiStore } from '../stores/ui'

const props = defineProps({
  mode: {
    type: String,
    required: true
  },
  allowCreate: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['changed'])
const ui = useUiStore()
const loading = ref(false)
const creating = ref(false)
const groups = ref([])
const selectedId = ref('')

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

onMounted(loadGroups)
</script>
