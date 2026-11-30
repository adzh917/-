<template>
  <div class="commit-page">
    <Breadcrumb :items="breadcrumbItems" />

    <div v-if="loading" class="workspace-empty compact" role="status">正在读取提交…</div>
    <div v-else-if="error" class="workspace-empty compact" role="alert">
      <AppIcon name="shield" />
      <h2>无法读取提交</h2>
      <p>{{ error }}</p>
      <button class="btn btn-sm" type="button" @click="load">重试</button>
    </div>

    <template v-else-if="detail">
      <div class="commit-hero">
        <div class="commit-hero-copy">
          <span class="eyebrow">COMMIT #{{ detail.commit.shortId }}</span>
          <h1>{{ detail.commit.message }}</h1>
          <div class="commit-meta">
            <span>{{ authorLabel(detail.commit) }}</span>
            <span>{{ fullDate(detail.commit.createdAt) }}</span>
            <span v-if="detail.commit.stats?.pagesChanged">{{ detail.commit.stats.pagesChanged }} 个条目</span>
            <span v-if="detail.commit.stats?.uploadsChangedTotal">{{ detail.commit.stats.uploadsChangedTotal }} 个图片变更</span>
            <span v-if="detail.commit.amendCount">连续编辑已合并 {{ detail.commit.amendCount }} 次</span>
          </div>
          <div class="commit-hero-badges">
            <span class="commit-status" :class="`is-${detail.commit.status}`">{{ statusLabel(detail.commit.status) }}</span>
            <span v-if="detail.commit.isDraftHead && !detail.commit.isApprovedHead" class="commit-pointer">草稿头</span>
            <span v-if="detail.commit.isApprovedHead" class="commit-pointer is-published">已发布</span>
          </div>
        </div>
        <div class="inline-actions commit-hero-actions">
          <button
            v-if="canApprove"
            class="btn btn-sm btn-primary"
            type="button"
            :disabled="busy"
            @click="approve"
          >
            <AppIcon name="check" />批准
          </button>
          <button v-if="canReject" class="btn btn-sm" type="button" :disabled="busy" @click="reject">
            拒绝
          </button>
          <button v-if="canCheckout" class="btn btn-sm" type="button" :disabled="busy" @click="checkout">
            {{ detail.commit.status === 'pending' ? '切换草稿' : '恢复草稿' }}
          </button>
          <button v-if="canRollback" class="btn btn-sm btn-danger" type="button" :disabled="busy" @click="rollback">
            回滚发布
          </button>
        </div>
      </div>

      <div v-if="detail.drift" class="version-warning" role="alert">
        <AppIcon name="shield" />
        <div>
          <strong>检测到应用外修改</strong>
          <span>批准和回滚已暂停，请先到版本页处理漂移。</span>
        </div>
        <RouterLink class="btn btn-sm" :to="{ name: 'admin-versions' }">前往版本页</RouterLink>
      </div>

      <div v-if="review" class="commit-review" :class="`is-${review.action}`">
        <AppIcon :name="review.action === 'rejected' ? 'shield' : 'check'" />
        <div>
          <strong>{{ reviewTitle }}</strong>
          <span v-if="review.reason">原因：{{ review.reason }}</span>
          <span v-else-if="review.note">{{ review.note }}</span>
        </div>
      </div>

      <section class="version-metrics is-compact" aria-label="提交统计">
        <div class="version-metric">
          <span class="version-metric-label">条目</span>
          <strong>{{ detail.diff.stats.pagesChanged }}</strong>
          <small>{{ detail.diff.stats.pagesAdded }} 新增 · {{ detail.diff.stats.pagesRemoved }} 删除</small>
        </div>
        <div class="version-metric">
          <span class="version-metric-label">正文</span>
          <strong class="is-add">+{{ detail.diff.stats.charsAdded }}</strong>
          <small class="is-remove">-{{ detail.diff.stats.charsRemoved }}</small>
        </div>
        <div class="version-metric">
          <span class="version-metric-label">其他文件</span>
          <strong>{{ displayFiles.length }}</strong>
          <small>随本次提交一起保存</small>
        </div>
        <div class="version-metric">
          <span class="version-metric-label">父提交</span>
          <strong class="version-metric-id">{{ detail.base ? `#${detail.base.shortId}` : '初始' }}</strong>
          <small>{{ detail.base?.message || '没有更早的提交' }}</small>
        </div>
      </section>

      <section v-if="detail.diff.dataGroupChanges?.length" class="version-panel file-panel">
        <div class="diff-section-head">
          <h2>数据组设置</h2>
          <span>{{ detail.diff.dataGroupChanges.length }} 项</span>
        </div>
        <div class="meta-changes">
          <div v-for="change in detail.diff.dataGroupChanges" :key="change.field" class="meta-change-row">
            <span class="meta-change-field">{{ dataGroupFieldLabel(change.field) }}</span>
            <code>{{ dataGroupFieldValue(change.field, change.before) }}</code>
            <AppIcon name="arrow" />
            <code class="is-after">{{ dataGroupFieldValue(change.field, change.after) }}</code>
          </div>
        </div>
      </section>

      <section v-if="detail.diff.pages.length" class="diff-section">
        <div class="diff-section-head">
          <h2>条目修改</h2>
          <span>{{ detail.diff.pages.length }} 个条目</span>
        </div>

        <article v-for="page in detail.diff.pages" :key="page.pageId" class="diff-card">
          <div class="diff-card-head">
            <div class="diff-card-title">
              <span class="page-diff-status" :class="`is-${page.status}`">{{ pageStatusLabel(page.status) }}</span>
              <h3>{{ page.title }}</h3>
              <span class="commit-id">{{ page.pageId }}</span>
            </div>
            <div class="inline-actions diff-card-actions">
              <button
                v-if="page.status === 'removed'"
                class="btn btn-sm"
                type="button"
                :disabled="busy"
                @click="restorePage(page, false)"
              >
                <AppIcon name="undo" />恢复到草稿
              </button>
              <button
                v-else-if="page.status === 'modified'"
                class="btn btn-sm"
                type="button"
                :disabled="busy"
                @click="restorePage(page, true)"
              >
                <AppIcon name="undo" />用旧版覆盖草稿
              </button>
              <RouterLink
                v-if="pageRoute(page)"
                class="text-link"
                :to="pageRoute(page)"
              >
                打开条目<AppIcon name="arrow" />
              </RouterLink>
            </div>
          </div>

          <div v-if="visibleMetaChanges(page).length" class="meta-changes">
            <div v-for="change in visibleMetaChanges(page)" :key="change.field" class="meta-change-row">
              <span class="meta-change-field">{{ fieldLabel(change.field) }}</span>
              <code>{{ fieldValue(change.field, change.before) }}</code>
              <AppIcon name="arrow" />
              <code class="is-after">{{ fieldValue(change.field, change.after) }}</code>
            </div>
          </div>

          <div v-if="hasText(page)" class="diff-block">
            <div
              v-for="(line, index) in displayLines(page)"
              :key="index"
              class="diff-line"
              :class="`is-${line.type}`"
            >
              <span class="diff-line-number">{{ line.type === 'skip' ? '' : (line.oldLine || line.newLine || '') }}</span>
              <span class="diff-line-sign">{{ line.type === 'add' ? '+' : line.type === 'remove' ? '-' : line.type === 'skip' ? '⋯' : ' ' }}</span>
              <span class="diff-line-text">{{ line.type === 'skip' ? `${line.count} 行未变` : (line.text || ' ') }}</span>
            </div>
          </div>
          <p v-else class="diff-empty">仅修改了条目资料或排版。</p>
        </article>
      </section>

      <section v-if="displayFiles.length" class="version-panel file-panel">
        <div class="diff-section-head">
          <h2>其他数据文件</h2>
          <span>{{ displayFiles.length }} 个</span>
        </div>
        <div class="file-list">
          <div v-for="file in displayFiles" :key="file.name" class="file-row">
            <AppIcon name="diff" />
            <span class="file-name">{{ file.name }}</span>
            <span class="commit-status" :class="`is-${file.status}`">{{ fileStatusLabel(file.status) }}</span>
          </div>
        </div>
        <p v-if="onlyPagesFile" class="diff-empty">条目顺序或结构发生变化，正文未改变。</p>
      </section>

      <section v-if="detail.diff.uploads?.length" class="version-panel file-panel upload-panel">
        <div class="diff-section-head">
          <h2>图片与资源</h2>
          <span>{{ detail.diff.uploads.length }} 个</span>
        </div>
        <div class="upload-list">
          <div v-for="upload in detail.diff.uploads" :key="upload.path" class="upload-row">
            <div class="upload-preview">
              <img v-if="upload.after && upload.status !== 'removed'" :src="upload.path" alt="" loading="lazy">
              <AppIcon v-else name="trash" />
            </div>
            <div class="upload-copy">
              <code>{{ upload.path }}</code>
              <span v-if="upload.before?.size || upload.after?.size">
                {{ upload.before?.size ? formatBytes(upload.before.size) : '0 B' }}
                <template v-if="upload.status === 'changed'"> → {{ formatBytes(upload.after.size) }}</template>
              </span>
            </div>
            <span class="commit-status" :class="`is-${upload.status}`">{{ uploadStatusLabel(upload.status) }}</span>
          </div>
        </div>
      </section>

      <div v-if="!detail.diff.pages.length && !displayFiles.length && !detail.diff.uploads?.length && !detail.diff.dataGroupChanges?.length" class="workspace-empty compact">
        <AppIcon name="commit" />
        <h2>初始版本</h2>
        <p>这条提交建立了版本库，没有可显示的修改。</p>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Breadcrumb from '../../components/Breadcrumb.vue'
