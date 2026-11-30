<template>
  <Transition name="modal">
    <div v-if="dialog" class="modal-overlay" @click.self="cancel">
      <form class="modal" @submit.prevent="confirm">
        <h3>{{ dialog.title }}</h3>
        <input
          v-if="dialog.type === 'prompt'"
          ref="inputRef"
          v-model="inputValue"
          type="text"
          :placeholder="dialog.placeholder"
        />
        <p v-else>{{ dialog.message }}</p>
        <div class="modal-actions">
          <button class="btn btn-sm" type="button" @click="cancel">取消</button>
          <button
            class="btn btn-sm"
            :class="dialog.type === 'confirm' ? 'btn-danger' : 'btn-primary'"
            type="submit"
          >
            {{ dialog.confirmText }}
          </button>
        </div>
      </form>
    </div>
  </Transition>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useUiStore } from '../stores/ui'

const ui = useUiStore()
const dialog = computed(() => ui.dialog)
const inputValue = ref('')
const inputRef = ref(null)

watch(dialog, async (value) => {
  if (!value) return
  inputValue.value = value.defaultValue || ''
  await nextTick()
  inputRef.value?.focus()
  inputRef.value?.select()
})

function cancel() {
  ui.closeDialog(null)
}

function confirm() {
  if (dialog.value?.type === 'prompt') {
    const value = inputValue.value.trim()
    if (!value && !dialog.value.allowEmpty) return
    ui.closeDialog(value)
    return
  }
  ui.closeDialog(true)
}
</script>
