<template>
  <div class="nav-actions">
    <button class="btn btn-sm" type="button" title="导出序列化上下文" @click="ui.contextExportOpen = true">⇩ 导出上下文</button>
    <button class="btn btn-sm" type="button" title="打开回收站" @click="ui.recycleBinOpen = true">♻ 回收站</button>
    <button class="btn btn-sm btn-primary" type="button" title="按当前数据组生成可离线打开的静态页面" @click="ui.shareExportOpen = true">↗ 分享阅读</button>
    <button class="btn btn-sm" type="button" title="编辑站点标题" @click="editSiteTitle">✎</button>
    <button class="btn btn-sm" type="button" @click="addTab">+ 项目</button>
  </div>
</template>

<script setup>
import { knowledgeApi } from '../../api/knowledge'
import { useKnowledgeStore } from '../../stores/knowledge'
import { useUiStore } from '../../stores/ui'
import { generateSlug } from '../../utils/id'

const store = useKnowledgeStore()
const ui = useUiStore()

async function addTab() {
  const name = await ui.prompt({ title: '新建项目', placeholder: '输入项目名称' })
  if (!name) return
  try {
    await knowledgeApi.createTab({ id: generateSlug(name), name })
    await store.refreshNav()
    ui.toast(`项目「${name}」已创建`)
  } catch (error) {
    ui.toast(`创建失败：${error.message}`)
  }
}

async function editSiteTitle() {
  const title = await ui.prompt({
    title: '编辑站点标题',
    placeholder: '输入新标题',
    defaultValue: store.siteTitle
  })
  if (!title) return
  try {
    await knowledgeApi.updateSiteTitle(title)
    await store.refreshSiteTitle()
    ui.toast('站点标题已更新')
  } catch (error) {
    ui.toast(`更新失败：${error.message}`)
  }
}

</script>
