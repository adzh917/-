const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  DEFAULT_DATA_GROUP_ID,
  getDataGroup,
  getDataGroupDraftDir,
  getDataGroupStoreDir,
  getUploadDirForDataGroup,
  listDataGroups
} = require('../storage/dataGroups');

const STORE_VERSION = 1;
const OBJECTS_DIRNAME = 'objects';
const COMMITS_DIRNAME = 'commits';
const UPLOADS_DIRNAME = 'uploads';
const UPLOADS_ARCHIVE_DIRNAME = 'uploads-archive';
const REFS_FILENAME = 'refs.json';
const REFS_BACKUP_FILENAME = 'refs.backup.json';
const JOURNAL_FILENAME = 'journal.json';
const DRAFT_STATE_FILENAME = 'draft-state.json';
const REFLOG_FILENAME = 'reflog.jsonl';
const REVIEWS_FILENAME = 'reviews.jsonl';
const PAGE_CONTENTS_FILENAME = 'pageContents.json';
const DATA_GROUP_FILENAME = 'data-group.json';
const COMMIT_ID_PATTERN = /^c-[A-Za-z0-9-]+$/;

const writeLocks = new Map();

function httpError(status, message, code = 'VERSION_ERROR') {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

let tempCounter = 0;

function atomicWrite(filePath, text) {
  ensureDir(path.dirname(filePath));
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}-${tempCounter += 1}`;
  fs.writeFileSync(tempPath, text, 'utf-8');
  fs.renameSync(tempPath, filePath);
}

function atomicWriteBuffer(filePath, buffer) {
  ensureDir(path.dirname(filePath));
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}-${tempCounter += 1}`;
  fs.writeFileSync(tempPath, buffer);
  fs.renameSync(tempPath, filePath);
}

function readJsonFile(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (error) {
    const wrapped = new Error(`无法读取数据文件 ${path.basename(filePath)}：${error.message}`);
    wrapped.status = 500;
    wrapped.code = 'INVALID_JSON_FILE';
    throw wrapped;
  }
}

function readJsonText(text, label) {
  try {
    return JSON.parse(text);
  } catch (error) {
    const wrapped = new Error(`无法读取版本对象 ${label}：${error.message}`);
    wrapped.status = 500;
    wrapped.code = 'INVALID_OBJECT';
    throw wrapped;
  }
}

function getGroup(dataGroupId) {
  const group = getDataGroup(dataGroupId);
  if (!group || (dataGroupId && group.id !== dataGroupId)) {
    throw httpError(404, '数据组不存在', 'UNKNOWN_DATA_GROUP');
  }
  return group;
}

function getStorePaths(dataGroupId) {
  const group = getGroup(dataGroupId);
  return {
    group,
    storeDir: getDataGroupStoreDir(group.id),
    draftDir: getDataGroupDraftDir(group.id),
    liveDir: group.path
  };
}

