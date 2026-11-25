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
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { markdown as markdownLanguage } from '@codemirror/lang-markdown'
import { python } from '@codemirror/lang-python'
import { HighlightStyle, LanguageDescription, syntaxHighlighting } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView, placeholder } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { basicSetup } from 'codemirror'
import MarkdownIt from 'markdown-it'
import TurndownService from 'turndown'
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { knowledgeApi } from '../api/knowledge'
import { useUiStore } from '../stores/ui'
import InternalLinkDialog from './InternalLinkDialog.vue'
import { createInternalPageHref, normalizeInternalLinks } from '../utils/internalLinks'

const props = defineProps({
  modelValue: {
    type: String,
    default: ''
  },
  markdownValue: {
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
const explicitAligns = ['left', 'center', 'right']
const alignStartPattern = /^:::\s*(left|center|right)\s*$/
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
const editorHighlightStyle = HighlightStyle.define([
  { tag: tags.heading, color: '#1f2937', fontWeight: '700' },
  { tag: tags.heading1, fontSize: '1.45em' },
  { tag: tags.heading2, fontSize: '1.25em' },
  { tag: tags.strong, fontWeight: '700', color: '#111827' },
  { tag: tags.emphasis, fontStyle: 'italic', color: '#374151' },
  { tag: tags.link, color: '#2563eb', textDecoration: 'underline' },
  { tag: tags.url, color: '#2563eb' },
  { tag: tags.quote, color: '#6b7280', fontStyle: 'italic' },
  { tag: tags.monospace, color: '#9a3412', backgroundColor: '#fff7ed' },
  { tag: tags.keyword, color: '#7c3aed' },
  { tag: tags.atom, color: '#0f766e' },
  { tag: tags.bool, color: '#0f766e' },
  { tag: tags.number, color: '#b45309' },
  { tag: tags.string, color: '#047857' },
  { tag: tags.comment, color: '#6b7280', fontStyle: 'italic' },
  { tag: tags.variableName, color: '#1d4ed8' },
  { tag: tags.definition(tags.variableName), color: '#be123c' },
  { tag: tags.punctuation, color: '#6b7280' },
  { tag: tags.processingInstruction, color: '#9333ea' }
])
const editorTheme = EditorView.theme({
  '&': {
    minHeight: '560px',
    backgroundColor: 'var(--surface)',
    color: 'var(--text)',
    fontFamily: 'var(--font-serif)',
    fontSize: '1.05rem',
    lineHeight: '1.85'
  },
  '&.cm-focused': {
    outline: 'none'
  },
  '.cm-content': {
    padding: '2rem',
    caretColor: 'var(--accent)'
  },
  '.cm-line': {
    padding: '0 2px'
  },
  '.cm-scroller': {
    minHeight: '560px'
  },
  '.cm-selectionBackground': {
    backgroundColor: 'rgba(37, 99, 235, 0.28) !important'
  },
  '&.cm-focused .cm-selectionBackground': {
    backgroundColor: 'rgba(37, 99, 235, 0.36) !important'
  },
  '.cm-content ::selection': {
    backgroundColor: 'rgba(37, 99, 235, 0.36)'
  },
  '.cm-activeLine': {
    backgroundColor: 'transparent'
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'transparent'
  },
  '.cm-gutters': {
    backgroundColor: '#fafaf8',
    borderRight: '1px solid var(--border-light)',
    color: 'var(--text-tertiary)'
  },
  '.cm-placeholder': {
    color: 'var(--text-tertiary)'
  }
})

const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-'
})

function getNodeAlignment(node) {
  if (!node || node.nodeType !== 1) return ''
  if (node.classList?.contains('ql-align-center')) return 'center'
  if (node.classList?.contains('ql-align-right')) return 'right'
  if (node.classList?.contains('ql-align-left')) return 'left'
  if (node.classList?.contains('ql-align-justify')) return 'justify'

  const textAlign = node.style?.textAlign || ''
  return ['left', 'center', 'right', 'justify'].includes(textAlign) ? textAlign : ''
}

function markBlockquote(content) {
  return content
    .trim()
    .split('\n')
    .map((line) => line.startsWith('>') ? line : `> ${line}`)
    .join('\n')
}

function alignedNodeMarkdown(node, content) {
  const tagName = node.nodeName.toLowerCase()
  const cleanContent = content.trim()
  if (!cleanContent) return ''
  if (/^h[1-6]$/.test(tagName)) {
    return `${'#'.repeat(Number(tagName[1]))} ${cleanContent}`
  }
  if (tagName === 'blockquote') {
    return markBlockquote(cleanContent)
  }
  return cleanContent
}

turndown.addRule('alignedBlock', {
  filter: (node) => Boolean(getNodeAlignment(node)),
  replacement: (content, node) => {
    const align = getNodeAlignment(node)
    const body = alignedNodeMarkdown(node, content)
    if (!body) return ''
    return explicitAligns.includes(align) ? `\n\n::: ${align}\n${body}\n:::\n\n` : `\n\n${body}\n\n`
  }
})

turndown.addRule('blockquote', {
  filter: 'blockquote',
  replacement: (content, node) => {
    const align = getNodeAlignment(node)
    const body = markBlockquote(content)
    return explicitAligns.includes(align) ? `\n\n::: ${align}\n${body}\n:::\n\n` : `\n\n${body}\n\n`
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
    const html = markdown.render(buffer.join('\n')).trim()
    if (html) {
      htmlParts.push(`${applyAlignmentToBlocks(html, alignClassMap.justify)}\n`)
    }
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
        syntaxHighlighting(editorHighlightStyle, { fallback: true }),
        editorTheme,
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
  const href = createInternalPageHref(page.pageId)
  replaceSelection(`[${title}](${href})`, 1, 1 + title.length)
  linkDialogOpen.value = false
}

function emitSave() {
  emit('save', {
    html: normalizeInternalLinks(markdownToHtml(markdownText.value)),
    markdown: markdownText.value
  })
}

watch(() => props.modelValue, (value) => {
  markdownText.value = props.markdownValue || htmlToMarkdown(value)
  if (!syncingFromEditor) {
    nextTick(() => setEditorValue(markdownText.value))
  }
}, { immediate: true })

watch(() => props.markdownValue, (value) => {
  if (!value || syncingFromEditor) return
  markdownText.value = value
  nextTick(() => setEditorValue(value))
})

onMounted(() => {
  initEditor()
})

onBeforeUnmount(() => {
  editorView?.destroy()
  editorView = null
})
</script>
