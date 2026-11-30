const express = require('express');
const { loadSnapshot, makeContextPack } = require('../utils/contextPack');

const router = express.Router();

router.get('/contextSnapshot', (req, res) => {
  res.json(loadSnapshot());
});

router.post('/contextPack', (req, res) => {
  res.json(makeContextPack(req.body || {}));
});

router.post('/contextExport', (req, res) => {
  const pack = makeContextPack(req.body || {});
  const groupId = pack.dataGroup?.id || 'data';
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `knowledge-context-${groupId}-${stamp}.txt`
    .replace(/[^A-Za-z0-9_.-]+/g, '-');

  res.set({
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`
  });
  res.send(`\uFEFF${pack.prompt || ''}`);
});

module.exports = router;