function listVersionedJsonFiles(dataDir) {
  if (!fs.existsSync(dataDir)) return [];
  return fs.readdirSync(dataDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort();
}

function ensureStoreLayout(storeDir) {
  ensureDir(storeDir);
  ensureDir(path.join(storeDir, OBJECTS_DIRNAME));
  ensureDir(path.join(storeDir, COMMITS_DIRNAME));
}

function objectPath(storeDir, hash) {
  return path.join(storeDir, OBJECTS_DIRNAME, `${hash}.json`);
}

function storeText(storeDir, text) {
  const hash = sha256(text);
  const target = objectPath(storeDir, hash);
  if (!fs.existsSync(target)) atomicWrite(target, text);
  return hash;
}

function readObject(storeDir, hash) {
  const target = objectPath(storeDir, hash);
  if (!fs.existsSync(target)) {
    throw httpError(500, `版本对象缺失：${hash}`, 'MISSING_OBJECT');
  }
  const text = fs.readFileSync(target, 'utf-8');
  if (sha256(text) !== hash) {
    throw httpError(500, `版本对象校验失败：${hash}`, 'CORRUPT_OBJECT');
  }
  return text;
}

function isInside(parent, target) {
  const relative = path.relative(path.resolve(parent), path.resolve(target));
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function normalizeUploadPath(value) {
  let text = String(value || '').split(/[?#]/)[0];
  try {
    text = decodeURIComponent(text);
  } catch {
    // Keep the original path when it is not valid percent-encoding.
  }
  return text;
}

function collectUploadPaths(value, target) {
  if (typeof value === 'string') {
    for (const match of value.matchAll(/\/uploads\/[A-Za-z0-9_%./-]+/g)) {
      const normalized = normalizeUploadPath(match[0]);
      if (normalized.startsWith('/uploads/')) target.add(normalized);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectUploadPaths(item, target));
    return;
  }
  if (value && typeof value === 'object') {
    Object.values(value).forEach((item) => collectUploadPaths(item, target));
  }
}

function resolveUploadTarget(dataGroupId, publicPath) {
  const group = getDataGroup(dataGroupId);
  const normalized = normalizeUploadPath(publicPath);
  if (!normalized.startsWith('/uploads/')) return null;
  const parts = normalized.slice('/uploads/'.length).split('/').filter(Boolean);
  let filename = '';
  let directory = '';
  if (group.id === DEFAULT_DATA_GROUP_ID) {
    if (parts.length !== 1) return null;
    [filename] = parts;
    directory = getUploadDirForDataGroup(group.id);
  } else if (parts.length === 2 && parts[0] === group.id) {
    filename = parts[1];
    directory = getUploadDirForDataGroup(group.id);
  } else if (parts.length === 1) {
    // Legacy content in a non-default group can still point at the shared
    // public /uploads/ path. Capture it, but do not move it unless no other
    // group references it.
    [filename] = parts;
    directory = getUploadDirForDataGroup(DEFAULT_DATA_GROUP_ID);
  } else {
    return null;
  }
  if (!/^[A-Za-z0-9_.-]+$/.test(filename) || filename === '.' || filename === '..') return null;
  const absolutePath = path.resolve(directory, filename);
  if (!isInside(directory, absolutePath)) return null;
  return { group, dir: directory, filename, absolutePath, publicPath: normalized };
}

function uploadObjectPath(storeDir, hash) {
  return path.join(storeDir, UPLOADS_DIRNAME, `${hash}.bin`);
}

function writeUploadObject(storeDir, buffer) {
  const hash = sha256Buffer(buffer);
  const target = uploadObjectPath(storeDir, hash);
  if (!fs.existsSync(target)) atomicWriteBuffer(target, buffer);
  return hash;
}

function readUploadObject(storeDir, hash) {
  const target = uploadObjectPath(storeDir, hash);
  if (!fs.existsSync(target)) {
    throw httpError(500, `上传资源对象缺失：${hash}`, 'MISSING_UPLOAD_OBJECT');
  }
  const buffer = fs.readFileSync(target);
  if (sha256Buffer(buffer) !== hash) {
    throw httpError(500, `上传资源对象校验失败：${hash}`, 'CORRUPT_UPLOAD_OBJECT');
  }
  return buffer;
}

function captureUploads(storeDir, dataGroupId, values) {
  ensureDir(path.join(storeDir, UPLOADS_DIRNAME));
  const paths = new Set();
  values.forEach((value) => collectUploadPaths(value, paths));
  const uploads = {};
  for (const publicPath of [...paths].sort()) {
    const target = resolveUploadTarget(dataGroupId, publicPath);
    if (!target) continue;
    if (!fs.existsSync(target.absolutePath) || !fs.statSync(target.absolutePath).isFile()) {
      uploads[publicPath] = { missing: true };
      continue;
    }
    const buffer = fs.readFileSync(target.absolutePath);
    uploads[publicPath] = {
      hash: writeUploadObject(storeDir, buffer),
      size: buffer.length
    };
  }
  return uploads;
}

function archiveUploadFile(storeDir, uploadDir, filename) {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const archiveDir = path.join(storeDir, UPLOADS_ARCHIVE_DIRNAME, stamp);
  ensureDir(archiveDir);
  let target = path.join(archiveDir, filename);
  if (fs.existsSync(target)) {
    target = path.join(archiveDir, `${Date.now()}-${crypto.randomBytes(2).toString('hex')}-${filename}`);
  }
  fs.renameSync(path.join(uploadDir, filename), target);
}

function materializeUploadsForTree(storeDir, tree, dataGroupId) {
  const manifest = tree?.uploads;
  if (!manifest) return;
  for (const [publicPath, meta] of Object.entries(manifest)) {
    if (!meta || !meta.hash) continue;
    const target = resolveUploadTarget(dataGroupId, publicPath);
    if (!target) continue;
    const buffer = readUploadObject(storeDir, meta.hash);
    if (fs.existsSync(target.absolutePath) && sha256Buffer(fs.readFileSync(target.absolutePath)) === meta.hash) continue;
    ensureDir(target.dir);
    atomicWriteBuffer(target.absolutePath, buffer);
  }
}

function isUploadReferencedByOtherGroups(currentGroupId, publicPath) {
  for (const group of listDataGroups()) {
    if (group.id === currentGroupId) continue;
    for (const dir of [group.path, getDataGroupDraftDir(group.id)]) {
      if (!fs.existsSync(dir)) continue;
      for (const fileName of listVersionedJsonFiles(dir)) {
        try {
          if (fs.readFileSync(path.join(dir, fileName), 'utf-8').includes(publicPath)) return true;
        } catch {
          // A file that cannot be read should not cause an upload to be moved.
          return true;
        }
      }
    }
  }
  return false;
}

function syncLiveUploads(storeDir, group, approvedTree, draftTree, previousApprovedTree = null) {
  if (!approvedTree?.uploads) return;
  const draft = draftTree || approvedTree;
  materializeUploadsForTree(storeDir, approvedTree, group.id);
  materializeUploadsForTree(storeDir, draft, group.id);
  if (!previousApprovedTree?.uploads) return;

  const keep = new Set([
    ...Object.keys(approvedTree.uploads || {}),
    ...Object.keys(draft.uploads || {})
  ]);
  for (const publicPath of Object.keys(previousApprovedTree.uploads)) {
    if (keep.has(publicPath)) continue;
    const target = resolveUploadTarget(group.id, publicPath);
    if (!target || !fs.existsSync(target.absolutePath)) continue;
    if (isUploadReferencedByOtherGroups(group.id, publicPath)) continue;
    archiveUploadFile(storeDir, target.dir, target.filename);
  }
}

function archiveUploadsNotInTrees(storeDir, group, sourceTree, keepTrees) {
  if (!sourceTree?.uploads) return;
  const keep = new Set();
  keepTrees.forEach((tree) => Object.keys(tree?.uploads || {}).forEach((publicPath) => keep.add(publicPath)));
  for (const publicPath of Object.keys(sourceTree.uploads)) {
    if (keep.has(publicPath)) continue;
    const target = resolveUploadTarget(group.id, publicPath);
    if (!target || !fs.existsSync(target.absolutePath)) continue;
    if (isUploadReferencedByOtherGroups(group.id, publicPath)) continue;
    archiveUploadFile(storeDir, target.dir, target.filename);
  }
}

function sameTreeContentIgnoringUploads(a, b) {
  return JSON.stringify(a?.files || {}) === JSON.stringify(b?.files || {})
    && JSON.stringify(a?.pages || {}) === JSON.stringify(b?.pages || {})
    && JSON.stringify(a?.pageOrder || []) === JSON.stringify(b?.pageOrder || []);
}

function sameTreeContentCompatible(approvedTree, liveTree) {
  if (!approvedTree || !liveTree) return false;
  const approvedFiles = approvedTree.files || {};
  const liveFiles = { ...(liveTree.files || {}) };
  // Older version stores did not include data-group.json in the tree yet.
  // Do not treat the live marker as an external content edit.
  if (!Object.prototype.hasOwnProperty.call(approvedFiles, DATA_GROUP_FILENAME)) {
    delete liveFiles[DATA_GROUP_FILENAME];
  }
  if (JSON.stringify(approvedFiles) !== JSON.stringify(liveFiles)) return false;
  if (JSON.stringify(approvedTree.pages || {}) !== JSON.stringify(liveTree.pages || {})) return false;
  if (JSON.stringify(approvedTree.pageOrder || []) !== JSON.stringify(liveTree.pageOrder || [])) return false;
  if (approvedTree.uploads === undefined) return true;
  return JSON.stringify(approvedTree.uploads || {}) === JSON.stringify(liveTree.uploads || {});
}

function treeHash(tree) {
  const payload = {
    files: tree.files,
    pages: tree.pages,
    pageOrder: tree.pageOrder
  };
  // Keep the legacy hash for commits created before upload resources were
  // versioned, so opening an older data group does not create a spurious
  // recovery commit.
  if (tree.uploads && Object.keys(tree.uploads).length > 0) payload.uploads = tree.uploads;
  return sha256(JSON.stringify(payload));
}

function captureTree(dataDir, storeDir, dataGroupId) {
  ensureStoreLayout(storeDir);
  const files = {};
  const pages = {};
  const values = [];
  let pageOrder = [];

  for (const fileName of listVersionedJsonFiles(dataDir)) {
    if (fileName === PAGE_CONTENTS_FILENAME) continue;
    const value = readJsonFile(path.join(dataDir, fileName));
    values.push(value);
    files[fileName] = storeText(storeDir, JSON.stringify(value));
  }

  const pageContentsPath = path.join(dataDir, PAGE_CONTENTS_FILENAME);
  if (fs.existsSync(pageContentsPath)) {
    const value = readJsonFile(pageContentsPath);
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw httpError(500, 'pageContents.json 必须是对象', 'INVALID_PAGE_CONTENTS');
    }
    pageOrder = Object.keys(value);
    for (const pageId of pageOrder) {
      values.push(value[pageId]);
      pages[pageId] = storeText(storeDir, JSON.stringify(value[pageId]));
    }
  }

  const tree = {
    version: STORE_VERSION,
    files,
    pages,
    pageOrder,
    uploads: dataGroupId ? captureUploads(storeDir, dataGroupId, values) : {}
  };
  tree.treeHash = treeHash(tree);
  return tree;
}

function readTreeJson(storeDir, tree, fileName) {
  const hash = tree.files[fileName];
  if (!hash) return null;
  return readJsonText(readObject(storeDir, hash), fileName);
}

function readTreePage(storeDir, tree, pageId) {
  const hash = tree.pages[pageId];
  if (!hash) return null;
  return readJsonText(readObject(storeDir, hash), pageId);
}

function materializeTree(storeDir, tree, targetDir) {
  ensureDir(targetDir);
  const expectedFiles = new Set(Object.keys(tree.files || {}));

  for (const [fileName, hash] of Object.entries(tree.files || {})) {
    if (fileName === PAGE_CONTENTS_FILENAME) continue;
    const value = readJsonText(readObject(storeDir, hash), fileName);
    atomicWrite(path.join(targetDir, fileName), JSON.stringify(value, null, 2));
  }

  const pageContents = {};
  for (const pageId of tree.pageOrder || []) {
    pageContents[pageId] = readJsonText(readObject(storeDir, tree.pages[pageId]), pageId);
  }
  atomicWrite(path.join(targetDir, PAGE_CONTENTS_FILENAME), JSON.stringify(pageContents, null, 2));

  for (const fileName of listVersionedJsonFiles(targetDir)) {
    if (fileName === PAGE_CONTENTS_FILENAME || fileName === DATA_GROUP_FILENAME) continue;
    if (!expectedFiles.has(fileName)) fs.rmSync(path.join(targetDir, fileName), { force: true });
  }
}

function validateRefs(refs) {
  if (!refs || !refs.draft || !refs.approved) return null;
  return refs;
}

function readRefs(storeDir) {
  const refsPath = path.join(storeDir, REFS_FILENAME);
  const backupPath = path.join(storeDir, REFS_BACKUP_FILENAME);
  if (!fs.existsSync(refsPath)) {
    if (!fs.existsSync(backupPath)) return null;
    try {
      const backup = validateRefs(JSON.parse(fs.readFileSync(backupPath, 'utf-8')));
      if (!backup) return null;
      atomicWrite(refsPath, JSON.stringify(backup, null, 2));
      console.error(`[version] refs.json 缺失，已从 ${REFS_BACKUP_FILENAME} 恢复`);
      return backup;
    } catch {
      return null;
    }
  }
  try {
    const refs = validateRefs(readJsonFile(refsPath));
    if (!refs) throw new Error('缺少 draft/approved');
    return refs;
  } catch (error) {
    if (fs.existsSync(backupPath)) {
      try {
        const backup = validateRefs(JSON.parse(fs.readFileSync(backupPath, 'utf-8')));
        if (backup) {
          atomicWrite(refsPath, JSON.stringify(backup, null, 2));
          console.error(`[version] refs.json 损坏，已从 ${REFS_BACKUP_FILENAME} 恢复`);
          return backup;
        }
      } catch {
        // Fall through to the original error.
      }
    }
    throw httpError(500, '版本库 refs.json 损坏', 'INVALID_REFS');
  }
}

function writeRefs(storeDir, refs) {
  const content = JSON.stringify({
    version: STORE_VERSION,
    ...refs,
    updatedAt: new Date().toISOString()
  }, null, 2);
  atomicWrite(path.join(storeDir, REFS_FILENAME), content);
  atomicWrite(path.join(storeDir, REFS_BACKUP_FILENAME), content);
}

function writeDraftState(storeDir, commit) {
  try {
    atomicWrite(path.join(storeDir, DRAFT_STATE_FILENAME), JSON.stringify({
      commitId: commit.id,
      treeHash: commit.tree.treeHash,
      at: new Date().toISOString()
    }, null, 2));
  } catch (error) {
    console.error(`[version] 写入 draft-state 失败：${error.message}`);
  }
}

function commitPath(storeDir, commitId) {
  if (!COMMIT_ID_PATTERN.test(String(commitId || ''))) {
    throw httpError(400, '提交 ID 无效', 'INVALID_COMMIT_ID');
  }
  return path.join(storeDir, COMMITS_DIRNAME, `${commitId}.json`);
}

function readCommit(storeDir, commitId) {
  const target = commitPath(storeDir, commitId);
  if (!fs.existsSync(target)) {
    throw httpError(404, '提交不存在', 'COMMIT_NOT_FOUND');
  }
  return readJsonFile(target);
}

function listCommits(storeDir) {
  const commitsDir = path.join(storeDir, COMMITS_DIRNAME);
  if (!fs.existsSync(commitsDir)) return [];
  return fs.readdirSync(commitsDir)
    .filter((fileName) => fileName.endsWith('.json') && COMMIT_ID_PATTERN.test(fileName.slice(0, -5)))
    .map((fileName) => readJsonFile(path.join(commitsDir, fileName)))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || String(a.id).localeCompare(String(b.id)));
}

function appendJsonl(storeDir, fileName, value) {
  try {
    ensureDir(storeDir);
    fs.appendFileSync(path.join(storeDir, fileName), `${JSON.stringify(value)}\n`, 'utf-8');
  } catch (error) {
    console.error(`[version] 写入 ${fileName} 失败：${error.message}`);
  }
}

function readReviews(storeDir) {
  const filePath = path.join(storeDir, REVIEWS_FILENAME);
  const map = new Map();
  if (!fs.existsSync(filePath)) return map;
  for (const line of fs.readFileSync(filePath, 'utf-8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const item = JSON.parse(line);
      if (item?.commitId) map.set(item.commitId, item);
    } catch {
      // A partially written review line must not make the version view unreadable.
    }
  }
  return map;
}

function commitChain(storeDir, headId) {
  const result = [];
  const seen = new Set();
  let current = headId || null;
  while (current && !seen.has(current)) {
    seen.add(current);
    result.push(current);
    const commit = readCommit(storeDir, current);
    current = commit.parent || null;
  }
  return result;
}

function isAncestor(storeDir, ancestorId, descendantId) {
  if (!ancestorId || !descendantId) return false;
  return commitChain(storeDir, descendantId).includes(ancestorId);
}

function pageIndexFromTree(storeDir, tree) {
  const pagesJson = readTreeJson(storeDir, tree, 'pages.json') || {};
  const index = new Map();
  for (const [groupId, pageList] of Object.entries(pagesJson)) {
    if (!Array.isArray(pageList)) continue;
    for (const page of pageList) {
      index.set(page.id, {
        pageId: page.id,
        groupId,
        title: page.title || '',
        status: page.status || 'draft',
        summary: page.summary || '',
        tags: Array.isArray(page.tags) ? page.tags : [],
        updatedAt: page.updatedAt || null
      });
    }
  }
  return index;
}

function groupIndexFromTree(storeDir, tree) {
  const groupsJson = readTreeJson(storeDir, tree, 'groups.json') || {};
  const index = new Map();
  for (const [tabId, groupList] of Object.entries(groupsJson)) {
    if (!Array.isArray(groupList)) continue;
    for (const group of groupList) index.set(group.id, { tabId, groupId: group.id, name: group.name || '' });
  }
  return index;
}

function pageTextLength(value) {
  if (!value || typeof value !== 'object') return 0;
  return String(value.markdown ?? value.content ?? '').length;
}

function diffTrees(storeDir, beforeTree, afterTree) {
  const beforeFiles = beforeTree?.files || {};
  const afterFiles = afterTree?.files || {};
  const fileNames = [...new Set([...Object.keys(beforeFiles), ...Object.keys(afterFiles)])].sort();
  const files = [];

  for (const fileName of fileNames) {
    const beforeHash = beforeFiles[fileName] || null;
    const afterHash = afterFiles[fileName] || null;
    if (beforeHash === afterHash) continue;
    files.push({
      name: fileName,
      status: !beforeHash ? 'added' : (!afterHash ? 'removed' : 'modified'),
      before: beforeHash ? readTreeJson(storeDir, beforeTree, fileName) : null,
      after: afterHash ? readTreeJson(storeDir, afterTree, fileName) : null
    });
  }

  const beforePages = beforeTree?.pages || {};
  const afterPages = afterTree?.pages || {};
  const beforeMeta = pageIndexFromTree(storeDir, beforeTree || { files: {}, pages: {}, pageOrder: [] });
  const afterMeta = pageIndexFromTree(storeDir, afterTree || { files: {}, pages: {}, pageOrder: [] });
  const beforeGroups = groupIndexFromTree(storeDir, beforeTree || { files: {}, pages: {}, pageOrder: [] });
  const afterGroups = groupIndexFromTree(storeDir, afterTree || { files: {}, pages: {}, pageOrder: [] });
  const pageIds = [...new Set([
    ...Object.keys(beforePages),
    ...Object.keys(afterPages),
    ...beforeMeta.keys(),
    ...afterMeta.keys()
  ])];
  const pages = [];
  let pagesAdded = 0;
  let pagesRemoved = 0;
  let pagesModified = 0;
  let charsAdded = 0;
  let charsRemoved = 0;

  for (const pageId of pageIds) {
    const beforeHash = beforePages[pageId] || null;
    const afterHash = afterPages[pageId] || null;
    const beforeInfo = beforeMeta.get(pageId) || null;
    const afterInfo = afterMeta.get(pageId) || null;
    const metaChanges = [];
    const metaFields = ['title', 'status', 'summary', 'tags'];
    for (const field of metaFields) {
      const beforeValue = beforeInfo?.[field] ?? (field === 'tags' ? [] : '');
      const afterValue = afterInfo?.[field] ?? (field === 'tags' ? [] : '');
      if (JSON.stringify(beforeValue) !== JSON.stringify(afterValue)) {
        metaChanges.push({ field, before: beforeValue, after: afterValue });
      }
    }

    if (beforeHash === afterHash && metaChanges.length === 0) continue;

    const before = beforeHash ? readTreePage(storeDir, beforeTree, pageId) : null;
    const after = afterHash ? readTreePage(storeDir, afterTree, pageId) : null;
    const status = (!beforeHash && !beforeInfo)
      ? 'added'
      : ((!afterHash && !afterInfo) ? 'removed' : 'modified');
    const groupInfo = (afterInfo ? afterGroups.get(afterInfo.groupId) : null)
      || (beforeInfo ? beforeGroups.get(beforeInfo.groupId) : null)
      || null;
    if (status === 'added') pagesAdded += 1;
    if (status === 'removed') pagesRemoved += 1;
    if (status === 'modified') pagesModified += 1;

    const beforeLength = pageTextLength(before);
    const afterLength = pageTextLength(after);
    if (afterLength > beforeLength) charsAdded += afterLength - beforeLength;
    if (beforeLength > afterLength) charsRemoved += beforeLength - afterLength;

    pages.push({
      pageId,
      title: afterInfo?.title || beforeInfo?.title || (pageId === '__intro_page__' ? '介绍页' : pageId),
      status,
      tabId: groupInfo?.tabId || '',
      groupId: afterInfo?.groupId || beforeInfo?.groupId || '',
      before,
      after,
      beforeMeta: beforeInfo,
      afterMeta: afterInfo,
      metaChanges,
      charsAdded: Math.max(0, afterLength - beforeLength),
      charsRemoved: Math.max(0, beforeLength - afterLength)
    });
  }

  pages.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));

  const beforeUploads = beforeTree?.uploads || {};
  const afterUploads = afterTree?.uploads || {};
  const uploadPaths = [...new Set([...Object.keys(beforeUploads), ...Object.keys(afterUploads)])].sort();
  const uploads = [];
  let uploadsAdded = 0;
  let uploadsRemoved = 0;
  let uploadsChanged = 0;
  for (const uploadPath of uploadPaths) {
    const before = beforeUploads[uploadPath] || null;
    const after = afterUploads[uploadPath] || null;
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    const status = !before ? 'added' : (!after ? 'removed' : 'changed');
    if (status === 'added') uploadsAdded += 1;
    if (status === 'removed') uploadsRemoved += 1;
    if (status === 'changed') uploadsChanged += 1;
    uploads.push({ path: uploadPath, status, before, after });
  }

  const markerChange = files.find((file) => file.name === DATA_GROUP_FILENAME);
  const dataGroupChanges = [];
  if (markerChange) {
    const beforeMarker = markerChange.before || {};
    const afterMarker = markerChange.after || {};
    for (const field of ['name', 'description', 'cover']) {
      const beforeValue = beforeMarker[field] ?? '';
      const afterValue = afterMarker[field] ?? '';
      if (JSON.stringify(beforeValue) !== JSON.stringify(afterValue)) {
        dataGroupChanges.push({ field, before: beforeValue, after: afterValue });
      }
    }
  }

  return {
    from: beforeTree?.treeHash || null,
    to: afterTree?.treeHash || null,
    files,
    pages,
    uploads,
    dataGroupChanges,
    stats: {
      filesChanged: files.length,
      pagesAdded,
      pagesRemoved,
      pagesModified,
      pagesChanged: pagesAdded + pagesRemoved + pagesModified,
      charsAdded,
      charsRemoved,
      uploadsAdded,
      uploadsRemoved,
      uploadsChanged,
      uploadsChangedTotal: uploadsAdded + uploadsRemoved + uploadsChanged
    }
  };
}

