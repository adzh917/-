<template>
  <div class="version-page">
    <Breadcrumb :items="breadcrumbItems" />

    <div class="version-heading">
      <div>
        <span class="eyebrow">VERSION CONTROL</span>
        <h1>版本与提交</h1>
        <p>编辑先进入草稿；批准后才更新只读端。</p>
      </div>
      <div class="inline-actions">
        <button class="btn btn-sm" type="button" :disabled="loading" @click="load">
          <AppIcon name="history" />刷新
        </button>
      </div>
    </div>

    <div v-if="loading" class="workspace-empty compact" role="status">正在读取版本记录…</div>
    <div v-else-if="error" class="workspace-empty compact" role="alert">
      <AppIcon name="shield" />
      <h2>无法读取版本记录</h2>
      <p>{{ error }}</p>
      <button class="btn btn-sm" type="button" @click="load">重试</button>
    </div>

    <template v-else-if="status">
      <section class="version-metrics" aria-label="版本状态">
        <div class="version-metric is-pending">
          <span class="version-metric-label"><AppIcon name="commit" />待审批</span>
          <strong>{{ status.pendingCount }}</strong>
          <small>{{ status.pendingCount ? '批准后才会发布' : '工作区与已发布版本一致' }}</small>
        </div>
        <div class="version-metric">
          <span class="version-metric-label"><AppIcon name="edit" />草稿头</span>
          <strong class="version-metric-id">#{{ status.draft.shortId }}</strong>
          <small>{{ status.draft.message }}</small>
        </div>
        <div class="version-metric is-published">
          <span class="version-metric-label"><AppIcon name="check" />已发布</span>
          <strong class="version-metric-id">#{{ status.approved.shortId }}</strong>
          <small>{{ status.approved.message }}</small>
        </div>
        <div class="version-metric">
          <span class="version-metric-label"><AppIcon name="clock" />最近发布</span>
          <strong class="version-metric-date">{{ dateLabel(status.approved.createdAt) }}</strong>
          <small>{{ status.approved.actorType === 'agent' ? '由 AI 提交' : '已同步到只读端' }}</small>
        </div>
      </section>

      <div v-if="status.drift" class="version-warning" role="alert">
        <AppIcon name="shield" />
        <div>
          <strong>检测到应用外修改</strong>
          <span>正式数据文件与已发布提交不一致。请先处理外部修改，再继续审批。</span>
        </div>
        <button class="btn btn-sm" type="button" :disabled="discarding" @click="discardExternal">
          {{ discarding ? '处理中…' : '恢复已发布' }}
        </button>
      </div>

      <section class="version-panel">
        <div class="version-toolbar">
          <div class="version-filters" role="tablist" aria-label="提交筛选">
            <button
              v-for="filter in filters"
              :key="filter.value"
              class="version-filter"
              :class="{ active: activeFilter === filter.value }"
              type="button"
              role="tab"
              :aria-selected="activeFilter === filter.value"
              @click="activeFilter = filter.value"
            >
              {{ filter.label }}<span>{{ filter.count }}</span>
            </button>
          </div>
          <div class="version-toolbar-actions">
            <button
              v-if="status.pendingCount > 1 && !status.drift"
              class="btn btn-sm btn-primary"
              type="button"
              :disabled="busyId === 'all' || discarding"
              @click="approveAll"
            >
              <AppIcon name="check" />批准全部（{{ status.pendingCount }}）
            </button>
            <span class="version-toolbar-note">{{ status.pendingCount ? '只读端尚未更新' : '没有待审批提交' }}</span>
          </div>
        </div>

        <div v-if="filteredCommits.length === 0" class="workspace-empty compact">
          <AppIcon name="commit" />
          <h2>{{ activeFilter === 'pending' ? '没有待审批提交' : '这里还没有提交' }}</h2>
          <p>在编辑端保存修改后，会在这里生成一条待审批记录。</p>
        </div>

        <ol v-else class="commit-list">
          <li v-for="commit in filteredCommits" :key="commit.id" class="commit-row">
            <div class="commit-rail" aria-hidden="true">
              <span class="commit-dot" :class="`is-${commit.status}`"></span>
            </div>
            <article class="commit-card">
              <div class="commit-main">
                <div class="commit-title-row">
                  <RouterLink
                    class="commit-message"
                    :to="{ name: 'admin-commit', params: { commitId: commit.id }, query: { dataGroup } }"
                  >
                    {{ commit.message }}
                  </RouterLink>
                  <span class="commit-status" :class="`is-${commit.status}`">{{ statusLabel(commit.status) }}</span>
                  <span v-if="commit.isDraftHead && !commit.isApprovedHead" class="commit-pointer">草稿头</span>
                  <span v-if="commit.isApprovedHead" class="commit-pointer is-published">已发布</span>
                </div>

                <div class="commit-meta">
                  <span class="commit-id" :title="commit.id">#{{ commit.shortId }}</span>
                  <span>{{ authorLabel(commit) }}</span>
                  <span>{{ dateLabel(commit.createdAt) }}</span>
                  <span v-if="commit.changedPages.length">{{ commit.changedPages.length }} 个条目</span>
                  <span v-if="commit.changedUploads?.length">{{ commit.changedUploads.length }} 个资源</span>
                  <span v-if="commit.changedFiles?.includes('data-group.json')" class="commit-stats">数据组设置</span>
                  <span v-if="commit.amendCount" class="commit-stats">合并 {{ commit.amendCount }} 次</span>
                  <span v-if="statsLabel(commit)" class="commit-stats">{{ statsLabel(commit) }}</span>
                </div>

                <div v-if="commit.changedPages.length" class="commit-pages">
                  <span v-for="page in commit.changedPages.slice(0, 4)" :key="page.pageId" class="page-chip">
                    {{ page.title || page.pageId }}
                  </span>
                  <span v-if="commit.changedPages.length > 4" class="page-chip is-more">
                    +{{ commit.changedPages.length - 4 }}
                  </span>
                </div>

                <p v-if="commit.status === 'rejected' && commit.review?.action === 'rejected' && commit.review.reason" class="commit-reason">
                  拒绝原因：{{ commit.review.reason }}
                </p>
              </div>

              <div class="commit-actions">
                <RouterLink
                  class="btn btn-sm"
                  :to="{ name: 'admin-commit', params: { commitId: commit.id }, query: { dataGroup } }"
                >
                  差异
                </RouterLink>
                <button
                  v-if="canApprove(commit)"
                  class="btn btn-sm btn-primary"
                  type="button"
                  :disabled="busyId === commit.id"
                  @click="approve(commit)"
                >
                  <AppIcon name="check" />批准
                </button>
                <button
                  v-if="canReject(commit)"
                  class="btn btn-sm"
                  type="button"
                  :disabled="busyId === commit.id"
                  @click="reject(commit)"
                >
                  拒绝
                </button>
                <button
                  v-if="canCheckout(commit)"
                  class="btn btn-sm"
                  type="button"
                  :disabled="busyId === commit.id"
                  @click="checkout(commit)"
                >
                  {{ commit.status === 'pending' ? '切换草稿' : '恢复草稿' }}
                </button>
                <button
                  v-if="canRollback(commit)"
                  class="btn btn-sm btn-danger"
                  type="button"
                  :disabled="busyId === commit.id"
                  @click="rollback(commit)"
                >
                  回滚发布
                </button>
              </div>
            </article>
          </li>
        </ol>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import Breadcrumb from '../../components/Breadcrumb.vue'
