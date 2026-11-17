<template>
  <header class="site-header">
    <div class="header-inner">
      <RouterLink class="site-title" to="/">📖 {{ title }}</RouterLink>
      <nav class="nav-tabs">
        <RouterLink
          v-for="tab in nav"
          :key="tab.id"
          class="nav-tab"
          :to="{ name: 'admin-section', params: { tabId: tab.id } }"
        >
          {{ tab.name }}
        </RouterLink>
      </nav>
      <div>
        <slot name="actions" />
      </div>
    </div>
  </header>
</template>

<script setup>
defineProps({
  title: {
    type: String,
    required: true
  },
  nav: {
    type: Array,
    default: () => []
  }
})
</script>
