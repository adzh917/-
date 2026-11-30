const { readJSON } = require('../storage/jsonStore');
const { normalizePage } = require('../storage/pageStatus');

function getAllPages({ includePrivate = true } = {}) {
  const groups = readJSON('groups.json') || {};
  const pagesData = readJSON('pages.json') || {};
  const nav = readJSON('nav.json') || [];
  const result = [];

  for (const tabId in groups) {
    for (const group of groups[tabId]) {
      const pageList = pagesData[group.id] || [];
      for (const rawPage of pageList) {
        const page = normalizePage(rawPage);
        if (!includePrivate && page.status === 'private') continue;
        result.push({
          tabId,
          tabName: nav.find((tab) => tab.id === tabId)?.name || '',
          groupId: group.id,
          groupName: group.name,
          pageId: page.id,
          title: page.title,
          status: page.status,
          summary: page.summary || '',
          cover: page.cover || '',
          tags: Array.isArray(page.tags) ? page.tags : [],
          createdAt: page.createdAt || null,
          updatedAt: page.updatedAt || null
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

function getCollectionSummary({ includePrivate = true } = {}) {
  const nav = readJSON('nav.json') || [];
  const groups = readJSON('groups.json') || {};
  const pages = getAllPages({ includePrivate });
  return {
    projects: nav.length,
    sections: nav.reduce((total, tab) => total + (groups[tab.id] || []).length, 0),
    entries: pages.length,
    final: pages.filter((page) => page.status === 'final').length,
    incomplete: pages.filter((page) => page.status === 'incomplete').length,
    private: pages.filter((page) => page.status === 'private').length,
    updatedAt: pages.map((page) => page.updatedAt).filter(Boolean).sort().at(-1) || null
  };
}

module.exports = {
  getAllPages,
  getCollectionSummary,
  getPageTitleMap
};
