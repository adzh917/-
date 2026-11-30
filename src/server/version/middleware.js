const { getCurrentDataGroupId, getCurrentView } = require('../storage/jsonStore');
const versionStore = require('./store');

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const SKIP_PREFIXES = ['/api/versions', '/api/recycleBin', '/api/agent'];
const SKIP_PATHS = new Set([
  '/api/upload',
  '/api/shareExport',
  '/api/contextPack',
  '/api/contextExport'
]);

const MESSAGE_RULES = [
  [/^\/api\/pageContent\/[^/]+$/, 'PUT', '编辑条目正文'],
  [/^\/api\/pages\/[^/]+\/[^/]+\/status$/, 'PUT', '修改条目标记'],
  [/^\/api\/pages\/[^/]+\/[^/]+\/meta$/, 'PUT', '编辑条目资料'],
  [/^\/api\/pages\/[^/]+\/order$/, 'PUT', '调整条目顺序'],
  [/^\/api\/pages\/[^/]+\/[^/]+$/, 'PUT', '重命名条目'],
  [/^\/api\/pages\/[^/]+$/, 'POST', '新建条目'],
  [/^\/api\/pages\/[^/]+\/[^/]+$/, 'DELETE', '删除条目'],
  [/^\/api\/sections\/[^/]+\/order$/, 'PUT', '调整组别顺序'],
  [/^\/api\/sections\/[^/]+$/, 'POST', '新建组别'],
  [/^\/api\/sections\/[^/]+\/[^/]+$/, 'PUT', '重命名组别'],
  [/^\/api\/sections\/[^/]+\/[^/]+$/, 'DELETE', '删除组别'],
  [/^\/api\/nav\/order$/, 'PUT', '调整项目顺序'],
  [/^\/api\/nav$/, 'POST', '新建项目'],
  [/^\/api\/nav\/[^/]+$/, 'PUT', '重命名项目'],
  [/^\/api\/nav\/[^/]+$/, 'DELETE', '删除项目'],
  [/^\/api\/siteTitle$/, 'PUT', '修改知识库标题'],
  [/^\/api\/siteAppearance$/, 'PUT', '修改知识库外观'],
  [/^\/api\/intro$/, 'PUT', '修改数据组简介'],
  [/^\/api\/dataGroups\/[^/]+$/, 'PUT', '修改数据组设置'],
  [/^\/api\/recycleBin\/[^/]+\/restore$/, 'POST', '从回收站恢复']
];

function requestPath(req) {
  return String(req.originalUrl || req.url || '').split('?')[0];
}

function shouldSkip(req) {
  const pathname = requestPath(req);
  if (SKIP_PATHS.has(pathname)) return true;
  if (SKIP_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true;
  // Data group creation and deletion are filesystem lifecycle operations, not
  // versioned content. Data group settings (PUT) are versioned and must commit.
  if (pathname === '/api/dataGroups' && req.method === 'POST') return true;
  if (/^\/api\/dataGroups\/[^/]+$/.test(pathname) && req.method === 'DELETE') return true;
  return false;
}

function describeRequest(req) {
  const pathname = requestPath(req);
  for (const [pattern, method, message] of MESSAGE_RULES) {
    if (req.method === method && pattern.test(pathname)) return message;
  }
  return `${req.method} ${pathname}`;
}

function headerMessage(req) {
  const raw = req.get('X-KB-Commit-Message');
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function actorInfo(req) {
  const author = String(req.get('X-KB-Actor') || 'user').trim().slice(0, 120) || 'user';
  const actorType = author === 'system' ? 'system' : (author.startsWith('agent') ? 'agent' : 'user');
  return { author, actorType };
}

function versionCommitMiddleware(req, res, next) {
  if (!MUTATING_METHODS.has(req.method)) return next();
  if (getCurrentView() !== 'draft') return next();
  if (shouldSkip(req)) return next();

  const dataGroupId = getCurrentDataGroupId();
  let releaseLock = null;
  let paths = null;
  let beforeTree = null;

  const release = () => {
    if (releaseLock) {
      releaseLock();
      releaseLock = null;
    }
  };

  (async () => {
    releaseLock = await versionStore.acquireWriteLock(dataGroupId);
    versionStore.ensureVersionStore(dataGroupId);
    paths = versionStore.getStorePaths(dataGroupId);
    beforeTree = versionStore.captureTree(paths.draftDir, paths.storeDir, paths.group.id);

    let finalized = false;
    const originalJson = res.json.bind(res);

    const finish = async (body) => {
      try {
        if (res.statusCode >= 400) {
          versionStore.materializeTree(paths.storeDir, beforeTree, paths.draftDir);
          release();
          return originalJson(body);
        }

        const { author, actorType } = actorInfo(req);
        const commit = versionStore.commitDraftChange(dataGroupId, {
          message: headerMessage(req) || describeRequest(req),
          author,
          actorType,
          request: {
            method: req.method,
            path: requestPath(req)
          },
          coalesce: actorType === 'user'
        });
        const refs = versionStore.readRefs(paths.storeDir);
        release();
        if (commit) res.set('X-KB-Commit', commit.id);
        if (refs?.approved) res.set('X-KB-Approved', refs.approved);
        return originalJson(body);
      } catch (error) {
        try {
          if (paths && beforeTree) {
            versionStore.materializeTree(paths.storeDir, beforeTree, paths.draftDir);
          }
        } catch (restoreError) {
          console.error(`[version] 保存失败后恢复草稿失败：${restoreError.message}`);
        }
        release();
        if (!res.headersSent) {
          res.status(500);
          return originalJson({
            error: `保存失败：版本提交未完成（${error.message}）`,
            code: error.code || 'VERSION_COMMIT_FAILED'
          });
        }
      }
    };

    res.json = (body) => {
      if (finalized) return res;
      finalized = true;
      void finish(body);
      return res;
    };

    res.on('close', () => {
      if (!finalized) {
        finalized = true;
        release();
      }
    });

    next();
  })().catch((error) => {
    release();
    next(error);
  });
}

module.exports = {
  versionCommitMiddleware
};
