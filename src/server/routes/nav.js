const express = require('express');
const { readJSON, writeJSON } = require('../storage/jsonStore');
const { reorderByIds } = require('../utils/reorder');
const { getDataGroup } = require('../storage/dataGroups');
const { createRecycleItem } = require('../storage/recycleBin');
const { normalizePage } = require('../storage/pageStatus');

const router = express.Router();

router.get('/nav', (req, res) => {
  res.json(readJSON('nav.json') || []);
});

router.post('/nav', (req, res) => {
  const nav = readJSON('nav.json') || [];
  const { id, name } = req.body;
  if (nav.find((tab) => tab.id === id)) return res.status(400).json({ error: 'ID已存在' });
  nav.push({ id, name });
  writeJSON('nav.json', nav);
  res.status(201).json({ success: true });
});

router.put('/nav/order', (req, res, next) => {
  try {
    const nav = readJSON('nav.json') || [];
    const reordered = reorderByIds(nav, req.body?.ids);
    writeJSON('nav.json', reordered);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.put('/nav/:id', (req, res) => {
  const nav = readJSON('nav.json') || [];
  const { id } = req.params;
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: '名称不能为空' });
  const tab = nav.find((item) => item.id === id);
  if (!tab) return res.status(404).json({ error: '项目不存在' });
  tab.name = name;
  writeJSON('nav.json', nav);
  res.json({ success: true });
});

router.delete('/nav/:id', (req, res) => {
  const { id } = req.params;
  const nav = readJSON('nav.json') || [];
  const tabIndex = nav.findIndex((tab) => tab.id === id);
  if (tabIndex < 0) return res.status(404).json({ error: '项目不存在' });

  const groups = readJSON('groups.json') || {};
  const pages = readJSON('pages.json') || {};
  const contents = readJSON('pageContents.json') || {};
  const tabGroups = groups[id] || [];
  const tabPages = Object.fromEntries(tabGroups.map((group) => [group.id, (pages[group.id] || []).map(normalizePage)]));
  const tabContents = {};
  for (const pageList of Object.values(tabPages)) {
    for (const page of pageList) {
      if (contents[page.id]) tabContents[page.id] = contents[page.id];
    }
  }
  const dataGroup = getDataGroup(req.query.dataGroup);
  createRecycleItem({
    type: 'tab',
    dataGroupId: dataGroup.id,
    dataGroupName: dataGroup.name,
    label: `项目「${nav[tabIndex].name}」`,
    payload: {
      tab: nav[tabIndex],
      tabIndex,
      groups: tabGroups,
      pages: tabPages,
      contents: tabContents
    }
  });

  writeJSON('nav.json', nav.filter((tab) => tab.id !== id));

  if (groups[id]) {
    const groupIds = groups[id].map((group) => group.id);
    groupIds.forEach((groupId) => {
      const pageList = pages[groupId] || [];
      pageList.forEach((page) => delete contents[page.id]);
      delete pages[groupId];
    });
    delete groups[id];
    writeJSON('groups.json', groups);
    writeJSON('pages.json', pages);
    writeJSON('pageContents.json', contents);
  }

  res.json({ success: true });
});

module.exports = router;