import AppIcon from '../../components/AppIcon.vue'
import { versionsApi } from '../../api/versions'
import { PAGE_STATUS_LABELS } from '../../constants/pageStatus'
import { useUiStore } from '../../stores/ui'
import { useVersionStore } from '../../stores/versions'
import { compactDiff, diffLines } from '../../utils/diff'

const route = useRoute()
const router = useRouter()
const ui = useUiStore()
const versions = useVersionStore()
const loading = ref(true)
const error = ref('')
const busy = ref(false)
const detail = ref(null)
const dataGroup = computed(() => String(route.query.dataGroup || ''))
const breadcrumbItems = computed(() => [
  { label: '首页', to: '/' },
  { label: '版本与提交', to: { name: 'admin-versions' } },
  { label: detail.value?.commit?.shortId ? `#${detail.value.commit.shortId}` : '提交' }
])

const review = computed(() => {
  const commit = detail.value?.commit
  if (!commit || commit.status === 'pending') return null
  return commit.review || null
})
const displayFiles = computed(() => {
  const files = detail.value?.diff?.files || []
  const hidePagesFile = (detail.value?.diff?.pages || []).length > 0
  const hideMarkerFile = (detail.value?.diff?.dataGroupChanges || []).length > 0
  return files.filter((file) => (
    (file.name !== 'pages.json' || !hidePagesFile)
    && (file.name !== 'data-group.json' || !hideMarkerFile)
  ))
})
const onlyPagesFile = computed(() => {
  const files = displayFiles.value
  return files.length === 1 && files[0].name === 'pages.json'
})
const reviewTitle = computed(() => {
  if (!review.value) return ''
  if (review.value.action === 'rejected') return '此提交已被拒绝'
  if (review.value.action === 'rollback') return '此版本由回滚发布'
  if (review.value.action === 'discard-external') return '已丢弃应用外修改'
  if (detail.value?.commit?.status === 'discarded') return '此提交曾批准，现已退出发布链'
  return '此提交已批准'
})

