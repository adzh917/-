const express = require('express');
const { getCurrentDataGroupId, readJSON, writeJSON } = require('../storage/jsonStore');
const { getDataGroup, updateDataGroup } = require('../storage/dataGroups');
const { descriptionToHtml, htmlToDescription } = require('../utils/description');

const router = express.Router();

router.get('/siteTitle', (req, res) => {
  res.json(readJSON('siteTitle.json') || { title: '知识库' });
});

router.put('/siteTitle', (req, res) => {
  const { title } = req.body;
  if (!title) return res.status(400).json({ error: '标题不能为空' });
  writeJSON('siteTitle.json', { title });
  res.json({ success: true, title });
});

router.get('/intro', (req, res) => {
  const group = getDataGroup(getCurrentDataGroupId());
  res.json({ content: descriptionToHtml(group.description) });
});

router.put('/intro', async (req, res, next) => {
  if (typeof req.body?.content !== 'string') return res.status(400).json({ error: '简介必须是文本' });
  try {
    const description = await htmlToDescription(req.body.content);
    updateDataGroup(getCurrentDataGroupId(), { description });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.get('/siteAppearance', (req, res) => {
  const appearance = readJSON('siteAppearance.json') || {};
  res.json({
    useSpecialLogo: appearance.useSpecialLogo === true
  });
});

router.put('/siteAppearance', (req, res) => {
  const appearance = {
    useSpecialLogo: req.body.useSpecialLogo === true
  };
  writeJSON('siteAppearance.json', appearance);
  res.json({ success: true, ...appearance });
});

module.exports = router;
