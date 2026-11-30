const crypto = require('crypto');
const { readJSON } = require('../storage/jsonStore');

function findPage(pages, pageId) {
  for (const [groupId, pageList] of Object.entries(pages || {})) {
    if (!Array.isArray(pageList)) continue;
    const index = pageList.findIndex((page) => page.id === pageId);
    if (index >= 0) return { groupId, index, page: pageList[index], list: pageList };
  }
  return null;
}

function pageBaseHash(page, content) {
  const payload = {
    id: String(page?.id || ''),
    title: String(page?.title || ''),
    status: String(page?.status || 'draft'),
    summary: String(page?.summary || ''),
    tags: Array.isArray(page?.tags) ? page.tags.map((tag) => String(tag)) : [],
    cover: String(page?.cover || ''),
    content: {
      content: String(content?.content || ''),
      markdown: String(content?.markdown || ''),
      dropCap: content?.dropCap === true,
      paragraphIndent: content?.paragraphIndent === true
    }
  };
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function getPageState(pageId) {
  const pages = readJSON('pages.json') || {};
  const entry = findPage(pages, pageId);
  if (!entry) return null;
  const contents = readJSON('pageContents.json') || {};
  const content = contents[pageId] || {};
  return {
    page: entry.page,
    groupId: entry.groupId,
    content,
    baseHash: pageBaseHash(entry.page, content)
  };
}

module.exports = {
  findPage,
  getPageState,
  pageBaseHash
};
