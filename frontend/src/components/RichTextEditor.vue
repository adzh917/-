<template>
  <div class="editor-container active">
    <div class="editor-toolbar-wrapper">
      <div class="toolbar-buttons">
        <button class="btn btn-sm btn-primary" type="button" @click="emitSave">保存</button>
        <button class="btn btn-sm" type="button" @click="$emit('cancel')">取消</button>
      </div>
      <div class="markdown-toolbar">
        <button class="btn btn-sm" type="button" @click="wrapSelection('**', '**')">加粗</button>
        <button class="btn btn-sm" type="button" @click="wrapSelection('*', '*')">斜体</button>
        <button class="btn btn-sm" type="button" @click="prefixSelection('## ')">标题</button>
        <button class="btn btn-sm" type="button" @click="prefixSelection('> ')">引用</button>
        <button class="btn btn-sm" type="button" @click="prefixSelection('- ')">列表</button>
        <button class="btn btn-sm" type="button" @click="alignSelection('left')">左对齐</button>
        <button class="btn btn-sm" type="button" @click="alignSelection('center')">居中</button>
        <button class="btn btn-sm" type="button" @click="alignSelection('right')">右对齐</button>
        <button class="btn btn-sm" type="button" @click="alignSelection('justify')">两端</button>
        <button class="btn btn-sm" type="button" @click="insertCodeBlock">代码块</button>
        <button class="btn btn-sm" type="button" @click="linkDialogOpen = true">内部链接</button>
        <button class="btn btn-sm" type="button" @click="imageHandler">上传图片</button>
      </div>
    </div>

    <div ref="editorHost" class="markdown-editor"></div>
  </div>

  <InternalLinkDialog
    :open="linkDialogOpen"
    @close="linkDialogOpen = false"
    @select="insertInternalLink"
  />
</template>

<script setup>
import { markdown as markdownLanguage } from '@codemirror/lang-markdown'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { python } from '@codemirror/lang-python'
import { LanguageDescription } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView, placeholder } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import MarkdownIt from 'markdown-it'
import TurndownService from 'turndown'
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { knowledgeApi } from '../api/knowledge'
import { useUiStore } from '../stores/ui'
import InternalLinkDialog from './InternalLinkDialog.vue'

const props = defineProps({
  modelValue: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['save', 'cancel'])
const ui = useUiStore()
const editorHost = ref(null)
const linkDialogOpen = ref(false)
const markdownText = ref('')
let editorView = null
let syncingFromEditor = false

const markdown = new MarkdownIt({
  html: false,
  breaks: false,
  linkify: false
})

const alignClassMap = {
  left: 'ql-align-left',
  center: 'ql-align-center',
  right: 'ql-align-right',
  justify: 'ql-align-justify'
}
const alignStartPattern = /^:::\s*(left|center|right|justify)\s*$/
const alignEndPattern = /^:::\s*$/
const codeLanguages = [
  LanguageDescription.of({
    name: 'JavaScript',
    alias: ['js', 'jsx', 'javascript'],
    support: javascript({ jsx: true })
  }),
  LanguageDescription.of({
    name: 'TypeScript',
    alias: ['ts', 'tsx', 'typescript'],
    support: javascript({ jsx: true, typescript: true })
  }),
  LanguageDescription.of({
    name: 'HTML',
    alias: ['html', 'vue'],
    support: html()
  }),
  LanguageDescription.of({
    name: 'CSS',
    alias: ['css', 'scss', 'less'],
    support: css()
  }),
  LanguageDescription.of({
    name: 'JSON',
    alias: ['json'],
    support: json()
  }),
  LanguageDescription.of({
    name: 'Python',
    alias: ['py', 'python'],
    support: python()
  })
]

const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-'
})

function getNodeAlignment(node) {
  if (!node || node.nodeType !== 1) return ''
  if (node.classList?.contains('ql-align-center')) return 'center'
  if (node.classList?.contains('ql-align-right')) return 'right'
  if (node.classList?.contains('ql-align-justify')) return 'justify'
  if (node.classList?.contains('ql-align-left')) return 'left'

  const textAlign = node.style?.textAlign || ''
  return ['left', 'center', 'right', 'justify'].includes(textAlign) ? textAlign : ''
}

function alignedNodeMarkdown(node, content) {
  const tagName = node.nodeName.toLowerCase()
  const cleanContent = content.trim()
  if (!cleanContent) return ''
  if (/^h[1-6]$/.test(tagName)) {
    return `${'#'.repeat(Number(tagName[1]))} ${cleanContent}`
  }
  return cleanContent
}

turndown.addRule('alignedBlock', {
  filter: (node) => Boolean(getNodeAlignment(node)),
  replacement: (content, node) => {
    const align = getNodeAlignment(node)
    const body = alignedNodeMarkdown(node, content)
    return body ? `\n\n::: ${align}\n${body}\n:::\n\n` : ''
  }
})

turndown.addRule('quillCodeBlock', {
  filter: (node) => node.nodeType === 1 && node.classList?.contains('ql-code-block'),
  replacement: (content) => `\n\n\`\`\`\n${content.trim()}\n\`\`\`\n\n`
})