function emptyDiff(tree) {
  return {
    from: null,
    to: tree?.treeHash || null,
    files: [],
    pages: [],
    uploads: [],
    dataGroupChanges: [],
    stats: {
      filesChanged: 0,
      pagesAdded: 0,
      pagesRemoved: 0,
      pagesModified: 0,
      pagesChanged: 0,
      charsAdded: 0,
      charsRemoved: 0,
      uploadsAdded: 0,
      uploadsRemoved: 0,
      uploadsChanged: 0,
      uploadsChangedTotal: 0
    }
  };
}

function createCommit(storeDir, { parent = null, tree, message, author, actorType, request = null }) {
  const parentCommit = parent ? readCommit(storeDir, parent) : null;
  const diff = parentCommit ? diffTrees(storeDir, parentCommit.tree, tree) : emptyDiff(tree);
  const createdAt = new Date().toISOString();
  const stamp = createdAt.replace(/[-:TZ.]/g, '').slice(0, 14);
  const id = `c-${stamp}-${crypto.randomBytes(3).toString('hex')}`;
  const commit = {
    version: STORE_VERSION,
    id,
    shortId: id.split('-').pop(),
    parent: parent || null,
    message: String(message || '更新数据').trim().slice(0, 500) || '更新数据',
    author: String(author || '你').trim().slice(0, 120) || '你',
    actorType: actorType || 'user',
    createdAt,
    request: request ? { method: request.method || '', path: request.path || '' } : null,
    tree,
    stats: diff.stats,
    changedPages: diff.pages.map((page) => ({ pageId: page.pageId, title: page.title, status: page.status })),
    changedFiles: diff.files.map((file) => file.name),
    changedUploads: diff.uploads.map((upload) => ({ path: upload.path, status: upload.status }))
  };
  atomicWrite(commitPath(storeDir, id), JSON.stringify(commit, null, 2));
  return commit;
}

