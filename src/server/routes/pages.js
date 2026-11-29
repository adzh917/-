const express = require('express');
const { readJSON, writeJSON } = require('../storage/jsonStore');
const { getAllPages } = require('../utils/pageIndex');
const { reorderByIds } = require('../utils/reorder');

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
    return res.status(400).json({ error: 'Page ID already exists' });
  }

  pages[groupId].push({ id, title });
  writeJSON('pages.json', pages);

  const contents = readJSON('pageContents.json') || {};
  if (!contents[id]) {
    contents[id] = {
      content: '<p>New page content</p>',
      markdown: 'New page content',
      dropCap: true,
      paragraphIndent: true
    };
  }
  writeJSON('pageContents.json', contents);

  res.status(201).json({ success: true });
});

router.put('/pages/:groupId/order', (req, res, next) => {
  try {
    const pages = readJSON('pages.json') || {};
    const { groupId } = req.params;
    if (!pages[groupId]) return res.status(404).json({ error: '组别不存在' });

    pages[groupId] = reorderByIds(pages[groupId], req.body?.ids);
    writeJSON('pages.json', pages);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.put('/pages/:groupId/:pageId', (req, res) => {
  const pages = readJSON('pages.json') || {};
  const { groupId, pageId } = req.params;
  const { title } = req.body;

  if (!title) return res.status(400).json({ error: 'Title cannot be empty' });
  if (!pages[groupId]) return res.status(404).json({ error: 'Group does not exist' });

  const page = pages[groupId].find((item) => item.id === pageId);
  if (!page) return res.status(404).json({ error: 'Page does not exist' });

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
  const pageContent = contents[req.params.pageId] || { content: '<p>Empty</p>' };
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
    markdown: typeof req.body.markdown === 'string' ? req.body.markdown : previous.markdown,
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
