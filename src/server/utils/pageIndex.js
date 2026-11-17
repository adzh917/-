const { readJSON } = require('../storage/jsonStore');

function getAllPages() {
  const groups = readJSON('groups.json') || {};
  const pagesData = readJSON('pages.json') || {};
  const result = [];

  for (const tabId in groups) {
    for (const group of groups[tabId]) {
      const pageList = pagesData[group.id] || [];
      for (const page of pageList) {
        result.push({
          tabId,
          groupId: group.id,
          groupName: group.name,
          pageId: page.id,
          title: page.title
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
    for (const page of pages[groupId]) {
      map[page.id] = page.title;
    }
  }
  return map;
}

module.exports = {
  getAllPages,
  getPageTitleMap
};