function materializeDraftFromCommit(storeDir, draftDir, commitId, dataGroupId) {
  const commit = readCommit(storeDir, commitId);
  materializeTree(storeDir, commit.tree, draftDir);
  if (dataGroupId) materializeUploadsForTree(storeDir, commit.tree, dataGroupId);
  writeDraftState(storeDir, commit);
  return commit;
}

function ensureVersionStore(dataGroupId) {
  const { group, storeDir, draftDir } = getStorePaths(dataGroupId);
  ensureStoreLayout(storeDir);

  const refs = readRefs(storeDir);
  if (refs) {
    const draftHasFiles = fs.existsSync(draftDir) && listVersionedJsonFiles(draftDir).length > 0;
    if (!draftHasFiles) {
      materializeDraftFromCommit(storeDir, draftDir, refs.draft, group.id);
    } else {
      ensureDir(draftDir);
    }
    return { group, storeDir, draftDir, refs };
  }

  const tree = captureTree(group.path, storeDir, group.id);
  if (fs.existsSync(draftDir) && fs.readdirSync(draftDir).some((name) => name.endsWith('.json'))) {
    const orphanDir = path.join(storeDir, `draft-orphan-${Date.now()}`);
    fs.renameSync(draftDir, orphanDir);
    console.error(`[version] ${group.id} 存在没有 refs 的草稿，已保留到 ${orphanDir}`);
  }
  const commit = createCommit(storeDir, {
    parent: null,
    tree,
    message: '初始化版本库',
    author: '系统',
    actorType: 'system'
  });
  const nextRefs = {
    draft: commit.id,
    approved: commit.id,
    createdAt: commit.createdAt,
    drift: false
  };
  writeRefs(storeDir, nextRefs);
  materializeDraftFromCommit(storeDir, draftDir, commit.id, group.id);
  appendJsonl(storeDir, REFLOG_FILENAME, {
    at: commit.createdAt,
    action: 'init',
    commitId: commit.id,
    dataGroup: group.id
  });
  return { group, storeDir, draftDir, refs: nextRefs };
}

function ensureDraftInitialized(dataGroupId) {
  const { draftDir } = ensureVersionStore(dataGroupId);
  return draftDir;
}

function coalesceWindowMs() {
  const value = Number(process.env.KB_COMMIT_COALESCE_MS);
  return Number.isFinite(value) && value >= 0 ? value : 3 * 60 * 1000;
}

function coalesceSessionMs() {
  const value = Number(process.env.KB_COMMIT_COALESCE_SESSION_MS);
  return Number.isFinite(value) && value > 0 ? value : 30 * 60 * 1000;
}

function singleChangedPageId(commit) {
  const pages = Array.isArray(commit.changedPages) ? commit.changedPages : [];
  return pages.length === 1 ? pages[0].pageId : null;
}

function amendLatestCommit(storeDir, head, tree, { message, request } = {}) {
  const parent = head.parent ? readCommit(storeDir, head.parent) : null;
  if (!parent) return null;
  const diff = diffTrees(storeDir, parent.tree, tree);
  const amendedAt = new Date().toISOString();
  const archiveDir = path.join(storeDir, COMMITS_DIRNAME, 'amended');
  ensureDir(archiveDir);
  atomicWrite(
    path.join(archiveDir, `${head.id}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}.json`),
    JSON.stringify({ ...head, supersededAt: amendedAt }, null, 2)
  );
  const amended = {
    ...head,
    tree,
    message: String(message || head.message || '更新数据').trim().slice(0, 500) || head.message,
    request: request ? { method: request.method || '', path: request.path || '' } : head.request || null,
    updatedAt: amendedAt,
    amendCount: (head.amendCount || 0) + 1,
    stats: diff.stats,
    changedPages: diff.pages.map((page) => ({ pageId: page.pageId, title: page.title, status: page.status })),
    changedFiles: diff.files.map((file) => file.name),
    changedUploads: diff.uploads.map((upload) => ({ path: upload.path, status: upload.status }))
  };
  atomicWrite(commitPath(storeDir, head.id), JSON.stringify(amended, null, 2));
  writeDraftState(storeDir, amended);
  appendJsonl(storeDir, REFLOG_FILENAME, {
    at: amendedAt,
    action: 'amend',
    commitId: head.id,
    oldTree: head.tree?.treeHash || null,
    tree: tree.treeHash,
    message: amended.message
  });
  return amended;
}

function commitDraftChange(dataGroupId, { message, author, actorType, request, coalesce = false } = {}) {
  const { group, storeDir, draftDir, refs } = ensureVersionStore(dataGroupId);
  const head = readCommit(storeDir, refs.draft);
  const tree = captureTree(draftDir, storeDir, group.id);
  if (tree.treeHash === head.tree.treeHash) return null;

  if (coalesce && head.id !== refs.approved && head.parent) {
    const now = Date.now();
    const createdAt = new Date(head.createdAt).getTime();
    const updatedAt = new Date(head.updatedAt || head.createdAt).getTime();
    const headPageId = singleChangedPageId(head);
    const diff = diffTrees(storeDir, head.tree, tree);
    const nextPageId = diff.pages.length === 1 ? diff.pages[0].pageId : null;
    const sameActor = String(head.author || '') === String(author || '你')
      && String(head.actorType || 'user') === String(actorType || 'user');
    if (
      sameActor
      && headPageId
      && headPageId === nextPageId
      && Number.isFinite(createdAt)
      && now - createdAt <= coalesceSessionMs()
      && Number.isFinite(updatedAt)
      && now - updatedAt <= coalesceWindowMs()
    ) {
      const amended = amendLatestCommit(storeDir, head, tree, { message, request });
      if (amended) {
        refs.draft = amended.id;
        writeRefs(storeDir, refs);
        return amended;
      }
    }
  }

  const commit = createCommit(storeDir, {
    parent: refs.draft,
    tree,
    message: message || '更新数据',
    author: author || '你',
    actorType: actorType || 'user',
    request
  });
  refs.draft = commit.id;
  writeRefs(storeDir, refs);
  writeDraftState(storeDir, commit);
  appendJsonl(storeDir, REFLOG_FILENAME, {
    at: commit.createdAt,
    action: 'commit',
    commitId: commit.id,
    parent: commit.parent,
    dataGroup: group.id,
    message: commit.message,
    author: commit.author
  });
  return commit;
}

