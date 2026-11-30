const fs = require('fs');
const path = require('path');
const { DATA_GROUP_MARKER, getDataGroup, resolveDataGroupId } = require('../storage/dataGroups');
const { getCurrentDataDir, getCurrentDataGroupId, getCurrentView, readJSON } = require('../storage/jsonStore');
const { descriptionToHtml } = require('./description');

const DATA_FILES = [DATA_GROUP_MARKER, 'siteTitle.json', 'nav.json', 'groups.json', 'pages.json', 'pageContents.json'];

const cache = new Map();

function decodeEntities(text) {
  return String(text)
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function htmlToText(html) {
  if (!html) return '';
  return decodeEntities(String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' '));
}

function cleanText(text) {
  return String(text || '')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function estimateTokens(text) {
  return Math.max(1, Math.ceil(String(text || '').length / 4));
}

function currentGroup() {
  const group = getDataGroup(getCurrentDataGroupId());
  const { path: dataPath, ...publicGroup } = group;
  const marker = readJSON(DATA_GROUP_MARKER);
  if (!marker) return publicGroup;
  return {
    ...publicGroup,
    name: marker.name || publicGroup.name,
    description: typeof marker.description === 'string' ? marker.description : publicGroup.description,
    cover: typeof marker.cover === 'string' ? marker.cover : publicGroup.cover
  };
}

function cacheKey() {
  const dataDir = getCurrentDataDir();
  return DATA_FILES.map((name) => {
    const filePath = path.join(dataDir, name);
    if (!fs.existsSync(filePath)) return `${name}:missing`;
    const stat = fs.statSync(filePath);
    return `${name}:${stat.mtimeMs}:${stat.size}`;
  }).join('|');
}

function loadSnapshot() {
  const dataGroupId = resolveDataGroupId(getCurrentDataGroupId());
  const key = `${getCurrentView()}|${cacheKey()}`;
  const cached = cache.get(dataGroupId);
  if (cached && cached.key === key) return cached.value;

  const siteTitle = readJSON('siteTitle.json') || { title: '知识库' };
  const dataGroup = currentGroup();
  const nav = readJSON('nav.json') || [];
  const groups = readJSON('groups.json') || {};
  const pages = readJSON('pages.json') || {};
  const contents = readJSON('pageContents.json') || {};
  const documents = [];

  for (const tab of nav) {
    for (const group of groups[tab.id] || []) {
      for (const page of pages[group.id] || []) {
        const raw = contents[page.id] || {};
        const markdown = typeof raw.markdown === 'string' && raw.markdown.trim() ? raw.markdown : '';
        const text = cleanText(markdown || htmlToText(raw.content || ''));
        const pathParts = [siteTitle.title || '知识库', tab.name, group.name, page.title].filter(Boolean);
        documents.push({
          order: documents.length + 1,
          tabId: tab.id,
          tabName: tab.name,
          groupId: group.id,
          groupName: group.name,
          pageId: page.id,
          pageTitle: page.title,
          path: pathParts,
          text,
          markdown,
          html: raw.content || '',
          tokenEstimate: estimateTokens(text || markdown || raw.content || ''),
          charCount: text.length,
          preview: cleanText(text.slice(0, 900)),
          source: { tabId: tab.id, groupId: group.id, pageId: page.id }
        });
      }
    }
  }

  const value = {
    dataGroup,
    siteTitle: siteTitle.title || '知识库',
    introHtml: descriptionToHtml(dataGroup.description),
    introText: cleanText(dataGroup.description),
    stats: {
      tabs: nav.length,
      groups: Object.values(groups).reduce((total, list) => total + list.length, 0),
      pages: documents.length,
      chars: documents.reduce((total, doc) => total + doc.charCount, 0),
      tokens: documents.reduce((total, doc) => total + doc.tokenEstimate, 0)
    },
    documents
  };
  cache.set(dataGroupId, { key, value });
  return value;
}

function queryTokens(query) {
  const cleaned = String(query || '').replace(/[^\p{L}\p{N}\p{Script=Han}]+/gu, ' ').trim();
  const tokens = new Set();
  if (!cleaned) return [];
  for (const part of cleaned.split(/\s+/).filter(Boolean)) {
    tokens.add(part.toLowerCase());
    if (part.length > 4) for (let i = 0; i <= part.length - 2; i += 1) tokens.add(part.slice(i, i + 2).toLowerCase());
  }
  return [...tokens].filter((token) => token.length >= 2);
}

function scoreDocument(doc, query) {
  const normalizedQuery = String(query || '').toLowerCase().replace(/\s+/g, '');
  if (!normalizedQuery) return 0;
  const haystack = [doc.pageTitle, doc.groupName, doc.tabName, doc.path.join(' '), doc.preview, doc.text]
    .join(' ').toLowerCase().replace(/\s+/g, '');
  let score = haystack.includes(normalizedQuery) ? 100 : 0;
  for (const token of queryTokens(query)) if (haystack.includes(token)) score += Math.max(2, Math.min(token.length * 3, 18));
  if (`${doc.pageTitle} ${doc.groupName} ${doc.tabName}`.toLowerCase().replace(/\s+/g, '').includes(normalizedQuery)) score += 25;
  return score;
}

function filterDocuments(snapshot, scope = 'all', scopeId = '') {
  const docs = snapshot.documents;
  if (scope === 'all') return docs;
  if (scope === 'selected') {
    const selected = new Set((Array.isArray(scopeId) ? scopeId : [scopeId]).filter(Boolean));
    return docs.filter((doc) => selected.has(doc.pageId));
  }
  if (!scopeId) return docs;
  if (scope === 'page') return docs.filter((doc) => doc.pageId === scopeId);
  if (scope === 'group') return docs.filter((doc) => doc.groupId === scopeId);
  if (scope === 'tab') return docs.filter((doc) => doc.tabId === scopeId);
  return docs;
}

function focusedExcerpt(doc, query, maxChars) {
  const text = doc.text || '';
  if (!query || !text || maxChars <= 0 || text.length <= maxChars) return text;
  const hit = queryTokens(query).map((token) => text.toLowerCase().indexOf(token)).filter((index) => index >= 0).sort((a, b) => a - b)[0];
  if (hit === undefined) return text.slice(0, maxChars);
  const start = Math.max(0, hit - Math.floor(maxChars * 0.35));
  return `${start > 0 ? '[...]\n' : ''}${text.slice(start, start + maxChars)}${start + maxChars < text.length ? '\n[...]' : ''}`;
}

function contextTextForDoc(doc, query, contentMode, maxCharsPerDoc) {
  const text = doc.text || '';
  if (contentMode === 'focused') {
    const content = focusedExcerpt(doc, query, maxCharsPerDoc);
    return { content, truncated: content.length < text.length };
  }
  if (contentMode === 'preview') {
    const limit = maxCharsPerDoc > 0 ? Math.min(maxCharsPerDoc, 1200) : 1200;
    return { content: text.slice(0, limit), truncated: text.length > limit };
  }
  if (maxCharsPerDoc <= 0 || text.length <= maxCharsPerDoc) return { content: text, truncated: false };
  return { content: text.slice(0, maxCharsPerDoc), truncated: true };
}

function makeContextPack(options = {}) {
  const scope = options.scope || 'all';
  const scopeIds = Array.isArray(options.scopeIds) ? options.scopeIds : [];
  const scopeId = scope === 'selected' ? scopeIds : String(options.scopeId || '');
  const query = String(options.query || '');
  const includeIntro = options.includeIntro !== false;
  const contentMode = options.contentMode || 'full';
  const sortMode = options.sortMode || 'source';
  const pageId = String(options.pageId || '');
  const topK = Math.max(1, Math.min(10000, Number.isFinite(Number(options.topK)) ? Number(options.topK) : 30));
  const maxCharsPerDoc = Math.max(0, Math.min(1000000, Number(options.maxCharsPerDoc) || 0));
  const promptBudgetChars = Math.max(0, Math.min(2000000, Number(options.promptBudgetChars) || 0));
  const snapshot = loadSnapshot();
  let docs = filterDocuments(snapshot, scope, scopeId);
  if (pageId) {
    const currentPage = snapshot.documents.find((doc) => doc.pageId === pageId);
    if (currentPage && !docs.some((doc) => doc.pageId === pageId)) docs = [currentPage, ...docs];
  }
  const ranked = [...docs].map((doc) => ({ ...doc, score: scoreDocument(doc, query) }))
    .sort((a, b) => (sortMode === 'relevance' && query ? b.score - a.score : a.order - b.order))
    .slice(0, topK);
  const selected = [];
  let usedChars = 0;
  for (const doc of ranked) {
    const { content, truncated } = contextTextForDoc(doc, query, contentMode, maxCharsPerDoc);
    const header = `[#${selected.length + 1}] ${doc.path.join(' / ')}\npageId: ${doc.pageId}\n`;
    let body = content || '(empty page)';
    let block = `${header}${body}${truncated ? '\n[TRUNCATED BY PER-PAGE LIMIT]' : ''}`;
    if (promptBudgetChars > 0 && usedChars + block.length > promptBudgetChars) {
      const remaining = promptBudgetChars - usedChars - header.length - 80;
      if (remaining <= 200) break;
      body = body.slice(0, remaining);
      block = `${header}${body}\n[TRUNCATED BY GLOBAL PROMPT BUDGET]`;
    }
    usedChars += block.length;
    selected.push({ index: selected.length + 1, order: doc.order, pageId: doc.pageId, title: doc.pageTitle, path: doc.path, score: doc.score, tokenEstimate: estimateTokens(block), charCount: doc.charCount, includedChars: block.length, truncated: block.includes('[TRUNCATED'), excerpt: body.slice(0, 1200), content: body, block });
    if (promptBudgetChars > 0 && usedChars >= promptBudgetChars) break;
  }
  const introBlock = includeIntro && snapshot.introText ? `Global intro:\n${snapshot.introText}\n\n` : '';
  const prompt = `You are a knowledge-base assistant.\nAnswer only from the provided context. If the context is insufficient, say so clearly. Do not invent facts.\nWhen possible, cite source markers such as [#1], [#2].\n\n${introBlock}Context:\n${selected.map((item) => item.block).join('\n\n---\n\n')}\n\nUser question:\n${query || '(empty question)'}`.trim();
  return { dataGroup: snapshot.dataGroup, siteTitle: snapshot.siteTitle, stats: snapshot.stats, query, scope, scopeId: scope === 'selected' ? '' : scopeId, scopeIds: scope === 'selected' ? scopeIds : [], pageId, topK: selected.length, contentMode, sortMode, maxCharsPerDoc, promptBudgetChars, charEstimate: prompt.length, tokenEstimate: estimateTokens(prompt), prompt, selected: selected.map(({ block, content, ...item }) => item) };
}

module.exports = { loadSnapshot, makeContextPack };
