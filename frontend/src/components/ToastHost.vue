<template>
  <TransitionGroup id="toastContainer" name="toast" tag="div">
    <div v-for="toast in ui.toasts" :key="toast.id" class="toast">
      {{ toast.message }}
    </div>
  </TransitionGroup>
</template>

<script setup>
import { useUiStore } from '../stores/ui'

const ui = useUiStore()
</script>
