<template>
  <div id="terminal-loader" :class="{ hidden: !show }">
    <div class="loader-box">
      <div class="title">LIBRARY TERMINAL</div>
      <div class="loader-bar-track">
        <div class="loader-bar-fill"></div>
      </div>
      <div class="loader-status">{{ status }}</div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  show: {
    type: Boolean,
    required: true
  },
  status: {
    type: String,
    default: 'LOADING DATA...'
  }
})
</script>

<style scoped>
#terminal-loader {
  position: fixed;
  inset: 0;
  background: #0b0d0f;
  z-index: 10000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  transition: opacity 0.5s ease, visibility 0.5s ease;
  opacity: 1;
  visibility: visible;
}

#terminal-loader.hidden {
  opacity: 0;
  visibility: hidden;
}

.loader-box {
  width: 360px;
  max-width: 80vw;
  padding: 2.5rem 2rem;
  border: 1px solid #2a2e33;
  border-radius: 4px;
  background: #131619;
  box-shadow: 0 0 20px rgba(107, 201, 178, 0.1);
  text-align: center;
  font-family: 'JetBrains Mono', 'Cascadia Code', 'Consolas', monospace;
  color: #d4d6d9;
}

.loader-box .title {
  font-size: 0.95rem;
  color: #6bc9b2;
  letter-spacing: 0.08em;
  margin-bottom: 1.5rem;
  animation: loaderBreathe 2s infinite;
}

.loader-bar-track {
  width: 100%;
  height: 2px;
  background: #1e2328;
  border-radius: 1px;
  overflow: hidden;
  margin-bottom: 1rem;
}

.loader-bar-fill {
  height: 100%;
  width: 30%;
  background: linear-gradient(90deg, transparent, #6bc9b2, transparent);
  border-radius: 1px;
  animation: loaderScanning 1.8s infinite ease-in-out;
  box-shadow: 0 0 10px rgba(107, 201, 178, 0.4);
}

.loader-status {
  font-size: 0.75rem;
  color: #5c6168;
  letter-spacing: 0.05em;
}

@keyframes loaderScanning {
  0% { transform: translateX(-80%); }
  50% { transform: translateX(200%); }
  100% { transform: translateX(200%); }
}

@keyframes loaderBreathe {
  0%, 100% { text-shadow: 0 0 6px rgba(107,201,178,0.2); }
  50% { text-shadow: 0 0 12px rgba(107,201,178,0.5); }
}
</style>
