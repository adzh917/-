const express = require('express');
const fs = require('fs');
const path = require('path');
const { ROOT_DIR } = require('../paths');
const {
  getDataGroup,
  isSafeDataGroupId
} = require('../storage/dataGroups');
const { readJSON, runWithDataGroup, writeJSON } = require('../storage/jsonStore');
const {
  getArchivePath,
  getRecycleItem,
  listRecycleItems,
  readRecyclePayload,
  removeRecycleItem
} = require('../storage/recycleBin');

const router = express.Router();

function insertAt(list, value, index) {
  const safeIndex = Number.isInteger(index) ? Math.max(0, Math.min(index, list.length)) : list.length;
  list.splice(safeIndex, 0, value);
}

function restoreSnapshot(item, payload) {
  return runWithDataGroup(item.dataGroupId, () => {
    if (!isSafeDataGroupId(item.dataGroupId) || getDataGroup(item.dataGroupId).id !== item.dataGroupId) {
      const error = new Error('原数据组不存在，无法恢复');
      error.status = 409;
      throw error;
    }

    if (item.type === 'page') {
      const pages = readJSON('pages.json') || {};
      if (!pages[payload.groupId]) throwConflict('所属组别不存在，无法恢复条目');
      if (pages[payload.groupId].some((page) => page.id === payload.page.id)) throwConflict('同 ID 条目已存在');
      insertAt(pages[payload.groupId], payload.page, payload.pageIndex);
      writeJSON('pages.json', pages);

      if (payload.content) {
        const contents = readJSON('pageContents.json') || {};
        if (contents[payload.page.id]) throwConflict('条目正文 ID 已被占用');
        contents[payload.page.id] = payload.content;
        writeJSON('pageContents.json', contents);
      }
      return;
    }

    if (item.type === 'section') {
      const groups = readJSON('groups.json') || {};
      if (!groups[payload.tabId]) throwConflict('所属项目不存在，无法恢复组别');
      if (Object.values(groups).flat().some((group) => group.id === payload.group.id)) throwConflict('同 ID 组别已存在');
      if (groups[payload.tabId].some((group) => group.id === payload.group.id)) throwConflict('同 ID 组别已存在');
      groups[payload.tabId] = groups[payload.tabId] || [];
      insertAt(groups[payload.tabId], payload.group, payload.groupIndex);
      writeJSON('groups.json', groups);

      const pages = readJSON('pages.json') || {};
      if (pages[payload.group.id]) throwConflict('组别条目数据已被占用');
      pages[payload.group.id] = payload.pages || [];
      writeJSON('pages.json', pages);
      mergeContents(payload.contents);
      return;
    }

    if (item.type === 'tab') {
      const nav = readJSON('nav.json') || [];
      if (nav.some((tab) => tab.id === payload.tab.id)) throwConflict('同 ID 项目已存在');
      insertAt(nav, payload.tab, payload.tabIndex);
      writeJSON('nav.json', nav);

      const groups = readJSON('groups.json') || {};
      const pages = readJSON('pages.json') || {};
      for (const group of payload.groups || []) {
        if (Object.values(groups).flat().some((entry) => entry.id === group.id)) throwConflict('项目组别 ID 已被占用');
      }
      groups[payload.tab.id] = payload.groups || [];
      for (const [groupId, pageList] of Object.entries(payload.pages || {})) {
        if (pages[groupId]) throwConflict('项目条目数据已被占用');
        pages[groupId] = pageList;
      }
      writeJSON('groups.json', groups);
      writeJSON('pages.json', pages);
      mergeContents(payload.contents);
    }
  });
}

function mergeContents(incoming) {
  const contents = readJSON('pageContents.json') || {};
  for (const [pageId, content] of Object.entries(incoming || {})) {
    if (contents[pageId]) throwConflict('项目正文 ID 已被占用');
    contents[pageId] = content;
  }
  writeJSON('pageContents.json', contents);
}

function throwConflict(message) {
  const error = new Error(message);
  error.status = 409;
  throw error;
}

router.get('/recycleBin', (req, res) => {
  res.json({ items: listRecycleItems() });
});

router.post('/recycleBin/:itemId/restore', (req, res, next) => {
  const item = getRecycleItem(req.params.itemId);
  if (!item) return res.status(404).json({ error: '回收站项目不存在' });

  try {
    if (item.type === 'dataGroup') {
      const archivePath = getArchivePath(item);
      if (!isSafeDataGroupId(item.dataGroupId)) return res.status(409).json({ error: '数据组 ID 无效，无法恢复' });
      const targetPath = path.join(ROOT_DIR, item.dataGroupId);
      if (!archivePath || !fs.existsSync(archivePath)) return res.status(409).json({ error: '数据组归档不存在，无法恢复' });
      if (fs.existsSync(targetPath)) return res.status(409).json({ error: '同 ID 数据组已存在' });
      fs.renameSync(archivePath, targetPath);
    } else {
      const payload = readRecyclePayload(item);
      if (!payload) return res.status(409).json({ error: '回收站快照损坏，无法恢复' });
      restoreSnapshot(item, payload);
    }

    removeRecycleItem(item.id, { purgeArchive: false });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.delete('/recycleBin/:itemId', (req, res) => {
  const item = removeRecycleItem(req.params.itemId);
  if (!item) return res.status(404).json({ error: '回收站项目不存在' });
  res.json({ success: true });
});

router.delete('/recycleBin', (req, res) => {
  const items = listRecycleItems();
  items.forEach((item) => removeRecycleItem(item.id));
  res.json({ success: true, count: items.length });
});

module.exports = router;
