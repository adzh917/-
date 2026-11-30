const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { RECYCLE_BIN_DIR } = require('../paths');

const ITEMS_DIR = path.join(RECYCLE_BIN_DIR, 'items');
const GROUPS_DIR = path.join(RECYCLE_BIN_DIR, 'data-groups');
const INDEX_PATH = path.join(RECYCLE_BIN_DIR, 'index.json');

function ensureRecycleBin() {
  fs.mkdirSync(ITEMS_DIR, { recursive: true });
  fs.mkdirSync(GROUPS_DIR, { recursive: true });
  if (!fs.existsSync(INDEX_PATH)) {
    fs.writeFileSync(INDEX_PATH, JSON.stringify({ version: 1, items: [] }, null, 2), 'utf-8');
  }
}

function readIndex() {
  ensureRecycleBin();
  try {
    const value = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf-8'));
    return Array.isArray(value?.items) ? value : { version: 1, items: [] };
  } catch {
    return { version: 1, items: [] };
  }
}

function writeIndex(index) {
  ensureRecycleBin();
  fs.writeFileSync(INDEX_PATH, JSON.stringify(index, null, 2), 'utf-8');
}

function createRecycleItem({ type, dataGroupId, dataGroupName, label, payload, archivePath = null }) {
  const id = `trash-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const item = {
    id,
    type,
    dataGroupId,
    dataGroupName: dataGroupName || dataGroupId,
    label: label || '未命名项目',
    createdAt: new Date().toISOString()
  };

  ensureRecycleBin();
  if (payload !== undefined) {
    const payloadName = `${id}.json`;
    fs.writeFileSync(path.join(ITEMS_DIR, payloadName), JSON.stringify(payload, null, 2), 'utf-8');
    item.payloadFile = path.join('items', payloadName);
  }
  if (archivePath) {
    item.archivePath = path.relative(RECYCLE_BIN_DIR, archivePath);
  }

  const index = readIndex();
  index.items.unshift(item);
  writeIndex(index);
  return item;
}

function listRecycleItems() {
  return readIndex().items;
}

function getRecycleItem(itemId) {
  return readIndex().items.find((item) => item.id === itemId) || null;
}

function readRecyclePayload(item) {
  if (!item?.payloadFile) return null;
  const payloadPath = path.resolve(RECYCLE_BIN_DIR, item.payloadFile);
  if (!isInside(RECYCLE_BIN_DIR, payloadPath) || !fs.existsSync(payloadPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(payloadPath, 'utf-8'));
  } catch {
    return null;
  }
}

function getArchivePath(item) {
  if (!item?.archivePath) return null;
  const archivePath = path.resolve(RECYCLE_BIN_DIR, item.archivePath);
  return isInside(GROUPS_DIR, archivePath) ? archivePath : null;
}

function removeRecycleItem(itemId, { purgeArchive = true } = {}) {
  const index = readIndex();
  const item = index.items.find((entry) => entry.id === itemId);
  if (!item) return null;

  if (item.payloadFile) {
    const payloadPath = path.resolve(RECYCLE_BIN_DIR, item.payloadFile);
    if (isInside(ITEMS_DIR, payloadPath) && fs.existsSync(payloadPath)) fs.rmSync(payloadPath, { force: true });
  }
  if (purgeArchive) {
    const archivePath = getArchivePath(item);
    if (archivePath && fs.existsSync(archivePath)) fs.rmSync(archivePath, { recursive: true, force: true });
  }

  index.items = index.items.filter((entry) => entry.id !== itemId);
  writeIndex(index);
  return item;
}

function isInside(parent, target) {
  const relative = path.relative(path.resolve(parent), path.resolve(target));
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

module.exports = {
  GROUPS_DIR,
  createRecycleItem,
  getArchivePath,
  getRecycleItem,
  listRecycleItems,
  readRecyclePayload,
  removeRecycleItem,
  ensureRecycleBin
};