import AppIcon from '../../components/AppIcon.vue'
import { versionsApi } from '../../api/versions'
import { useKnowledgeStore } from '../../stores/knowledge'
import { useUiStore } from '../../stores/ui'
import { useVersionStore } from '../../stores/versions'

const route = useRoute()
const store = useKnowledgeStore()
const ui = useUiStore()
const versions = useVersionStore()
const loading = ref(true)
const error = ref('')
const commits = ref([])
const activeFilter = ref('all')
const busyId = ref('')
const discarding = ref(false)
let filterInitialized = false
const dataGroup = computed(() => String(route.query.dataGroup || store.activeDataGroupId || ''))
const status = computed(() => versions.status)
const breadcrumbItems = computed(() => [
  { label: '首页', to: '/' },
  { label: '版本与提交' }
])

const filters = computed(() => {
  const count = (value) => value === 'all'
    ? commits.value.length
    : commits.value.filter((commit) => commit.status === value).length
  return [
    { value: 'all', label: '全部', count: count('all') },
    { value: 'pending', label: '待审批', count: count('pending') },
    { value: 'published', label: '已发布', count: count('published') },
    { value: 'rejected', label: '已拒绝', count: count('rejected') }
  ]
})

const filteredCommits = computed(() => activeFilter.value === 'all'
  ? commits.value
  : commits.value.filter((commit) => commit.status === activeFilter.value))

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [nextStatus, list] = await Promise.all([
      versionsApi.getStatus(),
      versionsApi.getCommits(200)
    ])
    versions.$patch({ status: nextStatus, error: '' })
    commits.value = list.commits || []
    if (!filterInitialized) {
      activeFilter.value = nextStatus.pendingCount > 0 ? 'pending' : 'all'
      filterInitialized = true
    } else if (activeFilter.value === 'pending' && nextStatus.pendingCount === 0) {
      activeFilter.value = 'all'
    }
  } catch (failure) {
    error.value = failure.message || '读取失败'
    versions.$patch({ error: error.value })
  } finally {
    loading.value = false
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

function authorLabel(commit) {
  if (commit.actorType === 'system' || commit.author === '系统') return '系统'
  if (commit.actorType === 'agent') return 'AI'
  return '你'
}

function dateLabel(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function statsLabel(commit) {
  const added = commit.stats?.charsAdded || 0
  const removed = commit.stats?.charsRemoved || 0
  if (!added && !removed) return ''
  return `+${added} / -${removed} 字`
}

function canApprove(commit) {
  return commit.status === 'pending' && !status.value?.drift && busyId.value === ''
}

function canReject(commit) {
  return commit.status === 'pending' && busyId.value === ''
}

function canCheckout(commit) {
  return ['pending', 'rejected', 'discarded'].includes(commit.status)
    && commit.id !== status.value?.draft?.id
    && busyId.value === ''
}

function canRollback(commit) {
  return commit.status === 'published'
    && commit.id !== status.value?.approved?.id
    && !status.value?.drift
    && busyId.value === ''
}

async function approve(commit) {
  const batch = status.value?.pendingCount > 1 && commit.id === status.value?.draft?.id
  const ok = await ui.confirm({
    title: '批准并发布',
    message: batch
      ? `将把当前全部 ${status.value.pendingCount} 个待审批提交一起发布到只读端？之后仍可从版本历史回滚。`
      : `将「${commit.message}」发布到只读端？之后仍可从版本历史回滚。`,
    confirmText: batch ? '批准全部' : '批准发布'
  })
  if (!ok) return
  busyId.value = commit.id
  try {
    await versionsApi.approve(commit.id, { note: batch ? '从版本页批量批准' : '从版本页批准' })
    ui.toast(batch ? '待审批提交已全部发布' : '已发布到只读端')
    await load()
  } catch (failure) {
    ui.toast(`批准失败：${failure.message}`)
    await load()
  } finally {
    busyId.value = ''
  }
}

async function approveAll() {
  const head = status.value?.draft
  if (!head?.id || !status.value?.pendingCount) return
  const count = status.value.pendingCount
  const ok = await ui.confirm({
    title: '批准全部待审批提交',
    message: `将把当前 ${count} 个待审批提交一起发布到只读端。提交链保持线性，之后仍可回滚。`,
    confirmText: '批准全部'
  })
  if (!ok) return
  busyId.value = 'all'
  try {
    await versionsApi.approve(head.id, { note: '从版本页批量批准' })
    ui.toast(`已发布 ${count} 个待审批提交`)
    await load()
  } catch (failure) {
    ui.toast(`批量批准失败：${failure.message}`)
    await load()
  } finally {
    busyId.value = ''
  }
}

async function reject(commit) {
  if (commit.id !== status.value?.draft?.id) {
    const ok = await ui.confirm({
      title: '拒绝并回退',
      message: '该提交之后还有未审批提交。拒绝会把工作区回退到该提交之前，后面的提交会退出工作区，但仍保留在历史里。',
      confirmText: '继续拒绝'
    })
    if (!ok) return
  }
  const reason = await ui.prompt({
    title: '拒绝提交',
    placeholder: '原因（可留空）',
    defaultValue: '',
    confirmText: '拒绝',
    allowEmpty: true
  })
  if (reason === null) return
  busyId.value = commit.id
  try {
    await versionsApi.reject(commit.id, { reason })
    ui.toast('已拒绝并回退草稿')
    await load()
  } catch (failure) {
    ui.toast(`拒绝失败：${failure.message}`)
  } finally {
    busyId.value = ''
  }
}

async function checkout(commit) {
  const ok = await ui.confirm({
    title: '切换草稿版本',
    message: `把工作区切换到「${commit.message}」？该提交之后未审批的提交会退出工作区，但仍可在历史里恢复。`,
    confirmText: '切换'
  })
  if (!ok) return
  busyId.value = commit.id
  try {
    await versionsApi.checkout(commit.id)
    ui.toast('工作区已切换')
    await load()
  } catch (failure) {
    ui.toast(`切换失败：${failure.message}`)
  } finally {
    busyId.value = ''
  }
}

async function rollback(commit) {
  const ok = await ui.confirm({
    title: '回滚已发布版本',
    message: `把只读端回滚到「${commit.message}」？当前待审批的草稿会退出工作区，但仍保留在历史里。`,
    confirmText: '回滚发布'
  })
  if (!ok) return
  busyId.value = commit.id
  try {
    await versionsApi.rollback(commit.id, { note: '从版本页回滚' })
    ui.toast('只读端已回滚')
    await load()
  } catch (failure) {
    ui.toast(`回滚失败：${failure.message}`)
    await load()
  } finally {
    busyId.value = ''
  }
}

async function discardExternal() {
  const ok = await ui.confirm({
    title: '恢复已发布数据',
    message: '将用已发布提交覆盖正式数据文件，应用外的修改会被丢弃。当前草稿不受影响。',
    confirmText: '恢复已发布'
  })
  if (!ok) return
  discarding.value = true
  try {
    await versionsApi.discardExternal({ note: '从版本页恢复已发布数据' })
    ui.toast('已恢复为已发布数据')
    await load()
  } catch (failure) {
    ui.toast(`恢复失败：${failure.message}`)
  } finally {
    discarding.value = false
  }
}

onMounted(load)
</script>
