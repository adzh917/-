<template>
  <div
    v-if="enabled"
    class="readonly-cursor"
    :class="{ 'is-visible': visible, 'is-hovering': hovering, 'is-pressed': pressed }"
    aria-hidden="true"
  >
    <span class="cursor-ring" :style="ringStyle"></span>
    <span class="cursor-core" :style="coreStyle"></span>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const enabled = ref(false)
const visible = ref(false)
const hovering = ref(false)
const pressed = ref(false)
const pointerX = ref(0)
const pointerY = ref(0)
const ringX = ref(0)
const ringY = ref(0)

let animationFrame = 0

const coreStyle = computed(() => ({
  transform: `translate3d(${pointerX.value}px, ${pointerY.value}px, 0)`
}))

const ringStyle = computed(() => ({
  transform: `translate3d(${ringX.value}px, ${ringY.value}px, 0)`
}))

function isInteractiveElement(target) {
  return Boolean(target?.closest?.('a, button, input, textarea, select, summary, [role="button"], .group-header, .tab-card, .entry-link, .logo-link'))
}

function moveRing() {
  ringX.value += (pointerX.value - ringX.value) * 0.18
  ringY.value += (pointerY.value - ringY.value) * 0.18
  animationFrame = window.requestAnimationFrame(moveRing)
}

function updateCursorFromEvent(event) {
  const wasVisible = visible.value
  pointerX.value = event.clientX
  pointerY.value = event.clientY
  if (!wasVisible) {
    ringX.value = event.clientX
    ringY.value = event.clientY
  }
  visible.value = true
  hovering.value = isInteractiveElement(event.target)
}

function handlePointerMove(event) {
  updateCursorFromEvent(event)
}

function handleMouseMove(event) {
  updateCursorFromEvent(event)
}

function handlePointerDown() {
  pressed.value = true
}

function handleMouseDown() {
  pressed.value = true
}

function handlePointerUp() {
  pressed.value = false
}

function handleMouseUp() {
  pressed.value = false
}

function handlePointerLeave() {
  visible.value = false
  pressed.value = false
}

function handlePointerOver(event) {
  hovering.value = isInteractiveElement(event.target)
}

onMounted(() => {
  const hasFinePointer = window.matchMedia('(pointer: fine)').matches
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  enabled.value = hasFinePointer && !prefersReducedMotion
  if (!enabled.value) return

  document.documentElement.classList.add('readonly-custom-cursor-active')
  window.addEventListener('pointermove', handlePointerMove, { passive: true })
  window.addEventListener('mousemove', handleMouseMove, { passive: true })
  window.addEventListener('pointerdown', handlePointerDown, { passive: true })
  window.addEventListener('mousedown', handleMouseDown, { passive: true })
  window.addEventListener('pointerup', handlePointerUp, { passive: true })
  window.addEventListener('mouseup', handleMouseUp, { passive: true })
  window.addEventListener('pointerleave', handlePointerLeave, { passive: true })
  window.addEventListener('pointerover', handlePointerOver, { passive: true })
  animationFrame = window.requestAnimationFrame(moveRing)
})

onBeforeUnmount(() => {
  document.documentElement.classList.remove('readonly-custom-cursor-active')
  window.removeEventListener('pointermove', handlePointerMove)
  window.removeEventListener('mousemove', handleMouseMove)
  window.removeEventListener('pointerdown', handlePointerDown)
  window.removeEventListener('mousedown', handleMouseDown)
  window.removeEventListener('pointerup', handlePointerUp)
  window.removeEventListener('mouseup', handleMouseUp)
  window.removeEventListener('pointerleave', handlePointerLeave)
  window.removeEventListener('pointerover', handlePointerOver)
  if (animationFrame) window.cancelAnimationFrame(animationFrame)
})
</script>

<style scoped>
.readonly-cursor {
  position: fixed;
  inset: 0;
  z-index: 12000;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.18s ease;
}

.readonly-cursor.is-visible {
  opacity: 1;
}

.cursor-core,
.cursor-ring {
  position: fixed;
  left: 0;
  top: 0;
  pointer-events: none;
  will-change: transform;
}

.cursor-core {
  width: 6px;
  height: 6px;
  margin: -3px 0 0 -3px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 10px rgba(107, 201, 178, 0.75);
  transition: width 0.14s ease, height 0.14s ease, margin 0.14s ease, opacity 0.14s ease;
}

.cursor-core::before,
.cursor-core::after {
  content: '';
  position: absolute;
  background: rgba(107, 201, 178, 0.6);
}

.cursor-core::before {
  left: 50%;
  top: -7px;
  width: 1px;
  height: 20px;
  transform: translateX(-50%);
}

.cursor-core::after {
  left: -7px;
  top: 50%;
  width: 20px;
  height: 1px;
  transform: translateY(-50%);
}

.cursor-ring {
  width: 30px;
  height: 30px;
  margin: -15px 0 0 -15px;
  border: 1px solid rgba(107, 201, 178, 0.55);
  border-radius: 50%;
  box-shadow: 0 0 14px rgba(107, 201, 178, 0.18), inset 0 0 10px rgba(107, 201, 178, 0.08);
  transition: width 0.18s ease, height 0.18s ease, margin 0.18s ease, border-color 0.18s ease, background 0.18s ease;
}

.cursor-ring::before {
  content: '';
  position: absolute;
  inset: 4px;
  border-top: 1px solid rgba(168, 230, 207, 0.65);
  border-radius: 50%;
  animation: cursorSweep 1.8s linear infinite;
  transform-origin: center;
}

.readonly-cursor.is-hovering .cursor-ring {
  width: 44px;
  height: 44px;
  margin: -22px 0 0 -22px;
  border-color: rgba(168, 230, 207, 0.85);
  background: rgba(107, 201, 178, 0.06);
}

.readonly-cursor.is-hovering .cursor-core {
  width: 4px;
  height: 4px;
  margin: -2px 0 0 -2px;
}

.readonly-cursor.is-pressed .cursor-ring {
  width: 22px;
  height: 22px;
  margin: -11px 0 0 -11px;
  border-color: rgba(255, 255, 255, 0.85);
}

.readonly-cursor.is-pressed .cursor-core {
  box-shadow: 0 0 16px rgba(168, 230, 207, 0.95);
}

@keyframes cursorSweep {
  to {
    transform: rotate(360deg);
  }
}

:global(.readonly-custom-cursor-active .readonly-app),
:global(.readonly-custom-cursor-active .readonly-app *),
:global(.readonly-custom-cursor-active .readonly-login-page),
:global(.readonly-custom-cursor-active .readonly-login-page *) {
  cursor: none !important;
}
</style>