const canApprove = computed(() => detail.value?.commit?.status === 'pending' && !detail.value?.drift)
const canReject = computed(() => detail.value?.commit?.status === 'pending')
const canCheckout = computed(() => ['pending', 'rejected', 'discarded'].includes(detail.value?.commit?.status)
  && detail.value?.commit?.id !== detail.value?.draft?.id)
const canRollback = computed(() => detail.value?.commit?.status === 'published'
  && detail.value?.commit?.id !== detail.value?.approved?.id
  && !detail.value?.drift)

async function load() {
  loading.value = true
  error.value = ''
  try {
    detail.value = await versionsApi.getCommit(route.params.commitId)
    void versions.loadStatus()
  } catch (failure) {
    error.value = failure.message || '读取失败'
  } finally {
    loading.value = false
  }
}

async function restorePage(page, overwrite) {
  const title = page.title || page.pageId
  const ok = await ui.confirm({
    title: overwrite ? '用旧版本覆盖草稿' : '恢复条目到草稿',
    message: overwrite
      ? `当前草稿里已有「${title}」。将用 #${detail.value.commit.shortId} 中的标题、标记、摘要、标签和正文替换它；不会自动合并，也不会直接影响已发布版本。`
      : `把 #${detail.value.commit.shortId} 中的「${title}」恢复到当前草稿，并生成一条新提交；批准后才会发布。`,
    confirmText: overwrite ? '覆盖草稿' : '恢复到草稿'
  })
  if (!ok) return

  busy.value = true
  let force = overwrite
  try {
    let result
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        result = await versionsApi.restorePage(route.params.commitId, {
          pageId: page.pageId,
          overwrite: force
        })
        break
      } catch (failure) {
        if (!force && failure.code === 'PAGE_EXISTS') {
          const replace = await ui.confirm({
            title: '当前草稿已有同名条目',
            message: `「${title}」已经在当前草稿里。是否用这个旧版本覆盖它？`,
            confirmText: '覆盖草稿'
          })
          if (!replace) return
          force = true
          continue
        }
        throw failure
      }
    }
    await versions.loadStatus()
    ui.toast(force ? '已用旧版本覆盖草稿，待审批后发布' : '已恢复到草稿，待审批后发布')
    if (result?.commit?.id) {
      await router.push({ name: 'admin-commit', params: { commitId: result.commit.id }, query: route.query })
    }
  } catch (failure) {
    ui.toast(`恢复失败：${failure.message}`)
  } finally {
    busy.value = false
  }
}

function statusLabel(value) {
  return {
    pending: '待审批',
    published: '已发布',
    rejected: '已拒绝',
    discarded: '已退出'
  }[value] || value
}

