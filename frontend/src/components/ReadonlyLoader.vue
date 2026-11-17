<template>
  <div id="terminal-loader" :class="{ hidden: !show }">
    <div class="loader-box">
      <div class="title">LIBRARY TERMINAL</div>
      <div class="loader-bar-track">
        <div class="loader-bar-fill"></div>
      </div>
      <div class="loader-status">LOADING DATA...</div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  show: {
    type: Boolean,
    required: true
  }
})
</script>
