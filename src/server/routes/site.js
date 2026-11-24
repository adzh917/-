const express = require('express');
const { readJSON, writeJSON } = require('../storage/jsonStore');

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
  res.json(readJSON('intro.json') || { content: '<p>欢迎来到知识库。</p>' });
});

router.put('/intro', (req, res) => {
  const { content } = req.body;
  writeJSON('intro.json', { content });
  res.json({ success: true });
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
