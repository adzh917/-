<template>
  <div class="readonly-login-page">
    <ReadonlyCursor />
    <ReadonlyLoader
      :show="!readonlyStylesReady || authenticating"
      :status="authenticating ? 'AUTHENTICATING...' : 'LOADING INTERFACE...'"
    />

    <div v-if="readonlyStylesReady" class="login-container" :style="{ opacity: fading ? 0 : 1 }">
      <div class="login-box">
        <div class="login-title">LIBRARY TERMINAL</div>
        <div class="login-subtitle">身份验证</div>

        <div class="input-group">
          <label for="username">USERNAME</label>
          <input id="username" v-model="username" type="text" placeholder="输入账号" @keydown.enter="login">
        </div>
        <div class="input-group">
          <label for="password">PASSWORD</label>
          <input id="password" v-model="password" type="password" placeholder="输入密码" @keydown.enter="login">
        </div>
        <button class="login-btn" type="button" :disabled="authenticating" @click="login">
          {{ authenticating ? 'AUTHENTICATING...' : '▶ 登录' }}
        </button>
        <div class="auth-progress" :class="{ active: authenticating }">
          <div class="auth-progress-fill"></div>
        </div>
        <div class="error-msg" :style="{ display: error ? 'block' : 'none' }">{{ error }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import ReadonlyCursor from '../../components/ReadonlyCursor.vue'
import ReadonlyLoader from '../../components/ReadonlyLoader.vue'
import { useReadonlyStyles } from '../../composables/useReadonlyStyles'

const router = useRouter()
const { readonlyStylesReady } = useReadonlyStyles()

const username = ref('')
const password = ref('')
const authenticating = ref(false)
const fading = ref(false)
const error = ref('')

function login() {
  if (!username.value.trim() || !password.value.trim()) {
    error.value = '// 账号或密码为空，但仍然可以登录'
    window.setTimeout(() => {
      error.value = ''
    }, 3000)
  }

  authenticating.value = true
  window.setTimeout(() => {
    sessionStorage.setItem('readonly_auth', '1')
    fading.value = true
    window.setTimeout(() => {
      router.push({ name: 'readonly-home' })
    }, 600)
  }, 2200)
}
</script>

<style scoped>
.readonly-login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg);
  color: var(--text);
}

.login-container {
  width: 420px;
  max-width: 90vw;
  transition: opacity 0.6s ease;
}

@keyframes terminalBoot {
  0% {
    clip-path: inset(48% 50%);
    opacity: 0;
    filter: brightness(1.8);
    transform: scale(0.94);
  }

  28% {
    clip-path: inset(48% 0);
    opacity: 0.45;
    filter: brightness(1.35);
    transform: scale(0.97);
  }

  56% {
    clip-path: inset(0 0);
    opacity: 0.75;
    filter: brightness(1.15);
    transform: scale(1.01);
  }

  68% {
    opacity: 0.35;
  }

  74% {
    opacity: 1;
  }

  82% {
    opacity: 0.72;
  }

  100% {
    clip-path: inset(0 0);
    opacity: 1;
    filter: brightness(1);
    transform: none;
  }
}

.login-box {
  background: var(--surface-light);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 2.5rem 2rem;
  box-shadow: inset 0 0 20px rgba(0, 0, 0, 0.5);
  position: relative;
  overflow: hidden;
  animation: terminalBoot 1.05s cubic-bezier(0.18, 0.8, 0.24, 1) both;
}

.login-box::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 2px;
  background: linear-gradient(90deg, transparent, var(--accent), transparent);
  opacity: 0.5;
}

.login-box::after {
  content: '';
  position: absolute;
  left: -20%;
  right: -20%;
  top: 0;
  height: 34%;
  background: linear-gradient(180deg, transparent, rgba(107, 201, 178, 0.11), transparent);
  opacity: 0;
  transform: translateY(-120%);
  animation: loginScanline 1.05s ease-out both;
  pointer-events: none;
}

@keyframes loginScanline {
  0% {
    opacity: 0;
    transform: translateY(-120%);
  }
  28% {
    opacity: 0.9;
  }
  72% {
    opacity: 0.35;
  }
  100% {
    opacity: 0;
    transform: translateY(330%);
  }
}

.login-title {
  font-family: var(--font-mono);
  font-size: 1.8rem;
  font-weight: 500;
  color: var(--accent);
  text-align: center;
  margin-bottom: 0.5rem;
  letter-spacing: 0.08em;
  text-shadow: 0 0 12px rgba(107, 201, 178, 0.3);
}

.login-subtitle {
  text-align: center;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  margin-bottom: 2rem;
  letter-spacing: 0.1em;
}

.input-group {
  margin-bottom: 1.5rem;
  position: relative;
}

.input-group label {
  display: block;
  font-family: var(--font-mono);
  font-size: 0.8rem;
  color: var(--text-secondary);
  margin-bottom: 0.4rem;
  letter-spacing: 0.05em;
}

.input-group input {
  width: 100%;
  padding: 0.7rem 0.8rem;
  background: #0b0d0f;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 0.95rem;
  transition: border-color 0.2s, box-shadow 0.2s;
  outline: none;
}

.input-group input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 8px rgba(107, 201, 178, 0.3);
}

.login-btn {
  width: 100%;
  padding: 0.8rem;
  background: transparent;
  border: 1px solid var(--accent);
  border-radius: var(--radius);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 0.95rem;
  font-weight: 500;
  letter-spacing: 0.1em;
  cursor: pointer;
  transition: all 0.25s;
  margin-top: 0.5rem;
}

.login-btn:hover {
  background: var(--accent);
  color: #0b0d0f;
  box-shadow: 0 0 15px rgba(107, 201, 178, 0.4);
}

.login-btn:disabled {
  opacity: 0.6;
  pointer-events: none;
  border-color: var(--border);
  color: var(--text-muted);
  box-shadow: none;
}

.auth-progress {
  height: 2px;
  background: #1e2328;
  border-radius: 1px;
  overflow: hidden;
  margin-top: 1.2rem;
  opacity: 0;
  transition: opacity 0.2s;
}

.auth-progress.active {
  opacity: 1;
}

.auth-progress-fill {
  height: 100%;
  width: 30%;
  background: linear-gradient(90deg, transparent, var(--accent), transparent);
  border-radius: 1px;
  animation: scanning 1.5s infinite ease-in-out;
}

.error-msg {
  color: #c44;
  font-size: 0.8rem;
  margin-top: 0.4rem;
  display: none;
  font-family: var(--font-mono);
}
</style>
