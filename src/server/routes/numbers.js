const express = require('express');
const { readJSON } = require('../storage/jsonStore');
const { getPageTitleMap } = require('../utils/pageIndex');

const router = express.Router();

function extractNumber(html) {
  const match = html.match(/([A-Z]{3}-[A-Z]{2}-\d{3,}\.\d+)/);
  return match ? match[0] : null;
}

function buildNumberIndex() {
  const contents = readJSON('pageContents.json') || {};
  const index = {};

  for (const pageId in contents) {
    const num = extractNumber(contents[pageId].content || '');
    if (num) {
      if (!index[num]) index[num] = [];
      index[num].push(pageId);
    }
  }

  return index;
}

router.get('/numbers', (req, res) => {
  const index = buildNumberIndex();
  const titles = getPageTitleMap();
  const result = {};

  for (const num in index) {
    result[num] = index[num].map((id) => ({
      pageId: id,
      title: titles[id] || '(无标题)'
    }));
  }

  res.json(result);
});

module.exports = router;
