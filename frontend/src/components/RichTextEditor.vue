<template>
  <div class="editor-container active">
    <div class="editor-toolbar-wrapper">
      <div class="toolbar-buttons">
        <button class="btn btn-sm btn-primary" type="button" :disabled="imageUploading" @click="emitSave">保存</button>
        <button class="btn btn-sm" type="button" :disabled="imageUploading" @click="$emit('cancel')">取消</button>
      </div>
      <div class="markdown-toolbar">
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="wrapSelection('**', '**')">加粗</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="wrapSelection('*', '*')">斜体</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="wrapSelection('~~', '~~')">删除线</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="wrapSelection('`', '`')">行内代码</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="prefixSelection('## ')">标题</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="prefixSelection('> ')">引用</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="prefixSelection('- ')">列表</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="prefixSelection('1. ')">编号列表</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="insertHorizontalRule">分割线</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="insertTable">表格</button>
        <button class="btn btn-sm" type="button" title="在表格单元格内插入换行" @mousedown.prevent @click="insertTableBreak">单元格换行</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="wrapSelection('[[', ']]')">遮挡</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="alignSelection('left')">左对齐</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="alignSelection('center')">居中</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="alignSelection('right')">右对齐</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="insertCodeBlock">代码块</button>
        <button class="btn btn-sm" type="button" @mousedown.prevent @click="linkDialogOpen = true">内部链接</button>
        <button class="btn btn-sm" type="button" :disabled="imageUploading" @mousedown.prevent @click="imageHandler">{{ imageUploading ? '上传中…' : '上传图片' }}</button>
      </div>
    </div>

    <textarea
      ref="editorInput"
      v-model="markdownText"
      class="markdown-editor markdown-editor-textarea"
      placeholder="开始写 Markdown..."
      spellcheck="false"
      @input="growEditorToContent"
    ></textarea>
  </div>

  <InternalLinkDialog
    :open="linkDialogOpen"
    @close="linkDialogOpen = false"
    @select="insertInternalLink"
  />
</template>

<script setup>
import MarkdownIt from 'markdown-it'
import TurndownService from 'turndown'
import { nextTick, onMounted, ref, watch } from 'vue'
import { knowledgeApi } from '../api/knowledge'
import { useUiStore } from '../stores/ui'
import { createInternalPageHref, normalizeInternalLinks } from '../utils/internalLinks'
import { enableTableCellBreaks } from '../utils/markdownTableBreaks'
import { getRequestDataGroupId } from '../utils/dataGroups'
import InternalLinkDialog from './InternalLinkDialog.vue'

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
const editorInput = ref(null)
const linkDialogOpen = ref(false)
const markdownText = ref('')
const imageUploading = ref(false)

const markdown = new MarkdownIt({
  html: false,
  breaks: false,
  linkify: false
})
enableTableCellBreaks(markdown)

const alignClassMap = {
  left: 'ql-align-left',
  center: 'ql-align-center',
  right: 'ql-align-right',
  justify: 'ql-align-justify'
}
const explicitAligns = ['left', 'center', 'right']
const alignStartPattern = /^:::\s*(left|center|right)\s*$/
const alignEndPattern = /^:::\s*$/
const redactionTokenPattern = /\[\[([\s\S]+?)\]\]/g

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

turndown.addRule('redactedText', {
  filter: (node) => node.nodeType === 1 && node.classList?.contains('kb-redacted'),
  replacement: (content) => `[[${content.trim()}]]`
})

turndown.addRule('tableCellBreak', {
  filter: (node) => node.nodeName === 'BR' && Boolean(node.closest('td, th')),
  replacement: () => '<br>'
})

function htmlToMarkdown(html) {
  if (!html) return ''
  return turndown.turndown(html).trim()
}

function markdownToHtml(text) {
  return renderAlignedMarkdown(text || '').trim()
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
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
    const html = renderMarkdownFragment(buffer.join('\n')).trim()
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

    const innerHtml = renderMarkdownFragment(innerLines.join('\n')).trim()
    if (innerHtml) {
      htmlParts.push(`${applyAlignmentToBlocks(innerHtml, escapeAttribute(alignClassMap[align]))}\n`)
    }
  }

  flushBuffer()
  return htmlParts.join('\n')
}

