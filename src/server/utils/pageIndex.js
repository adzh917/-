const { readJSON } = require('../storage/jsonStore');
const { normalizePage } = require('../storage/pageStatus');

function getAllPages({ includePrivate = true } = {}) {
  const groups = readJSON('groups.json') || {};
  const pagesData = readJSON('pages.json') || {};
  const result = [];

  for (const tabId in groups) {
    for (const group of groups[tabId]) {
      const pageList = pagesData[group.id] || [];
      for (const rawPage of pageList) {
        const page = normalizePage(rawPage);
        if (!includePrivate && page.status === 'private') continue;
        result.push({
          tabId,
          groupId: group.id,
          groupName: group.name,
          pageId: page.id,
          title: page.title,
          status: page.status
        });
      }
    }
  }

  return result;
}

function getPageTitleMap() {
  const pages = readJSON('pages.json') || {};
  const map = {};
  for (const groupId in pages) {
    for (const rawPage of pages[groupId]) {
      const page = normalizePage(rawPage);
      map[page.id] = page.title;
    }
  }
  return map;
}

module.exports = {
  getAllPages,
  getPageTitleMap
};
