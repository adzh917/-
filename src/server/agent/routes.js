const express = require('express');
const { getDataGroup, listDataGroups } = require('../storage/dataGroups');
const {
  getCurrentDataGroupId,
  readJSON,
  runWithDataGroup,
  writeJSON
} = require('../storage/jsonStore');
const { getAllPages } = require('../utils/pageIndex');
const { normalizePage, normalizePageStatus, PAGE_STATUSES } = require('../storage/pageStatus');
const { pageMetadata, text } = require('../utils/metadata');
const { requireAgentToken } = require('./auth');
const { renderMarkdown } = require('./markdown');
const { findPage, getPageState, pageBaseHash } = require('./pageState');
const versionStore = require('../version/store');

const router = express.Router();

function httpError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function requestedGroup(req) {
  return String(req.query.dataGroup || req.get('X-Data-Group') || '').trim();
}

function slugId(value, prefix) {
  const slug = String(value || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w\u4e00-\u9fff-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `${prefix}-${slug || Date.now().toString(36)}`;
}

function explicitId(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const clean = raw.replace(/[^\w\u4e00-\u9fff-]/g, '').slice(0, 80);
  if (!clean) throw httpError(400, 'ID 不能为空或包含非法字符', 'INVALID_ID');
  return clean;
}

function uniqueId(candidate, exists) {
  let id = candidate;
  let index = 2;
  while (exists(id)) {
    id = `${candidate}-${index}`;
    index += 1;
  }
  return id;
}

function requireConfirmation(body) {
  if (body?.confirmed !== true) {
    throw httpError(400, '创建结构前必须由用户确认；请传 confirmed: true', 'USER_CONFIRMATION_REQUIRED');
  }
}

function actorName(req) {
  return String(req.get('X-KB-Actor') || 'agent').trim().slice(0, 120) || 'agent';
}

async function commitMutation(dataGroupId, req, mutate, defaultMessage) {
  return versionStore.withWriteLock(dataGroupId, () => {
    const status = versionStore.getVersionStatus(dataGroupId);
    const baseCommit = String(req.body?.baseCommit || '').trim();
    if (baseCommit && baseCommit !== status.draft.id) {
      throw httpError(409, '草稿头已变化，请重新读取后再提交', 'STALE_BASE_COMMIT');
    }

    const nav = readJSON('nav.json') || [];
    const groups = readJSON('groups.json') || {};
    const pages = readJSON('pages.json') || {};
    const contents = readJSON('pageContents.json') || {};
    const before = {
      nav: JSON.parse(JSON.stringify(nav)),
      groups: JSON.parse(JSON.stringify(groups)),
      pages: JSON.parse(JSON.stringify(pages)),
      contents: JSON.parse(JSON.stringify(contents))
    };
    const result = mutate({ nav, groups, pages, contents });
    let wrote = false;
    let committed = false;
    try {
      writeJSON('nav.json', nav);
      writeJSON('groups.json', groups);
      writeJSON('pages.json', pages);
      writeJSON('pageContents.json', contents);
      wrote = true;
      const message = text(req.body?.message, 500) || defaultMessage(result);
      const commit = versionStore.commitDraftChange(dataGroupId, {
        message,
        author: actorName(req),
        actorType: 'agent',
        request: { method: req.method, path: req.originalUrl.split('?')[0] }
      });
      if (!commit) throw httpError(409, '内容没有实际变化，没有生成新提交', 'NO_CHANGES');
      committed = true;
      return { result, commit };
    } catch (error) {
      if (wrote && !committed) {
        try {
          writeJSON('nav.json', before.nav);
          writeJSON('groups.json', before.groups);
          writeJSON('pages.json', before.pages);
          writeJSON('pageContents.json', before.contents);
        } catch {
          // Keep the original error.
        }
      }
      throw error;
    }
  });
}

function mutationResponse(res, dataGroupId, result) {
  res.set('X-KB-Commit', result.commit.id);
  res.json({
    success: true,
    dataGroup: dataGroupId,
    commit: {
      id: result.commit.id,
      shortId: result.commit.shortId,
      message: result.commit.message,
      status: 'pending'
    },
    created: result.result,
    reviewPath: `/#/versions/${encodeURIComponent(result.commit.id)}?dataGroup=${encodeURIComponent(dataGroupId)}`
  });
}

function pageSnippet(markdown, query) {
  const textValue = String(markdown || '');
  if (!query) return textValue.replace(/\s+/g, ' ').slice(0, 160);
  const index = textValue.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
  if (index < 0) return textValue.replace(/\s+/g, ' ').slice(0, 160);
  const start = Math.max(0, index - 60);
  const snippet = textValue.slice(start, start + 180).replace(/\s+/g, ' ');
  return `${start > 0 ? '…' : ''}${snippet}${start + 180 < textValue.length ? '…' : ''}`;
}

function searchPages(query, limit) {
  const normalized = String(query || '').trim();
  if (!normalized) return [];
  const needle = normalized.toLocaleLowerCase();
  const contents = readJSON('pageContents.json') || {};
  const results = [];
  for (const page of getAllPages({ includePrivate: true })) {
    const content = contents[page.pageId] || {};
    const markdown = String(content.markdown || '');
    const title = String(page.title || '');
    const summary = String(page.summary || '');
    const tags = Array.isArray(page.tags) ? page.tags.join(' ') : '';
    const haystack = `${title}\n${summary}\n${tags}\n${markdown}`.toLocaleLowerCase();
    if (!haystack.includes(needle)) continue;
    let score = 0;
    if (title.toLocaleLowerCase().includes(needle)) score += 10;
    if (tags.toLocaleLowerCase().includes(needle)) score += 6;
    if (summary.toLocaleLowerCase().includes(needle)) score += 4;
    const occurrences = markdown.toLocaleLowerCase().split(needle).length - 1;
    score += Math.min(occurrences, 20);
    results.push({
      pageId: page.pageId,
      title: page.title,
      status: page.status,
      summary: page.summary,
      tags: page.tags,
      tabId: page.tabId,
      tabName: page.tabName,
      groupId: page.groupId,
      groupName: page.groupName,
      score,
      snippet: pageSnippet(markdown, normalized)
    });
  }
  results.sort((a, b) => b.score - a.score || String(a.title).localeCompare(String(b.title), 'zh-CN'));
  return results.slice(0, limit);
}

router.use(requireAgentToken);
router.get('/v1/groups', (req, res) => {
  res.json({
    groups: listDataGroups().map(({ path, ...group }) => ({
      id: group.id,
      name: group.name,
      description: group.description || '',
      cover: group.cover || '',
      isDefault: group.isDefault === true
    }))
  });
});
router.use((req, res, next) => {
  const dataGroupId = requestedGroup(req);
  if (!dataGroupId) return res.status(400).json({ error: '必须显式指定 dataGroup', code: 'AGENT_DATA_GROUP_REQUIRED' });
  const group = getDataGroup(dataGroupId);
  if (!group || group.id !== dataGroupId) return res.status(404).json({ error: '数据组不存在', code: 'UNKNOWN_DATA_GROUP' });
  runWithDataGroup(group.id, next, { view: 'draft' });
});

router.post('/v1/create-project', async (req, res, next) => {
  try {
    requireConfirmation(req.body);
    const dataGroupId = getCurrentDataGroupId();
    const name = text(req.body?.name, 120);
    if (!name) return res.status(400).json({ error: '项目名称不能为空', code: 'EMPTY_PROJECT_NAME' });
    const explicit = explicitId(req.body?.id);
    const result = await commitMutation(dataGroupId, req, ({ nav }) => {
      const exists = (id) => nav.some((tab) => tab.id === id);
      const id = explicit || uniqueId(slugId(name, 'tab'), exists);
      if (explicit && exists(id)) throw httpError(409, '项目 ID 已存在', 'PROJECT_EXISTS');
      const project = { id, name };
      nav.push(project);
      return { project };
    }, (result) => `Agent 创建项目「${result.project.name}」`);
    mutationResponse(res, dataGroupId, result);
  } catch (error) {
    next(error);
  }
});

router.post('/v1/create-group', async (req, res, next) => {
  try {
    requireConfirmation(req.body);
    const dataGroupId = getCurrentDataGroupId();
    const name = text(req.body?.name, 120);
    const tabId = String(req.body?.tabId || '').trim();
    if (!name) return res.status(400).json({ error: '组别名称不能为空', code: 'EMPTY_GROUP_NAME' });
    if (!tabId) return res.status(400).json({ error: '缺少 tabId', code: 'TAB_ID_REQUIRED' });
    const explicit = explicitId(req.body?.id);
    const result = await commitMutation(dataGroupId, req, ({ nav, groups }) => {
      if (!nav.some((tab) => tab.id === tabId)) throw httpError(404, '项目不存在', 'PROJECT_NOT_FOUND');
      const allGroups = Object.values(groups).flat();
      const exists = (id) => allGroups.some((group) => group.id === id);
      const id = explicit || uniqueId(slugId(name, 'group'), exists);
      if (explicit && exists(id)) throw httpError(409, '组别 ID 已存在', 'GROUP_EXISTS');
      if (!Array.isArray(groups[tabId])) groups[tabId] = [];
      const group = { id, name };
      groups[tabId].push(group);
      return { group, tabId };
    }, (result) => `Agent 创建组别「${result.group.name}」`);
    mutationResponse(res, dataGroupId, result);
  } catch (error) {
    next(error);
  }
});

router.post('/v1/create-page', async (req, res, next) => {
  try {
    requireConfirmation(req.body);
    const dataGroupId = getCurrentDataGroupId();
    const title = text(req.body?.title, 200);
    const groupId = String(req.body?.groupId || '').trim();
    if (!title) return res.status(400).json({ error: '条目标题不能为空', code: 'EMPTY_PAGE_TITLE' });
    if (!groupId) return res.status(400).json({ error: '缺少 groupId', code: 'GROUP_ID_REQUIRED' });
    const markdown = typeof req.body?.markdown === 'string' ? req.body.markdown : '';
    const meta = req.body?.meta && typeof req.body.meta === 'object' ? req.body.meta : {};
    if (meta.status !== undefined && !PAGE_STATUSES.includes(meta.status)) {
      return res.status(400).json({ error: '无效的条目标记', code: 'INVALID_PAGE_STATUS' });
    }
    if (meta.status === 'final') {
      return res.status(409).json({ error: 'Agent 不能直接创建定稿条目', code: 'FINAL_PAGE_LOCKED' });
    }
    const explicit = explicitId(req.body?.id || req.body?.pageId);
    const result = await commitMutation(dataGroupId, req, ({ groups, pages, contents }) => {
      if (!Object.values(groups).flat().some((group) => group.id === groupId)) {
        throw httpError(404, '组别不存在', 'GROUP_NOT_FOUND');
      }
      const allPages = Object.values(pages).flat();
      const exists = (id) => allPages.some((page) => page.id === id);
      const id = explicit || uniqueId(slugId(title, 'page'), exists);
      if (id === '__intro_page__') throw httpError(400, '不能使用介绍页 ID', 'RESERVED_PAGE_ID');
      if (explicit && exists(id)) throw httpError(409, '条目 ID 已存在', 'PAGE_EXISTS');
      if (!Array.isArray(pages[groupId])) pages[groupId] = [];
      const now = new Date().toISOString();
      const page = {
        id,
        title,
        status: normalizePageStatus(meta.status),
        summary: '',
        cover: '',
        tags: [],
        createdAt: now,
        updatedAt: now,
        ...pageMetadata(meta, dataGroupId)
      };
      pages[groupId].push(page);
      contents[id] = {
        content: renderMarkdown(markdown),
        markdown
      };
      return { page: normalizePage(page), groupId };
    }, (result) => `Agent 创建条目「${result.page.title}」`);
    mutationResponse(res, dataGroupId, result);
  } catch (error) {
    next(error);
  }
});

router.get('/v1/catalog', (req, res, next) => {
  try {
    const dataGroupId = getCurrentDataGroupId();
    const marker = readJSON('data-group.json') || {};
    const liveGroup = getDataGroup(dataGroupId);
    const nav = readJSON('nav.json') || [];
    const groups = readJSON('groups.json') || {};
    const pages = getAllPages({ includePrivate: true });
    res.json({
      dataGroup: {
        id: dataGroupId,
        name: marker.name || liveGroup.name,
        description: marker.description || liveGroup.description || ''
      },
      tabs: nav.map((tab) => ({
        id: tab.id,
        name: tab.name,
        groups: (groups[tab.id] || []).map((group) => ({
          id: group.id,
          name: group.name,
          pageCount: pages.filter((page) => page.groupId === group.id).length
        }))
      })),
      pages: pages.map((page) => ({
        pageId: page.pageId,
        title: page.title,
        status: page.status,
        summary: page.summary,
        tags: page.tags,
        cover: page.cover,
        tabId: page.tabId,
        tabName: page.tabName,
        groupId: page.groupId,
        groupName: page.groupName,
        updatedAt: page.updatedAt
      }))
    });
  } catch (error) {
    next(error);
  }
});

router.get('/v1/page/:pageId', (req, res, next) => {
  try {
    const state = getPageState(req.params.pageId);
    if (!state) return res.status(404).json({ error: '条目不存在', code: 'PAGE_NOT_FOUND' });
    const page = normalizePage(state.page);
    res.json({
      pageId: page.id,
      groupId: state.groupId,
      title: page.title,
      status: page.status,
      summary: page.summary || '',
      tags: Array.isArray(page.tags) ? page.tags : [],
      cover: page.cover || '',
      markdown: String(state.content.markdown || ''),
      baseHash: state.baseHash,
      updatedAt: page.updatedAt || null
    });
  } catch (error) {
    next(error);
  }
});

router.get('/v1/status', (req, res, next) => {
  try {
    const dataGroupId = getCurrentDataGroupId();
    const status = versionStore.getVersionStatus(dataGroupId);
    res.json({
      dataGroup: status.dataGroup,
      draftId: status.draft.id,
      approvedId: status.approved.id,
      pendingCount: status.pendingCount,
      drift: status.drift,
      changedPages: status.changedPages,
      changedUploads: status.changedUploads
    });
  } catch (error) {
    next(error);
  }
});

router.get('/v1/search', (req, res, next) => {
  try {
    const query = String(req.query.q || '').trim();
    if (!query) return res.status(400).json({ error: '缺少查询词 q', code: 'SEARCH_QUERY_REQUIRED' });
    const limit = Math.max(1, Math.min(30, Number(req.query.limit) || 10));
    res.json({ query, results: searchPages(query, limit) });
  } catch (error) {
    next(error);
  }
});

router.post('/v1/context', (req, res, next) => {
  try {
    const dataGroupId = getCurrentDataGroupId();
    const maxChars = Math.max(1000, Math.min(600000, Number(req.body?.maxChars) || 12000));
    const all = req.body?.all === true;
    const requestedIds = Array.isArray(req.body?.pageIds)
      ? [...new Set(req.body.pageIds.map((id) => String(id)).filter(Boolean))].slice(0, 500)
      : [];
    const query = String(req.body?.query || '').trim();
    if (!all && !requestedIds.length && !query) {
      return res.status(400).json({ error: '请提供 all、pageIds 或 query', code: 'CONTEXT_SCOPE_REQUIRED' });
    }

    const pages = getAllPages({ includePrivate: true });
    const pageMap = new Map(pages.map((page) => [page.pageId, page]));
    const contents = readJSON('pageContents.json') || {};
    const selected = all
      ? pages
      : (requestedIds.length
        ? requestedIds.map((pageId) => pageMap.get(pageId)).filter(Boolean)
        : searchPages(query, 8).map((result) => pageMap.get(result.pageId)).filter(Boolean));

    const marker = readJSON('data-group.json') || {};
    const liveGroup = getDataGroup(dataGroupId);
    const lines = [`# 数据组：${marker.name || liveGroup.name}`];
    if (marker.description || liveGroup.description) {
      lines.push('', String(marker.description || liveGroup.description));
    }
    const sources = [];
    let used = lines.join('\n').length;
    for (const page of selected) {
      const markdown = String(contents[page.pageId]?.markdown || '');
      const header = `\n\n## ${page.title || page.pageId}\n\n来源：${page.pageId}\n\n`;
      const remaining = maxChars - used - header.length;
      if (remaining <= 0) break;
      const body = markdown.slice(0, remaining);
      lines.push(header, body);
      used += header.length + body.length;
      sources.push({
        pageId: page.pageId,
        title: page.title,
        status: page.status,
        groupId: page.groupId,
        groupName: page.groupName,
        truncated: body.length < markdown.length
      });
      if (used >= maxChars) break;
    }

    res.json({
      dataGroup: { id: dataGroupId, name: marker.name || liveGroup.name },
      all,
      context: lines.join('\n'),
      sources,
      selectedCount: selected.length,
      returnedCount: sources.length,
      truncated: sources.length < selected.length || sources.some((source) => source.truncated),
      usedChars: used,
      maxChars
    });
  } catch (error) {
    next(error);
  }
});

router.post('/v1/brief', (req, res, next) => {
  try {
    const dataGroupId = getCurrentDataGroupId();
    const maxChars = Math.max(4000, Math.min(600000, Number(req.body?.maxChars) || 120000));
    const marker = readJSON('data-group.json') || {};
    const liveGroup = getDataGroup(dataGroupId);
    const nav = readJSON('nav.json') || [];
    const groups = readJSON('groups.json') || {};
    const pages = getAllPages({ includePrivate: true });
    const contents = readJSON('pageContents.json') || {};
    const name = marker.name || liveGroup.name;

    const structureLines = [
      `数据组：${name}（${dataGroupId}）`,
      marker.description || liveGroup.description || '',
      '',
      '知识结构：'
    ].filter((line, index) => line || index === 2);
    for (const tab of nav) {
      structureLines.push(`- 项目：${tab.name}（${tab.id}）`);
      for (const group of groups[tab.id] || []) {
        structureLines.push(`  - 组别：${group.name}（${group.id}）`);
        for (const page of pages.filter((item) => item.groupId === group.id)) {
          structureLines.push(`    - 条目：${page.title}（${page.pageId}，${page.status}）`);
        }
      }
    }

    const header = [
      '你在为本地知识库写作，必须使用 kb 工具读取和提交。',
      `当前数据组：${name}（${dataGroupId}）`,
      '工作规则：',
      '1. 修改前必须 read_page 获取 baseHash；提交时回传 baseHash。',
      '2. commit 只生成待审批草稿，不要声称已发布，也不要尝试 approve/reject/rollback。',
      '3. 定稿条目不能修改；不要直接改 JSON 或数据目录。',
      '4. 需要创建项目/组别/条目时，先获得用户明确同意，再调用 create_* 并传 confirmed=true。',
      '',
      '知识结构：',
      ...structureLines.slice(structureLines.indexOf('知识结构：') + 1),
      '',
      '数据组上下文：'
    ];
    const sources = [];
    let used = header.join('\n').length;
    const lines = [...header];
    for (const page of pages) {
      const markdown = String(contents[page.pageId]?.markdown || '');
      const pageHeader = `\n\n## ${page.title || page.pageId}\n\n来源：${page.pageId}\n\n`;
      const remaining = maxChars - used - pageHeader.length;
      if (remaining <= 0) break;
      const body = markdown.slice(0, remaining);
      lines.push(pageHeader, body);
      used += pageHeader.length + body.length;
      sources.push({
        pageId: page.pageId,
        title: page.title,
        status: page.status,
        groupId: page.groupId,
        truncated: body.length < markdown.length
      });
      if (used >= maxChars) break;
    }

    res.json({
      dataGroup: { id: dataGroupId, name },
      systemPrompt: lines.join('\n'),
      structure: structureLines,
      sources,
      selectedCount: pages.length,
      returnedCount: sources.length,
      truncated: sources.length < pages.length || sources.some((source) => source.truncated),
      usedChars: used,
      maxChars
    });
  } catch (error) {
    next(error);
  }
});

router.post('/v1/commit', async (req, res, next) => {
  const dataGroupId = getCurrentDataGroupId();
  const changes = Array.isArray(req.body?.changes) ? req.body.changes : null;
  if (!changes || changes.length === 0) return res.status(400).json({ error: 'changes 不能为空', code: 'AGENT_CHANGES_REQUIRED' });
  if (changes.length > 20) return res.status(400).json({ error: '一次最多提交 20 个条目', code: 'AGENT_TOO_MANY_CHANGES' });

  try {
    const result = await versionStore.withWriteLock(dataGroupId, () => {
      const status = versionStore.getVersionStatus(dataGroupId);
      const baseCommit = String(req.body?.baseCommit || '').trim();
      if (baseCommit && baseCommit !== status.draft.id) {
        throw httpError(409, '草稿头已变化，请重新读取后再提交', 'STALE_BASE_COMMIT');
      }

      const pages = readJSON('pages.json') || {};
      const contents = readJSON('pageContents.json') || {};
      const pagesBefore = JSON.parse(JSON.stringify(pages));
      const contentsBefore = JSON.parse(JSON.stringify(contents));
      const seen = new Set();
      const applied = [];

      for (const change of changes) {
        const pageId = String(change?.pageId || '').trim();
        if (!pageId) throw httpError(400, 'pageId 不能为空', 'PAGE_ID_REQUIRED');
        if (seen.has(pageId)) throw httpError(400, '同一个条目不能在本次提交中重复出现', 'DUPLICATE_PAGE');
        seen.add(pageId);
        if (typeof change.markdown !== 'string') throw httpError(400, 'markdown 必须是字符串', 'MARKDOWN_REQUIRED');

        const entry = findPage(pages, pageId);
        if (!entry) throw httpError(404, `条目不存在：${pageId}`, 'PAGE_NOT_FOUND');
        const page = entry.page;
        const currentContent = contents[pageId] || {};
        if (normalizePageStatus(page.status) === 'final') {
          throw httpError(409, `条目「${page.title || pageId}」已定稿，Agent 不能直接修改`, 'FINAL_PAGE_LOCKED');
        }

        const expectedHash = String(change.baseHash || '').trim();
        if (!expectedHash) throw httpError(400, '每个条目都必须提供 baseHash', 'BASE_HASH_REQUIRED');
        const currentHash = pageBaseHash(page, currentContent);
        if (currentHash !== expectedHash) {
          throw httpError(409, `条目「${page.title || pageId}」已在别处修改，请重新读取`, 'PAGE_CONFLICT');
        }

        const meta = change.meta && typeof change.meta === 'object' ? change.meta : {};
        if (meta.status !== undefined) {
          if (!PAGE_STATUSES.includes(meta.status)) throw httpError(400, '无效的条目标记', 'INVALID_PAGE_STATUS');
          if (meta.status === 'final') throw httpError(409, 'Agent 不能直接把条目标记为定稿', 'FINAL_PAGE_LOCKED');
          page.status = normalizePageStatus(meta.status);
        }
        if (meta.title !== undefined) {
          const title = text(meta.title, 200);
          if (!title) throw httpError(400, '条目标题不能为空', 'EMPTY_PAGE_TITLE');
          page.title = title;
        }
        Object.assign(page, pageMetadata(meta, dataGroupId));
        page.updatedAt = new Date().toISOString();

        const html = renderMarkdown(change.markdown);
        contents[pageId] = {
          ...currentContent,
          content: html,
          markdown: change.markdown
        };
        applied.push({ pageId, title: page.title });
      }

      if (applied.length === 0) throw httpError(400, '没有可提交的修改', 'NO_CHANGES');
      let wrote = false;
      let committed = false;
      try {
        writeJSON('pages.json', pages);
        writeJSON('pageContents.json', contents);
        wrote = true;

        const actor = String(req.get('X-KB-Actor') || 'agent').trim().slice(0, 120) || 'agent';
        const message = text(req.body?.message, 500)
          || `Agent 更新 ${applied.length} 个条目`;
        const commit = versionStore.commitDraftChange(dataGroupId, {
          message,
          author: actor,
          actorType: 'agent',
          request: { method: req.method, path: req.originalUrl.split('?')[0] }
        });
        if (!commit) throw httpError(409, '内容与当前草稿一致，没有生成新提交', 'NO_CHANGES');
        committed = true;
        return { commit, applied };
      } catch (error) {
        if (wrote && !committed) {
          try {
            writeJSON('pages.json', pagesBefore);
            writeJSON('pageContents.json', contentsBefore);
          } catch {
            // The original error is more useful than a failed rollback error.
          }
        }
        throw error;
      }
    });

    res.set('X-KB-Commit', result.commit.id);
    res.json({
      success: true,
      dataGroup: dataGroupId,
      commit: {
        id: result.commit.id,
        shortId: result.commit.shortId,
        message: result.commit.message,
        status: 'pending'
      },
      changedPages: result.applied,
      reviewPath: `/#/versions/${encodeURIComponent(result.commit.id)}?dataGroup=${encodeURIComponent(dataGroupId)}`
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