function htmlToMarkdown(html) {
  if (!html) return ''
  return turndown.turndown(html).trim()
}

function markdownToHtml(text) {
  return renderAlignedMarkdown(text || '').trim()
}

function escapeAttribute(value) {
  return String(value).replace(/"/g, '&quot;')
}

function applyAlignmentToBlocks(html, className) {
  const template = document.createElement('template')
  template.innerHTML = html
  Array.from(template.content.children).forEach((node) => {
    node.classList.add(className)
  })
  return template.innerHTML
}

function renderAlignedMarkdown(text) {
  const lines = text.split(/\r?\n/)
  const htmlParts = []
  let buffer = []

  function flushBuffer() {
    if (buffer.length === 0) return
    htmlParts.push(markdown.render(buffer.join('\n')))
    buffer = []
  }

  for (let index = 0; index < lines.length; index += 1) {
    const startMatch = lines[index].match(alignStartPattern)
    if (!startMatch) {
      buffer.push(lines[index])
      continue
    }

    flushBuffer()
    const align = startMatch[1]
    const innerLines = []
    index += 1
    while (index < lines.length && !alignEndPattern.test(lines[index])) {
      innerLines.push(lines[index])
      index += 1
    }

    const innerHtml = markdown.render(innerLines.join('\n')).trim()
    if (innerHtml) {
      htmlParts.push(`${applyAlignmentToBlocks(innerHtml, escapeAttribute(alignClassMap[align]))}\n`)
    }
  }

  flushBuffer()
  return htmlParts.join('\n')
}

function getSelectedText() {
  if (!editorView) return ''
  const selection = editorView.state.selection.main
  return editorView.state.doc.sliceString(selection.from, selection.to)
}

function replaceSelection(insertText, selectStartOffset = insertText.length, selectEndOffset = selectStartOffset) {
  if (!editorView) {
    markdownText.value += insertText
    return
  }

  const selection = editorView.state.selection.main
  const start = selection.from
  editorView.dispatch({
    changes: { from: selection.from, to: selection.to, insert: insertText },
    selection: {
      anchor: start + selectStartOffset,
      head: start + selectEndOffset
    },
    scrollIntoView: true,
    userEvent: 'input'
  })
  editorView.focus()
}

function wrapSelection(before, after) {
  const selected = getSelectedText()
  const fallback = '文本'
  const replacement = `${before}${selected || fallback}${after}`
  replaceSelection(replacement, before.length, before.length + (selected || fallback).length)
}

function prefixSelection(prefix) {
  const selected = getSelectedText() || '文本'
  const replacement = selected
    .split('\n')
    .map((line) => `${prefix}${line}`)
    .join('\n')

  replaceSelection(replacement, 0, replacement.length)
}

function insertCodeBlock() {
  const selected = getSelectedText()
  const fallback = '代码'
  replaceSelection(`\n\n\`\`\`\n${selected || fallback}\n\`\`\`\n\n`, 5, 5 + (selected || fallback).length)
}

function alignSelection(align) {
  const selected = getSelectedText()
  const fallback = '文本'
  const body = selected || fallback
  replaceSelection(`\n\n::: ${align}\n${body}\n:::\n\n`, 6 + align.length, 6 + align.length + body.length)
}

function setEditorValue(value) {
  if (!editorView) return
  const current = editorView.state.doc.toString()
  if (current === value) return
  editorView.dispatch({
    changes: { from: 0, to: current.length, insert: value }
  })
}

function initEditor() {
  if (editorView || !editorHost.value) return

  editorView = new EditorView({
    parent: editorHost.value,
    state: EditorState.create({
      doc: markdownText.value,
      extensions: [
        basicSetup,
        markdownLanguage({ codeLanguages }),
        placeholder('开始写 Markdown...'),
        EditorView.lineWrapping,
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return
          syncingFromEditor = true
          markdownText.value = update.state.doc.toString()
          nextTick(() => {
            syncingFromEditor = false
          })
        })
      ]
    })
  })
}

async function imageHandler() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.click()
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file) return
    try {
      const data = await knowledgeApi.uploadImage(file)
      if (data.location) {
        replaceSelection(`![图片](${data.location})`, 2, 4)
      } else {
        ui.toast('图片上传失败')
      }
    } catch (error) {
      ui.toast(`上传错误：${error.message}`)
    }
  }
}

function insertInternalLink(page) {
  const selected = getSelectedText()
  const title = selected || page.title
  const url = `/#/content/${encodeURIComponent(page.pageId)}?tab=${encodeURIComponent(page.tabId)}&group=${encodeURIComponent(page.groupId)}`
  replaceSelection(`[${title}](${url})`, 1, 1 + title.length)
  linkDialogOpen.value = false
}

function emitSave() {
  emit('save', markdownToHtml(markdownText.value))
}

watch(() => props.modelValue, (value) => {
  markdownText.value = htmlToMarkdown(value)
  if (!syncingFromEditor) {
    nextTick(() => setEditorValue(markdownText.value))
  }
}, { immediate: true })

onMounted(() => {
  initEditor()
})

onBeforeUnmount(() => {
  editorView?.destroy()
  editorView = null
})
</script>