function renderMarkdownFragment(text) {
  const redactions = []
  const prepared = text.replace(redactionTokenPattern, (_match, content) => {
    const index = redactions.length
    redactions.push(content)
    return `KB_REDACTED_${index}_TOKEN`
  })
  let html = markdown.render(prepared)
  redactions.forEach((content, index) => {
    html = html.replaceAll(
      `KB_REDACTED_${index}_TOKEN`,
      `<span class="kb-redacted">${escapeHtml(content)}</span>`
    )
  })
  return html
}

function getSelectedText() {
  const input = editorInput.value
  if (!input) return ''
  return markdownText.value.slice(input.selectionStart, input.selectionEnd)
}

function replaceSelection(insertText, selectStartOffset = insertText.length, selectEndOffset = selectStartOffset) {
  const input = editorInput.value
  if (!input) {
    markdownText.value += insertText
    nextTick(growEditorToContent)
    return
  }

  const start = input.selectionStart
  const end = input.selectionEnd
  const scrollX = window.scrollX
  const scrollY = window.scrollY
  markdownText.value = `${markdownText.value.slice(0, start)}${insertText}${markdownText.value.slice(end)}`
  nextTick(() => {
    focusEditorWithoutScroll()
    input.setSelectionRange(start + selectStartOffset, start + selectEndOffset)
    growEditorToContent()
    window.scrollTo(scrollX, scrollY)
  })
}

function focusEditorWithoutScroll() {
  const input = editorInput.value
  if (!input) return
  try {
    input.focus({ preventScroll: true })
  } catch {
    const scrollX = window.scrollX
    const scrollY = window.scrollY
    input.focus()
    window.scrollTo(scrollX, scrollY)
  }
}

function resizeEditorToContent() {
  const input = editorInput.value
  if (!input) return
  const scrollTop = window.scrollY
  input.style.height = '0px'
  const borderHeight = input.offsetHeight - input.clientHeight
  input.style.height = `${input.scrollHeight + borderHeight}px`
  window.scrollTo(window.scrollX, scrollTop)
}

function growEditorToContent() {
  const input = editorInput.value
  if (!input) return
  const borderHeight = input.offsetHeight - input.clientHeight
  const targetHeight = input.scrollHeight + borderHeight
  if (targetHeight <= input.offsetHeight) return
  const scrollTop = window.scrollY
  input.style.height = `${targetHeight}px`
  window.scrollTo(window.scrollX, scrollTop)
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

function insertHorizontalRule() {
  replaceSelection('\n\n---\n\n')
}

function insertTable() {
  const table = '\n\n| 列 1 | 列 2 |\n| --- | --- |\n| 内容 | 内容 |\n\n'
  replaceSelection(table, 32, 34)
}

function insertTableBreak() {
  replaceSelection('<br>')
}

function alignSelection(align) {
  const selected = getSelectedText()
  const fallback = '文本'
  const body = selected || fallback
  replaceSelection(`\n\n::: ${align}\n${body}\n:::\n\n`, 6 + align.length, 6 + align.length + body.length)
}

async function imageHandler() {
  if (imageUploading.value) return
  const dataGroupId = getRequestDataGroupId()
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/avif'
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file) return
    imageUploading.value = true
    try {
      const data = await knowledgeApi.uploadImage(file, dataGroupId)
      if (getRequestDataGroupId() !== dataGroupId) {
        ui.toast('数据组已切换，请在原条目中重新插入图片')
        return
      }
      if (data.location) {
        replaceSelection(`![图片](${data.location})`, 2, 4)
      } else {
        ui.toast('图片上传失败')
      }
    } catch (error) {
      ui.toast(`上传错误：${error.message}`)
    } finally {
      imageUploading.value = false
    }
  }
  input.click()
}

function insertInternalLink(page) {
  const selected = getSelectedText()
  const title = selected || page.title
  const href = createInternalPageHref(page.pageId)
  replaceSelection(`[${title}](${href})`, 1, 1 + title.length)
  linkDialogOpen.value = false
}

function emitSave() {
  if (imageUploading.value) return
  const source = markdownText.value
  emit('save', {
    html: normalizeInternalLinks(markdownToHtml(source)),
    markdown: source
  })
}

watch(() => [props.modelValue, props.markdownValue], ([html, markdownSource]) => {
  markdownText.value = markdownSource || htmlToMarkdown(html)
  nextTick(resizeEditorToContent)
}, { immediate: true })

onMounted(() => {
  resizeEditorToContent()
})
</script>
