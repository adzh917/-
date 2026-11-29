const express = require('express');
const { readJSON, writeJSON } = require('../storage/jsonStore');
const { reorderByIds } = require('../utils/reorder');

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

  if (groups[tabId]) {
    groups[tabId] = groups[tabId].filter((group) => group.id !== groupId);
    writeJSON('groups.json', groups);
  }

  const pages = readJSON('pages.json') || {};
  const contents = readJSON('pageContents.json') || {};
  if (pages[groupId]) {
    pages[groupId].forEach((page) => delete contents[page.id]);
    delete pages[groupId];
    writeJSON('pages.json', pages);
    writeJSON('pageContents.json', contents);
  }

  res.json({ success: true });
});

module.exports = router;