function findPageInPages(pages, pageId) {
  for (const [groupId, pageList] of Object.entries(pages || {})) {
    if (!Array.isArray(pageList)) continue;
    const index = pageList.findIndex((page) => page.id === pageId);
    if (index >= 0) return { groupId, index, page: pageList[index], list: pageList };
  }
  return null;
}

function restorePageFromCommit(dataGroupId, commitId, pageId, { overwrite = false, actor = '你', actorType = 'user' } = {}) {
  const { group, storeDir, draftDir } = ensureVersionStore(dataGroupId);
  const source = readCommit(storeDir, commitId);
  const sourcePages = readTreeJson(storeDir, source.tree, 'pages.json') || {};
  const sourceContentHash = source.tree.pages[pageId];
  if (!sourceContentHash) throw httpError(409, '该提交里没有这个条目的正文', 'PAGE_CONTENT_NOT_IN_COMMIT');
  const sourceContent = readTreePage(storeDir, source.tree, pageId);
  const sourceEntry = findPageInPages(sourcePages, pageId);
  const isIntro = pageId === '__intro_page__';

  if (!isIntro && !sourceEntry) throw httpError(404, '该提交里没有这个条目', 'PAGE_NOT_IN_COMMIT');

  const pagesPath = path.join(draftDir, 'pages.json');
  const contentsPath = path.join(draftDir, PAGE_CONTENTS_FILENAME);
  const draftPages = fs.existsSync(pagesPath) ? readJsonFile(pagesPath) : {};
  const draftContents = fs.existsSync(contentsPath) ? readJsonFile(contentsPath) : {};

  if (!isIntro) {
    const sourceGroupId = sourceEntry.groupId;
    const groupsPath = path.join(draftDir, 'groups.json');
    const draftGroups = fs.existsSync(groupsPath) ? readJsonFile(groupsPath) : {};
    const groupExists = Object.values(draftGroups || {})
      .some((list) => Array.isArray(list) && list.some((entry) => entry.id === sourceGroupId));
    if (!groupExists) throw httpError(409, '原组别已不存在，无法恢复（可以先把该条目复制到现有组别）', 'PAGE_GROUP_MISSING');
    if (!Array.isArray(draftPages[sourceGroupId])) draftPages[sourceGroupId] = [];

    const existing = findPageInPages(draftPages, pageId);
    if (existing && existing.groupId !== sourceGroupId) {
      throw httpError(409, '该条目现在属于其他组别，不能直接恢复', 'PAGE_IN_OTHER_GROUP');
    }
    if (existing && !overwrite) {
      throw httpError(409, '当前草稿已有这个条目，请确认是否用旧版本覆盖', 'PAGE_EXISTS');
    }
    if (!existing && draftContents[pageId] && !overwrite) {
      throw httpError(409, '当前草稿已有这个条目的正文，请确认是否覆盖', 'PAGE_CONTENT_EXISTS');
    }

    const restored = { ...sourceEntry.page, updatedAt: new Date().toISOString() };
    if (existing) {
      existing.list[existing.index] = restored;
    } else {
      const target = draftPages[sourceGroupId] || [];
      const insertAt = Math.max(0, Math.min(sourceEntry.index, target.length));
      target.splice(insertAt, 0, restored);
      draftPages[sourceGroupId] = target;
    }
    materializeUploadsForTree(storeDir, source.tree, group.id);
    atomicWrite(pagesPath, JSON.stringify(draftPages, null, 2));
  } else {
    if (draftContents[pageId] && !overwrite) {
      throw httpError(409, '当前草稿已有介绍页正文，请确认是否覆盖', 'PAGE_EXISTS');
    }
    materializeUploadsForTree(storeDir, source.tree, group.id);
  }

  draftContents[pageId] = sourceContent;
  atomicWrite(contentsPath, JSON.stringify(draftContents, null, 2));

  const commit = commitDraftChange(dataGroupId, {
    message: `${overwrite ? '用旧版本覆盖' : '从历史恢复'}条目${isIntro ? '介绍页' : `「${sourceEntry.page.title || pageId}」`}`,
    author: actor,
    actorType,
    request: { method: 'POST', path: `/api/versions/commits/${commitId}/restore-page` }
  });
  if (!commit) throw httpError(409, '当前草稿已经与该版本一致，没有生成新提交', 'NOTHING_TO_RESTORE');
  return commit;
}

function commitSummary(storeDir, commit, refs, draftChain, approvedChain, reviews) {
  const review = reviews.get(commit.id) || null;
  let status = 'discarded';
  if (approvedChain.has(commit.id)) status = 'published';
  else if (draftChain.has(commit.id)) status = 'pending';
  else if (review?.action === 'rejected') status = 'rejected';

  return {
    id: commit.id,
    shortId: commit.shortId || commit.id.split('-').pop(),
    parent: commit.parent,
    message: commit.message,
    author: commit.author,
    actorType: commit.actorType,
    createdAt: commit.createdAt,
    updatedAt: commit.updatedAt || commit.createdAt,
    amendCount: commit.amendCount || 0,
    request: commit.request,
    stats: commit.stats || emptyDiff(commit.tree).stats,
    changedPages: Array.isArray(commit.changedPages) ? commit.changedPages : [],
    changedFiles: Array.isArray(commit.changedFiles) ? commit.changedFiles : [],
    changedUploads: Array.isArray(commit.changedUploads) ? commit.changedUploads : [],
    status,
    review,
    historyStart: commit.historyStart === true,
    historyPrunedAt: commit.historyPrunedAt || null,
    isDraftHead: commit.id === refs.draft,
    isApprovedHead: commit.id === refs.approved
  };
}

function getVersionStatus(dataGroupId) {
  const { group, storeDir, refs } = ensureVersionStore(dataGroupId);
  const draftCommit = readCommit(storeDir, refs.draft);
  const approvedCommit = readCommit(storeDir, refs.approved);
  const draftChain = new Set(commitChain(storeDir, refs.draft));
  const approvedChain = new Set(commitChain(storeDir, refs.approved));
  const pendingIds = [...draftChain].filter((id) => !approvedChain.has(id));
  const diff = diffTrees(storeDir, approvedCommit.tree, draftCommit.tree);
  const reviews = readReviews(storeDir);

  return {
    dataGroup: { id: group.id, name: group.name },
    draft: commitSummary(storeDir, draftCommit, refs, draftChain, approvedChain, reviews),
    approved: commitSummary(storeDir, approvedCommit, refs, draftChain, approvedChain, reviews),
    pendingCount: pendingIds.length,
    pendingCommitIds: pendingIds,
    changedPages: diff.pages.map((page) => ({
      pageId: page.pageId,
      title: page.title,
      status: page.status
    })),
    changedFiles: diff.files.map((file) => file.name),
    changedUploads: diff.uploads.map((upload) => ({ path: upload.path, status: upload.status })),
    stats: diff.stats,
    drift: refs.drift === true,
    storeVersion: STORE_VERSION
  };
}

function listCommitSummaries(dataGroupId, { limit = 100 } = {}) {
  const { storeDir, refs } = ensureVersionStore(dataGroupId);
  const commits = listCommits(storeDir);
  const draftChain = new Set(commitChain(storeDir, refs.draft));
  const approvedChain = new Set(commitChain(storeDir, refs.approved));
  const reviews = readReviews(storeDir);
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
  return commits.slice(0, safeLimit).map((commit) => commitSummary(
    storeDir,
    commit,
    refs,
    draftChain,
    approvedChain,
    reviews
  ));
}