function pageStatusLabel(value) {
  return { added: '新增', removed: '删除', modified: '修改' }[value] || value
}

function fileStatusLabel(value) {
  return { added: '新增', removed: '删除', modified: '修改' }[value] || value
}

function uploadStatusLabel(value) {
  return { added: '新增', removed: '移除', changed: '替换' }[value] || value
}

function dataGroupFieldLabel(field) {
  return { name: '名称', description: '简介', cover: '封面' }[field] || field
}

function dataGroupFieldValue(field, value) {
  const text = String(value ?? '')
  if (!text) return '空'
  return text.length > 160 ? `${text.slice(0, 160)}…` : text
}

function formatBytes(value) {
  const bytes = Number(value) || 0
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function authorLabel(commit) {
  if (commit.actorType === 'system' || commit.author === '系统') return '系统'
  if (commit.actorType === 'agent') return 'AI'
  return '你'
}

function fullDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function fieldLabel(field) {
  return { title: '标题', status: '标记', summary: '摘要', tags: '标签' }[field] || field
}

function fieldValue(field, value) {
  if (field === 'status') return PAGE_STATUS_LABELS[value] || value || '未定稿'
  if (Array.isArray(value)) return value.length ? value.join('、') : '空'
  const text = String(value ?? '')
  return text.length > 160 ? `${text.slice(0, 160)}…` : (text || '空')
}

function visibleMetaChanges(page) {
  return (page.metaChanges || []).filter((change) => (
    fieldValue(change.field, change.before) !== fieldValue(change.field, change.after)
  ))
}

function hasText(page) {
  return String(page.before?.markdown || '') !== String(page.after?.markdown || '')
}

function displayLines(page) {
  return compactDiff(diffLines(page.before?.markdown || '', page.after?.markdown || ''))
}

function pageRoute(page) {
  if (page.status === 'removed') return null
  if (page.pageId === '__intro_page__') {
    return { name: 'admin-intro', query: { dataGroup: dataGroup.value } }
  }
  if (!page.tabId || !page.groupId) return null
  return {
    name: 'admin-content',
    params: { pageId: page.pageId },
    query: { tab: page.tabId, group: page.groupId, dataGroup: dataGroup.value }
  }
}

async function approve() {
  const commit = detail.value?.commit
  if (!commit) return
  const ok = await ui.confirm({
    title: '批准并发布',
    message: `将「${commit.message}」发布到只读端？之后仍可从版本历史回滚。`,
    confirmText: '批准发布'
  })
  if (!ok) return
  busy.value = true
  try {
    await versionsApi.approve(commit.id, { note: '从提交详情批准' })
    ui.toast('已发布到只读端')
    await load()
  } catch (failure) {
    ui.toast(`批准失败：${failure.message}`)
    await load()
  } finally {
    busy.value = false
  }
}

async function reject() {
  const commit = detail.value?.commit
  if (!commit) return
  const reason = await ui.prompt({
    title: '拒绝提交',
    placeholder: '原因（可留空）',
    defaultValue: '',
    confirmText: '拒绝',
    allowEmpty: true
  })
  if (reason === null) return
  busy.value = true
  try {
    await versionsApi.reject(commit.id, { reason })
    ui.toast('已拒绝并回退草稿')
    await load()
  } catch (failure) {
    ui.toast(`拒绝失败：${failure.message}`)
  } finally {
    busy.value = false
  }
}

async function checkout() {
  const commit = detail.value?.commit
  if (!commit) return
  const ok = await ui.confirm({
    title: '切换草稿版本',
    message: `把工作区切换到「${commit.message}」？之后未审批的提交会退出工作区，但仍保留在历史里。`,
    confirmText: '切换'
  })
  if (!ok) return
  busy.value = true
  try {
    await versionsApi.checkout(commit.id)
    ui.toast('工作区已切换')
    await load()
  } catch (failure) {
    ui.toast(`切换失败：${failure.message}`)
  } finally {
    busy.value = false
  }
}

async function rollback() {
  const commit = detail.value?.commit
  if (!commit) return
  const ok = await ui.confirm({
    title: '回滚已发布版本',
    message: `把只读端回滚到「${commit.message}」？当前待审批的草稿会退出工作区，但仍保留在历史里。`,
    confirmText: '回滚发布'
  })
  if (!ok) return
  busy.value = true
  try {
    await versionsApi.rollback(commit.id, { note: '从提交详情回滚' })
    ui.toast('只读端已回滚')
    await load()
  } catch (failure) {
    ui.toast(`回滚失败：${failure.message}`)
    await load()
  } finally {
    busy.value = false
  }
}

onMounted(load)
watch(() => route.params.commitId, (commitId, previous) => {
  if (commitId && commitId !== previous) load()
})
</script>
