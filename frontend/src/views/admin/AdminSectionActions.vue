<template>
  <button class="btn btn-sm" type="button" @click="actions.addGroup?.()">+ 新建组别</button>
</template>

<script setup>
import { useSectionActionsStore } from '../../stores/sectionActions'

const actions = useSectionActionsStore()
</script>