function getCommitDetail(dataGroupId, commitId, { against = 'parent' } = {}) {
  const { storeDir, refs } = ensureVersionStore(dataGroupId);
  const commit = readCommit(storeDir, commitId);
  const draftChain = new Set(commitChain(storeDir, refs.draft));
  const approvedChain = new Set(commitChain(storeDir, refs.approved));
  const reviews = readReviews(storeDir);
  const baseId = against === 'approved' ? refs.approved : commit.parent;
  const baseCommit = baseId ? readCommit(storeDir, baseId) : null;
  const diff = baseCommit
    ? diffTrees(storeDir, baseCommit.tree, commit.tree)
    : emptyDiff(commit.tree);

  return {
    dataGroup: { id: getGroup(dataGroupId).id, name: getGroup(dataGroupId).name },
    commit: commitSummary(storeDir, commit, refs, draftChain, approvedChain, reviews),
    base: baseCommit ? {
      id: baseCommit.id,
      shortId: baseCommit.shortId || baseCommit.id.split('-').pop(),
      message: baseCommit.message,
      createdAt: baseCommit.createdAt
    } : null,
    diff,
    draft: { id: refs.draft },
    approved: { id: refs.approved },
    drift: refs.drift === true
  };
}

function writeJournal(storeDir, value) {
  atomicWrite(path.join(storeDir, JOURNAL_FILENAME), JSON.stringify(value, null, 2));
}

function removeJournal(storeDir) {
  fs.rmSync(path.join(storeDir, JOURNAL_FILENAME), { force: true });
}

function applyJournal(storeDir, journal, group) {
  if (!journal || !journal.commitId) return;
  const commit = readCommit(storeDir, journal.commitId);
  if (journal.type === 'approve' || journal.type === 'rollback') {
    materializeTree(storeDir, commit.tree, group.path);
    const refs = readRefs(storeDir) || {};
    const previousApprovedCommit = refs.approved ? readCommit(storeDir, refs.approved) : null;
    refs.approved = journal.commitId;
    if (journal.type === 'rollback') refs.draft = journal.commitId;
    refs.drift = false;
    writeRefs(storeDir, refs);
    if (journal.type === 'rollback') materializeDraftFromCommit(storeDir, getDataGroupDraftDir(group.id), journal.commitId, group.id);
    const draftCommit = readCommit(storeDir, refs.draft);
    syncLiveUploads(storeDir, group, commit.tree, draftCommit.tree, previousApprovedCommit?.tree || null);
    appendJsonl(storeDir, REVIEWS_FILENAME, {
      at: new Date().toISOString(),
      commitId: journal.commitId,
      action: journal.type === 'rollback' ? 'rollback' : 'approve',
      note: '崩溃恢复时完成'
    });
  }
  removeJournal(storeDir);
}

function assertApprovedLive(storeDir, group, refs) {
  if (refs.drift) {
    throw httpError(409, '检测到应用外修改，尚未处理，不能覆盖正式数据', 'LIVE_DATA_DRIFT');
  }
  const approved = readCommit(storeDir, refs.approved);
  const liveTree = captureTree(group.path, storeDir, group.id);
  if (liveTree.treeHash !== approved.tree.treeHash && !sameTreeContentCompatible(approved.tree, liveTree)) {
    refs.drift = true;
    writeRefs(storeDir, refs);
    throw httpError(409, '检测到应用外修改，尚未处理，不能覆盖正式数据', 'LIVE_DATA_DRIFT');
  }
}

function discardExternalChanges(dataGroupId, { actor = '你', note = '' } = {}) {
  const { group, storeDir, refs } = ensureVersionStore(dataGroupId);
  const approved = readCommit(storeDir, refs.approved);
  const draft = readCommit(storeDir, refs.draft);
  materializeTree(storeDir, approved.tree, group.path);
  syncLiveUploads(storeDir, group, approved.tree, draft.tree);
  refs.drift = false;
  writeRefs(storeDir, refs);
  appendJsonl(storeDir, REFLOG_FILENAME, {
    at: new Date().toISOString(),
    action: 'discard-external',
    dataGroup: group.id,
    actor,
    note: String(note || '').slice(0, 500)
  });
  return getVersionStatus(dataGroupId);
}

function approveCommit(dataGroupId, commitId, { actor = '你', note = '' } = {}) {
  const { group, storeDir, refs } = ensureVersionStore(dataGroupId);
  const commit = readCommit(storeDir, commitId);
  if (commitId === refs.approved) return getVersionStatus(dataGroupId);
  if (!isAncestor(storeDir, refs.approved, commitId)) {
    throw httpError(409, '该提交不在当前已发布版本之后，请使用回滚', 'NOT_AHEAD_OF_APPROVED');
  }
  if (commitId !== refs.draft && !isAncestor(storeDir, commitId, refs.draft)) {
    throw httpError(409, '该提交不在当前草稿链中', 'NOT_IN_DRAFT');
  }
  assertApprovedLive(storeDir, group, refs);

  writeJournal(storeDir, {
    version: STORE_VERSION,
    type: 'approve',
    commitId,
    at: new Date().toISOString()
  });
  materializeTree(storeDir, commit.tree, group.path);
  const draftCommit = readCommit(storeDir, refs.draft);
  const previousApproved = refs.approved;
  const previousApprovedCommit = readCommit(storeDir, previousApproved);
  syncLiveUploads(storeDir, group, commit.tree, draftCommit.tree, previousApprovedCommit.tree);
  refs.approved = commitId;
  refs.drift = false;
  writeRefs(storeDir, refs);
  removeJournal(storeDir);
  appendJsonl(storeDir, REVIEWS_FILENAME, {
    at: new Date().toISOString(),
    commitId,
    action: 'approve',
    actor,
    note: String(note || '').slice(0, 500)
  });
  appendJsonl(storeDir, REFLOG_FILENAME, {
    at: new Date().toISOString(),
    action: 'approve',
    commitId,
    from: previousApproved,
    dataGroup: group.id,
    actor
  });
  return getVersionStatus(dataGroupId);
}

function rollbackCommit(dataGroupId, commitId, { actor = '你', note = '' } = {}) {
  const { group, storeDir, refs } = ensureVersionStore(dataGroupId);
  readCommit(storeDir, commitId);
  if (commitId !== refs.approved && !isAncestor(storeDir, commitId, refs.approved)) {
    throw httpError(409, '只能回滚到已发布过的提交', 'NOT_A_PUBLISHED_COMMIT');
  }
  assertApprovedLive(storeDir, group, refs);

  writeJournal(storeDir, {
    version: STORE_VERSION,
    type: 'rollback',
    commitId,
    at: new Date().toISOString()
  });
  const commit = readCommit(storeDir, commitId);
  materializeTree(storeDir, commit.tree, group.path);
  const previousApproved = refs.approved;
  const previousApprovedCommit = readCommit(storeDir, previousApproved);
  refs.approved = commitId;
  refs.draft = commitId;
  refs.drift = false;
  writeRefs(storeDir, refs);
  materializeDraftFromCommit(storeDir, getDataGroupDraftDir(group.id), commitId, group.id);
  syncLiveUploads(storeDir, group, commit.tree, commit.tree, previousApprovedCommit.tree);
  removeJournal(storeDir);
  appendJsonl(storeDir, REVIEWS_FILENAME, {
    at: new Date().toISOString(),
    commitId,
    action: 'rollback',
    actor,
    note: String(note || '').slice(0, 500)
  });
  appendJsonl(storeDir, REFLOG_FILENAME, {
    at: new Date().toISOString(),
    action: 'rollback',
    commitId,
    from: previousApproved,
    dataGroup: group.id,
    actor
  });
  return getVersionStatus(dataGroupId);
}

function checkoutCommit(dataGroupId, commitId, { actor = '你' } = {}) {
  const { group, storeDir, draftDir, refs } = ensureVersionStore(dataGroupId);
  readCommit(storeDir, commitId);
  if (commitId !== refs.approved && !isAncestor(storeDir, refs.approved, commitId)) {
    throw httpError(409, '只能切换到当前发布版本之后的草稿版本；回退已发布版本请使用回滚', 'CHECKOUT_NOT_DESCENDANT');
  }
  const previousDraft = refs.draft;
  const previousDraftCommit = readCommit(storeDir, previousDraft);
  const target = materializeDraftFromCommit(storeDir, draftDir, commitId, group.id);
  refs.draft = commitId;
  writeRefs(storeDir, refs);
  const approvedCommit = readCommit(storeDir, refs.approved);
  syncLiveUploads(storeDir, group, approvedCommit.tree, target.tree);
  archiveUploadsNotInTrees(storeDir, group, previousDraftCommit.tree, [approvedCommit.tree, target.tree]);
  appendJsonl(storeDir, REFLOG_FILENAME, {
    at: new Date().toISOString(),
    action: 'checkout',
    commitId,
    from: previousDraft,
    dataGroup: group.id,
    actor
  });
  return getVersionStatus(dataGroupId);
}

