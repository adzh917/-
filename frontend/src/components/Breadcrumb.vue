<template>
  <nav class="breadcrumb" aria-label="面包屑">
    <template v-for="(item, index) in items" :key="index">
      <RouterLink v-if="item.to" :to="item.to">{{ item.label }}</RouterLink>
      <strong v-else>{{ item.label }}</strong>
      <span v-if="index < items.length - 1" class="sep">/</span>
    </template>
  </nav>
</template>

<script setup>
defineProps({
  items: {
    type: Array,
    required: true
  }
})
</script>
