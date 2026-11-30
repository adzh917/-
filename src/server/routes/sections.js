const express = require('express');
const { readJSON, writeJSON } = require('../storage/jsonStore');
const { reorderByIds } = require('../utils/reorder');
const { getDataGroup } = require('../storage/dataGroups');
const { createRecycleItem } = require('../storage/recycleBin');
const { normalizePage } = require('../storage/pageStatus');

const router = express.Router();

router.get('/sections/:tabId', (req, res) => {
  const groups = readJSON('groups.json') || {};
  res.json(groups[req.params.tabId] || []);
});

router.post('/sections/:tabId', (req, res) => {
  const groups = readJSON('groups.json') || {};
  const { tabId } = req.params;
  const { id, name } = req.body;

  if (!groups[tabId]) groups[tabId] = [];
  if (groups[tabId].find((group) => group.id === id)) {
    return res.status(400).json({ error: '组ID已存在' });
  }

  groups[tabId].push({ id, name });
  writeJSON('groups.json', groups);

  const pages = readJSON('pages.json') || {};
  if (!pages[id]) pages[id] = [];
  writeJSON('pages.json', pages);

  res.status(201).json({ success: true });
});

router.put('/sections/:tabId/order', (req, res, next) => {
  try {
    const groups = readJSON('groups.json') || {};
    const { tabId } = req.params;
    if (!groups[tabId]) return res.status(404).json({ error: '项目不存在' });

    groups[tabId] = reorderByIds(groups[tabId], req.body?.ids);
    writeJSON('groups.json', groups);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.put('/sections/:tabId/:groupId', (req, res) => {
  const groups = readJSON('groups.json') || {};
  const { tabId, groupId } = req.params;
  const { name } = req.body;

  if (!name) return res.status(400).json({ error: '名称不能为空' });
  if (!groups[tabId]) return res.status(404).json({ error: '项目不存在' });

  const group = groups[tabId].find((item) => item.id === groupId);
  if (!group) return res.status(404).json({ error: '组别不存在' });

  group.name = name;
  writeJSON('groups.json', groups);
  res.json({ success: true });
});

router.delete('/sections/:tabId/:groupId', (req, res) => {
  const groups = readJSON('groups.json') || {};
  const { tabId, groupId } = req.params;
  const groupList = groups[tabId] || [];
  const groupIndex = groupList.findIndex((group) => group.id === groupId);
  if (groupIndex < 0) return res.status(404).json({ error: '组别不存在' });

  const pages = readJSON('pages.json') || {};
  const contents = readJSON('pageContents.json') || {};
  const pageList = pages[groupId] || [];
  const pageContents = Object.fromEntries(pageList
    .filter((page) => contents[page.id])
    .map((page) => [page.id, contents[page.id]]));
  const dataGroup = getDataGroup(req.query.dataGroup);
  createRecycleItem({
    type: 'section',
    dataGroupId: dataGroup.id,
    dataGroupName: dataGroup.name,
    label: `组别「${groupList[groupIndex].name}」`,
    payload: {
      tabId,
      group: groupList[groupIndex],
      groupIndex,
      pages: pageList.map(normalizePage),
      contents: pageContents
    }
  });

  groups[tabId] = groupList.filter((group) => group.id !== groupId);
  writeJSON('groups.json', groups);

  if (pages[groupId]) {
    pages[groupId].forEach((page) => delete contents[page.id]);
    delete pages[groupId];
    writeJSON('pages.json', pages);
    writeJSON('pageContents.json', contents);
  }

  res.json({ success: true });
});

module.exports = router;
