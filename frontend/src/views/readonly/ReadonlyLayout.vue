<template>
  <div class="readonly-app">
    <RouterView />
  </div>
</template>

<script setup>
import { useReadonlyStyles } from '../../composables/useReadonlyStyles'

useReadonlyStyles()
</script>
