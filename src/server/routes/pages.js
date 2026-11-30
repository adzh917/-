const express = require('express');
const { readJSON, writeJSON, getCurrentDataGroupId } = require('../storage/jsonStore');
const { pageMetadata } = require('../utils/metadata');
const { getAllPages } = require('../utils/pageIndex');
const { reorderByIds } = require('../utils/reorder');
const { normalizePage, normalizePageStatus, PAGE_STATUSES } = require('../storage/pageStatus');

const router = express.Router();

router.get('/pages/:groupId', (req, res) => {
  const pages = readJSON('pages.json') || {};
  const pageList = (pages[req.params.groupId] || []).map(normalizePage);
  res.json(req.query.view === 'readonly'
    ? pageList.filter((page) => page.status !== 'private')
    : pageList);
});

router.post('/pages/:groupId', (req, res) => {
  const pages = readJSON('pages.json') || {};
  const groups = readJSON('groups.json') || {};
  const { groupId } = req.params;
  const { id, title } = req.body;
  if (!Object.values(groups).flat().some((group) => group.id === groupId)) {
    return res.status(404).json({ error: '组别不存在', code: 'GROUP_NOT_FOUND' });
  }

  if (!pages[groupId]) pages[groupId] = [];
  if (pages[groupId].find((page) => page.id === id)) {
    return res.status(400).json({ error: 'Page ID already exists' });
  }

  pages[groupId].push({ id, title, status: 'draft', ...pageMetadata(req.body, getCurrentDataGroupId()), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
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

  if (normalizePageStatus(page.status) === 'final') return res.status(409).json({ error: '定稿条目受保护，请先改为未定稿' });
  page.title = title;
  page.updatedAt = new Date().toISOString();
  writeJSON('pages.json', pages);
  res.json({ success: true });
});

router.put('/pages/:groupId/:pageId/status', (req, res) => {
  const pages = readJSON('pages.json') || {};
  const { groupId, pageId } = req.params;
  const status = normalizePageStatus(req.body?.status);
  if (!PAGE_STATUSES.includes(req.body?.status)) return res.status(400).json({ error: '无效的条目标记' });
  if (!pages[groupId]) return res.status(404).json({ error: '组别不存在' });

  const page = pages[groupId].find((item) => item.id === pageId);
  if (!page) return res.status(404).json({ error: '条目不存在' });

  page.status = status;
  page.updatedAt = new Date().toISOString();
  writeJSON('pages.json', pages);
  res.json({ success: true, status });
});

router.put('/pages/:groupId/:pageId/meta', (req, res) => {
  const pages = readJSON('pages.json') || {};
  const page = (pages[req.params.groupId] || []).find((item) => item.id === req.params.pageId);
  if (!page) return res.status(404).json({ error: '条目不存在' });
  if (normalizePageStatus(page.status) === 'final') return res.status(409).json({ error: '定稿条目受保护，请先改为未定稿' });
  Object.assign(page, pageMetadata(req.body, getCurrentDataGroupId()), { updatedAt: new Date().toISOString() });
  writeJSON('pages.json', pages);
  res.json({ success: true, page: normalizePage(page) });
});

router.delete('/pages/:groupId/:pageId', (req, res) => {
  const pages = readJSON('pages.json') || {};
  const { groupId, pageId } = req.params;
  const pageList = pages[groupId] || [];
  if (!pageList.some((page) => page.id === pageId)) return res.status(404).json({ error: '条目不存在' });

  pages[groupId] = pageList.filter((page) => page.id !== pageId);
  writeJSON('pages.json', pages);

  const contents = readJSON('pageContents.json') || {};
  if (contents[pageId]) {
    delete contents[pageId];
    writeJSON('pageContents.json', contents);
  }

  res.json({ success: true });
});

router.get('/pageContent/:pageId', (req, res) => {
  const contents = readJSON('pageContents.json') || {};
  const pages = readJSON('pages.json') || {};
  const page = Object.values(pages).flat().find((item) => item.id === req.params.pageId);
  const isIntroPage = req.params.pageId === '__intro_page__';
  if (!isIntroPage && !page) {
    return res.status(404).json({ error: '条目不存在或不属于当前数据组', code: 'PAGE_NOT_FOUND' });
  }
  if (req.query.view === 'readonly' && normalizePageStatus(page?.status) === 'private') {
    return res.status(404).json({ error: '该条目未向只读端公开' });
  }
  const pageContent = contents[req.params.pageId] || { content: '<p>Empty</p>' };
  res.json({
    ...pageContent,
    title: page?.title || '',
    summary: page?.summary || '',
    cover: page?.cover || '',
    tags: Array.isArray(page?.tags) ? page.tags : [],
    status: normalizePageStatus(page?.status),
    dropCap: pageContent.dropCap !== false,
    paragraphIndent: pageContent.paragraphIndent !== false
  });
});

router.put('/pageContent/:pageId', (req, res) => {
  const contents = readJSON('pageContents.json') || {};
  const pages = readJSON('pages.json') || {};
  const page = Object.values(pages).flat().find((item) => item.id === req.params.pageId);
  const isIntroPage = req.params.pageId === '__intro_page__';
  if (!isIntroPage && !page) {
    return res.status(404).json({ error: '条目不存在或不属于当前数据组', code: 'PAGE_NOT_FOUND' });
  }
  if (normalizePageStatus(page?.status) === 'final') {
    return res.status(409).json({ error: '定稿条目受保护，请先改为未定稿后再编辑' });
  }
  const previous = contents[req.params.pageId] || {};
  contents[req.params.pageId] = {
    ...previous,
    content: req.body.content,
    markdown: typeof req.body.markdown === 'string' ? req.body.markdown : previous.markdown,
    dropCap: req.body.dropCap !== undefined ? req.body.dropCap !== false : previous.dropCap !== false,
    paragraphIndent: req.body.paragraphIndent !== undefined ? req.body.paragraphIndent !== false : previous.paragraphIndent !== false
  };
  if (page) {
    page.updatedAt = new Date().toISOString();
    writeJSON('pages.json', pages);
  }
  writeJSON('pageContents.json', contents);
  res.json({ success: true });
});

router.get('/allPages', (req, res) => {
  res.json(getAllPages({ includePrivate: req.query.view !== 'readonly' }));
});

module.exports = router;