function rejectCommit(dataGroupId, commitId, { actor = '你', reason = '' } = {}) {
  const { group, storeDir, draftDir, refs } = ensureVersionStore(dataGroupId);
  const commit = readCommit(storeDir, commitId);
  if (commitId === refs.approved || isAncestor(storeDir, commitId, refs.approved)) {
    throw httpError(409, '已发布的提交不能拒绝，请使用回滚', 'CANNOT_REJECT_PUBLISHED');
  }
  if (commitId !== refs.draft && !isAncestor(storeDir, commitId, refs.draft)) {
    throw httpError(409, '该提交不在当前草稿链中', 'NOT_IN_DRAFT');
  }
  if (!commit.parent) {
    throw httpError(409, '初始提交不能拒绝', 'CANNOT_REJECT_INITIAL');
  }

  const previousDraft = refs.draft;
  const parentCommit = materializeDraftFromCommit(storeDir, draftDir, commit.parent, group.id);
  refs.draft = commit.parent;
  writeRefs(storeDir, refs);
  const approvedCommit = readCommit(storeDir, refs.approved);
  syncLiveUploads(storeDir, group, approvedCommit.tree, parentCommit.tree);
  archiveUploadsNotInTrees(storeDir, group, commit.tree, [approvedCommit.tree, parentCommit.tree]);
  appendJsonl(storeDir, REVIEWS_FILENAME, {
    at: new Date().toISOString(),
    commitId,
    action: 'rejected',
    actor,
    reason: String(reason || '').slice(0, 1000)
  });
  appendJsonl(storeDir, REFLOG_FILENAME, {
    at: new Date().toISOString(),
    action: 'reject',
    commitId,
    from: previousDraft,
    dataGroup: group.id,
    actor
  });
  return getVersionStatus(dataGroupId);
}

function recoverVersionStore(dataGroupId) {
  const { group, storeDir, draftDir, refs } = ensureVersionStore(dataGroupId);
  const journalPath = path.join(storeDir, JOURNAL_FILENAME);
  if (fs.existsSync(journalPath)) {
    try {
      applyJournal(storeDir, readJsonFile(journalPath), group);
    } catch (error) {
      console.error(`[version] 无法恢复 ${group.id} 的审批日志：${error.message}`);
      return ensureVersionStore(dataGroupId).refs;
    }
  }

  const currentRefs = readRefs(storeDir) || refs;
  const head = readCommit(storeDir, currentRefs.draft);
  let draftTree;
  try {
    draftTree = captureTree(draftDir, storeDir, group.id);
  } catch (error) {
    const backupDir = path.join(storeDir, `draft-corrupt-${Date.now()}`);
    fs.renameSync(draftDir, backupDir);
    materializeDraftFromCommit(storeDir, draftDir, currentRefs.draft, group.id);
    draftTree = captureTree(draftDir, storeDir, group.id);
    appendJsonl(storeDir, REFLOG_FILENAME, {
      at: new Date().toISOString(),
      action: 'corrupt-draft-backup',
      dataGroup: group.id,
      backup: path.basename(backupDir),
      error: error.message
    });
    console.error(`[version] ${group.id} 的草稿损坏，已备份到 ${backupDir} 并从提交恢复`);
  }
  const legacyUploadsOnly = head.tree.uploads === undefined
    && sameTreeContentIgnoringUploads(head.tree, draftTree);
  if (!legacyUploadsOnly && draftTree.treeHash !== head.tree.treeHash) {
    const recovered = createCommit(storeDir, {
      parent: currentRefs.draft,
      tree: draftTree,
      message: '恢复上次未提交的草稿修改',
      author: '系统',
      actorType: 'system'
    });
    currentRefs.draft = recovered.id;
    writeRefs(storeDir, currentRefs);
    writeDraftState(storeDir, recovered);
    appendJsonl(storeDir, REFLOG_FILENAME, {
      at: new Date().toISOString(),
      action: 'recover',
      commitId: recovered.id,
      dataGroup: group.id
    });
  }

  const approved = readCommit(storeDir, currentRefs.approved);
  let liveTree;
  try {
    liveTree = captureTree(group.path, storeDir, group.id);
  } catch (error) {
    materializeTree(storeDir, approved.tree, group.path);
    const draftTree = readCommit(storeDir, currentRefs.draft).tree;
    syncLiveUploads(storeDir, group, approved.tree, draftTree);
    liveTree = captureTree(group.path, storeDir, group.id);
    appendJsonl(storeDir, REFLOG_FILENAME, {
      at: new Date().toISOString(),
      action: 'restore-corrupt-approved',
      commitId: currentRefs.approved,
      dataGroup: group.id,
      error: error.message
    });
    console.error(`[version] ${group.id} 的正式数据损坏，已从提交 ${currentRefs.approved} 恢复`);
  }

  const contentFileCount = (tree) => Object.keys(tree.files || {}).filter((name) => name !== DATA_GROUP_FILENAME).length;
  const liveIsEmpty = contentFileCount(liveTree) === 0 && Object.keys(liveTree.pages).length === 0;
  const approvedHasContent = contentFileCount(approved.tree) > 0 || Object.keys(approved.tree.pages).length > 0;
  if (liveIsEmpty && approvedHasContent) {
    // A missing/empty approved directory is more likely an accident than an
    // intentional "delete everything" edit. Restore it instead of importing an
    // empty pending commit that would delete all content on approval.
    materializeTree(storeDir, approved.tree, group.path);
    const draftTree = readCommit(storeDir, currentRefs.draft).tree;
    syncLiveUploads(storeDir, group, approved.tree, draftTree);
    liveTree = captureTree(group.path, storeDir, group.id);
    appendJsonl(storeDir, REFLOG_FILENAME, {
      at: new Date().toISOString(),
      action: 'restore-empty-approved',
      commitId: currentRefs.approved,
      dataGroup: group.id
    });
    console.error(`[version] ${group.id} 的正式数据为空，已从提交 ${currentRefs.approved} 恢复`);
  }
  if (liveTree.treeHash !== approved.tree.treeHash && !sameTreeContentCompatible(approved.tree, liveTree)) {
    const draftHead = readCommit(storeDir, currentRefs.draft);
    if (currentRefs.draft === currentRefs.approved && draftHead.tree.treeHash === approved.tree.treeHash) {
      // Treat a change made outside the app as a pending draft commit, then
      // restore the approved files. The change still needs explicit approval.
      const imported = createCommit(storeDir, {
        parent: currentRefs.approved,
        tree: liveTree,
        message: '检测到外部修改（待审批）',
        author: '系统',
        actorType: 'system'
      });
      materializeDraftFromCommit(storeDir, draftDir, imported.id, group.id);
      materializeTree(storeDir, approved.tree, group.path);
      currentRefs.draft = imported.id;
      currentRefs.drift = false;
      writeRefs(storeDir, currentRefs);
      syncLiveUploads(storeDir, group, approved.tree, imported.tree);
      appendJsonl(storeDir, REFLOG_FILENAME, {
        at: new Date().toISOString(),
        action: 'import-external-pending',
        commitId: imported.id,
        dataGroup: group.id
      });
    } else if (currentRefs.drift !== true) {
      currentRefs.drift = true;
      writeRefs(storeDir, currentRefs);
    }
  } else if (currentRefs.drift) {
    currentRefs.drift = false;
    writeRefs(storeDir, currentRefs);
  }

  return currentRefs;
}

function versionRetentionDays() {
  const raw = process.env.KB_VERSION_RETENTION_DAYS;
  if (raw === undefined || raw === '') return 20;
  const value = Number(raw);
  if (value === 0) return 0;
  return Number.isFinite(value) && value > 0 ? value : 20;
}

function retentionTime(value) {
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

function collectTreeObjectReferences(tree, objectHashes, uploadHashes) {
  for (const hash of Object.values(tree?.files || {})) {
    if (typeof hash === 'string' && hash) objectHashes.add(hash);
  }
  for (const hash of Object.values(tree?.pages || {})) {
    if (typeof hash === 'string' && hash) objectHashes.add(hash);
  }
  for (const meta of Object.values(tree?.uploads || {})) {
    if (meta && typeof meta.hash === 'string' && meta.hash) uploadHashes.add(meta.hash);
  }
}

function removeOldAmendedCommits(storeDir, cutoff) {
  const amendedDir = path.join(storeDir, COMMITS_DIRNAME, 'amended');
  if (!fs.existsSync(amendedDir)) return 0;
  let removed = 0;
  for (const entry of fs.readdirSync(amendedDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const filePath = path.join(amendedDir, entry.name);
    try {
      const record = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      if (retentionTime(record.supersededAt || record.updatedAt || record.createdAt) < cutoff) {
        fs.rmSync(filePath, { force: true });
        removed += 1;
      }
    } catch {
      // Leave malformed amendment records for manual inspection.
    }
  }
  return removed;
}

function pruneJsonlMetadata(storeDir, fileName, cutoff, keepCommitIds) {
  const filePath = path.join(storeDir, fileName);
  if (!fs.existsSync(filePath)) return 0;
  const lines = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/);
  const kept = [];
  let removed = 0;
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const record = JSON.parse(line);
      const keep = retentionTime(record?.at) >= cutoff
        || (record?.commitId && keepCommitIds.has(record.commitId));
      if (keep) kept.push(line);
      else removed += 1;
    } catch {
      // Preserve malformed audit lines rather than silently dropping them.
      kept.push(line);
    }
  }
  if (removed > 0) atomicWrite(filePath, `${kept.join('\n')}${kept.length ? '\n' : ''}`);
  return removed;
}

