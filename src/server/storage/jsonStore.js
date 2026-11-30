const fs = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');
const {
  getDataGroupDir,
  getDataGroupDraftDir,
  resolveDataGroupId
} = require('./dataGroups');

const dataGroupContext = new AsyncLocalStorage();

function normalizeView(view) {
  return view === 'draft' ? 'draft' : 'approved';
}

function currentContext() {
  const value = dataGroupContext.getStore();
  if (typeof value === 'string') {
    return { dataGroupId: resolveDataGroupId(value), view: 'approved' };
  }
  return {
    dataGroupId: resolveDataGroupId(value?.dataGroupId),
    view: normalizeView(value?.view)
  };
}

function getCurrentDataGroupId() {
  return currentContext().dataGroupId;
}

function getCurrentView() {
  return currentContext().view;
}

function runWithDataGroup(dataGroupId, callback, options = {}) {
  const id = resolveDataGroupId(dataGroupId);
  const view = normalizeView(typeof options === 'string' ? options : options?.view);
  return dataGroupContext.run({ dataGroupId: id, view }, callback);
}

function getCurrentDataDir() {
  const { dataGroupId, view } = currentContext();
  if (view === 'draft') return getDataGroupDraftDir(dataGroupId);
  return getDataGroupDir(dataGroupId);
}

function ensureDataDir() {
  const { dataGroupId, view } = currentContext();
  if (view === 'draft') {
    const draftDir = getDataGroupDraftDir(dataGroupId);
    const hasDraftJson = fs.existsSync(draftDir)
      && fs.readdirSync(draftDir).some((name) => name.endsWith('.json'));
    if (!hasDraftJson) {
      // Lazy require avoids a storage <-> version-store cycle.
      require('../version/store').ensureVersionStore(dataGroupId);
    }
    if (!fs.existsSync(draftDir)) fs.mkdirSync(draftDir, { recursive: true });
    return draftDir;
  }

  const dataDir = getDataGroupDir(dataGroupId);
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  return dataDir;
}

function readJSON(filename) {
  const dataDir = ensureDataDir();
  const filePath = path.join(dataDir, filename);
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function writeJSON(filename, data) {
  if (getCurrentView() !== 'draft') {
    const error = new Error('正式数据只能通过审批写入');
    error.status = 409;
    error.code = 'APPROVED_WRITE_BLOCKED';
    throw error;
  }
  const dataDir = ensureDataDir();
  const filePath = path.join(dataDir, filename);
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tempPath, filePath);
}

module.exports = {
  getCurrentDataDir,
  getCurrentDataGroupId,
  getCurrentView,
  readJSON,
  runWithDataGroup,
  writeJSON
};
