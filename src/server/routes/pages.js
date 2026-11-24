const express = require('express');
const { readJSON, writeJSON } = require('../storage/jsonStore');
const { getAllPages } = require('../utils/pageIndex');

const router = express.Router();

router.get('/pages/:groupId', (req, res) => {
  const pages = readJSON('pages.json') || {};
  res.json(pages[req.params.groupId] || []);
});

router.post('/pages/:groupId', (req, res) => {
  const pages = readJSON('pages.json') || {};
  const { groupId } = req.params;
  const { id, title } = req.body;

  if (!pages[groupId]) pages[groupId] = [];
  if (pages[groupId].find((page) => page.id === id)) {
    return res.status(400).json({ error: '页面ID已存在' });
  }

  pages[groupId].push({ id, title });
  writeJSON('pages.json', pages);

  const contents = readJSON('pageContents.json') || {};
  if (!contents[id]) contents[id] = { content: '<p>新页面内容</p>', dropCap: true, paragraphIndent: true };
  writeJSON('pageContents.json', contents);

  res.status(201).json({ success: true });
});

router.put('/pages/:groupId/:pageId', (req, res) => {
  const pages = readJSON('pages.json') || {};
  const { groupId, pageId } = req.params;
  const { title } = req.body;

  if (!title) return res.status(400).json({ error: '标题不能为空' });
  if (!pages[groupId]) return res.status(404).json({ error: '组别不存在' });

  const page = pages[groupId].find((item) => item.id === pageId);
  if (!page) return res.status(404).json({ error: '页面不存在' });

  page.title = title;
  writeJSON('pages.json', pages);
  res.json({ success: true });
});

router.delete('/pages/:groupId/:pageId', (req, res) => {
  const pages = readJSON('pages.json') || {};
  const { groupId, pageId } = req.params;

  if (pages[groupId]) {
    pages[groupId] = pages[groupId].filter((page) => page.id !== pageId);
    writeJSON('pages.json', pages);
  }

  const contents = readJSON('pageContents.json') || {};
  if (contents[pageId]) {
    delete contents[pageId];
    writeJSON('pageContents.json', contents);
  }

  res.json({ success: true });
});

router.get('/pageContent/:pageId', (req, res) => {
  const contents = readJSON('pageContents.json') || {};
  const pageContent = contents[req.params.pageId] || { content: '<p>空</p>' };
  res.json({
    ...pageContent,
    dropCap: pageContent.dropCap !== false,
    paragraphIndent: pageContent.paragraphIndent !== false
  });
});

router.put('/pageContent/:pageId', (req, res) => {
  const contents = readJSON('pageContents.json') || {};
  const previous = contents[req.params.pageId] || {};
  contents[req.params.pageId] = {
    ...previous,
    content: req.body.content,
    dropCap: req.body.dropCap !== undefined ? req.body.dropCap !== false : previous.dropCap !== false,
    paragraphIndent: req.body.paragraphIndent !== undefined ? req.body.paragraphIndent !== false : previous.paragraphIndent !== false
  };
  writeJSON('pageContents.json', contents);
  res.json({ success: true });
});

router.get('/allPages', (req, res) => {
  res.json(getAllPages());
});

module.exports = router;