function pruneVersionStore(dataGroupId, { now = Date.now(), days = versionRetentionDays() } = {}) {
  if (!days) return { skipped: true, reason: 'disabled' };
  const { group, storeDir, draftDir, refs } = ensureVersionStore(dataGroupId);
  const approved = readCommit(storeDir, refs.approved);
  if (!isAncestor(storeDir, refs.approved, refs.draft)) {
    return { skipped: true, reason: 'draft-not-descendant-of-approved' };
  }

  const cutoff = now - days * 24 * 60 * 60 * 1000;
  const allCommits = listCommits(storeDir);
  const commitsById = new Map(allCommits.map((commit) => [commit.id, commit]));
  const approvedChain = new Set(commitChain(storeDir, refs.approved));
  const draftChain = commitChain(storeDir, refs.draft);
  const pendingIds = draftChain.filter((id) => !approvedChain.has(id));
  const pendingHasOld = pendingIds.some((id) => retentionTime(commitsById.get(id)?.createdAt) < cutoff);

  let draftId = refs.draft;
  let collapsedPending = false;
  let collapsedCommit = null;
  if (pendingHasOld) {
    // Keep the current draft content, but replace an old pending chain with one
    // fresh checkpoint. This is the only write this cleanup performs; it never
    // touches the draft or approved data directories.
    const draftTree = captureTree(draftDir, storeDir, group.id);
    collapsedCommit = createCommit(storeDir, {
      parent: refs.approved,
      tree: draftTree,
      message: '保留当前草稿（清理旧版本记录）',
      author: '系统',
      actorType: 'system'
    });
    draftId = collapsedCommit.id;
    refs.draft = draftId;
    collapsedPending = true;
    writeDraftState(storeDir, collapsedCommit);
  }

  const keep = new Map();
  const keepCommit = (commit) => {
    if (commit) keep.set(commit.id, commit);
  };
  keepCommit(approved);
  keepCommit(collapsedCommit);
  keepCommit(commitsById.get(draftId));
  if (!pendingHasOld) pendingIds.forEach((id) => keepCommit(commitsById.get(id)));

  // Keep every record newer than the cutoff, plus the latest approved record
  // even if it is older than the cutoff. If the old pending chain was
  // collapsed, its former members are superseded and are not retained merely
  // because they happen to be recent.
  for (const commit of allCommits) {
    if (collapsedPending && pendingIds.includes(commit.id)) continue;
    if (retentionTime(commit.createdAt) >= cutoff) keepCommit(commit);
  }

  for (const commit of keep.values()) {
    if (!commit.parent || keep.has(commit.parent)) continue;
    const updated = {
      ...commit,
      parent: null,
      historyStart: true,
      historyPrunedAt: new Date(now).toISOString()
    };
    atomicWrite(commitPath(storeDir, commit.id), JSON.stringify(updated, null, 2));
    keep.set(commit.id, updated);
  }

  writeRefs(storeDir, refs);

  let deletedCommits = 0;
  for (const commit of allCommits) {
    if (keep.has(commit.id)) continue;
    fs.rmSync(commitPath(storeDir, commit.id), { force: true });
    deletedCommits += 1;
  }

  const amendedRemoved = removeOldAmendedCommits(storeDir, cutoff);
  const reviewsRemoved = pruneJsonlMetadata(storeDir, REVIEWS_FILENAME, cutoff, new Set(keep.keys()));
  const reflogRemoved = pruneJsonlMetadata(storeDir, REFLOG_FILENAME, cutoff, new Set(keep.keys()));

  const objectHashes = new Set();
  const uploadHashes = new Set();
  for (const commit of keep.values()) {
    collectTreeObjectReferences(commit.tree, objectHashes, uploadHashes);
  }

  let deletedObjects = 0;
  const objectsDir = path.join(storeDir, OBJECTS_DIRNAME);
  if (fs.existsSync(objectsDir)) {
    for (const entry of fs.readdirSync(objectsDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const hash = entry.name.slice(0, -5);
      const filePath = path.join(objectsDir, entry.name);
      if (objectHashes.has(hash)) continue;
      if (fs.statSync(filePath).mtimeMs >= cutoff) continue;
      fs.rmSync(filePath, { force: true });
      deletedObjects += 1;
    }
  }

  let deletedUploads = 0;
  const uploadsDir = path.join(storeDir, UPLOADS_DIRNAME);
  if (fs.existsSync(uploadsDir)) {
    for (const entry of fs.readdirSync(uploadsDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.bin')) continue;
      const hash = entry.name.slice(0, -4);
      const filePath = path.join(uploadsDir, entry.name);
      if (uploadHashes.has(hash)) continue;
      if (fs.statSync(filePath).mtimeMs >= cutoff) continue;
      fs.rmSync(filePath, { force: true });
      deletedUploads += 1;
    }
  }

  appendJsonl(storeDir, 'retention.log', {
    at: new Date(now).toISOString(),
    dataGroup: group.id,
    retentionDays: days,
    cutoff: new Date(cutoff).toISOString(),
    keptCommits: keep.size,
    deletedCommits,
    amendedRemoved,
    reviewsRemoved,
    reflogRemoved,
    deletedObjects,
    deletedUploads,
    collapsedPending,
    draft: draftId,
    approved: refs.approved
  });

  return {
    dataGroup: group.id,
    retentionDays: days,
    cutoff,
    keptCommits: keep.size,
    deletedCommits,
    amendedRemoved,
    reviewsRemoved,
    reflogRemoved,
    deletedObjects,
    deletedUploads,
    collapsedPending,
    draft: draftId,
    approved: refs.approved
  };
}

function initializeExistingVersionStores({ dataGroupIds = null } = {}) {
  const groups = dataGroupIds
    ? dataGroupIds.map((id) => getDataGroup(id)).filter((group) => group && group.id)
    : listDataGroups();
  for (const group of groups) {
    const storeDir = getDataGroupStoreDir(group.id);
    if (!fs.existsSync(path.join(storeDir, REFS_FILENAME))) continue;
    try {
      recoverVersionStore(group.id);
      const result = pruneVersionStore(group.id);
      if (!result.skipped && (result.deletedCommits || result.collapsedPending || result.amendedRemoved)) {
        console.log(`[version] ${group.id} 版本记录清理：删除 ${result.deletedCommits} 个提交，保留 ${result.keptCommits} 个${result.collapsedPending ? '，旧待审批已折叠为当前草稿' : ''}`);
      }
    } catch (error) {
      console.error(`[version] 初始化 ${group.id} 失败：${error.message}`);
    }
  }
}

function acquireWriteLock(dataGroupId) {
  const key = getGroup(dataGroupId).id;
  const previous = writeLocks.get(key) || Promise.resolve();
  let releaseInner;
  const current = new Promise((resolve) => {
    releaseInner = resolve;
  });
  const chain = previous.then(() => current);
  writeLocks.set(key, chain);
  return previous.then(() => {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      releaseInner();
      if (writeLocks.get(key) === chain) writeLocks.delete(key);
    };
  });
}

async function withWriteLock(dataGroupId, callback) {
  const release = await acquireWriteLock(dataGroupId);
  try {
    return await callback();
  } finally {
    release();
  }
}

module.exports = {
  captureTree,
  commitDraftChange,
  diffTrees,
  discardExternalChanges,
  ensureDraftInitialized,
  ensureVersionStore,
  getCommitDetail,
  getStorePaths,
  getVersionStatus,
  initializeExistingVersionStores,
  listCommitSummaries,
  materializeTree,
  pruneVersionStore,
  readCommit,
  readRefs,
  restorePageFromCommit,
  recoverVersionStore,
  approveCommit,
  checkoutCommit,
  rejectCommit,
  rollbackCommit,
  acquireWriteLock,
  withWriteLock
};
