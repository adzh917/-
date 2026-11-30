const fs = require('fs');
const path = require('path');
const { DATA_DIR, ROOT_DIR, UPLOAD_DIR } = require('../paths');

const DATA_GROUP_MARKER = 'data-group.json';
const DEFAULT_DATA_GROUP_ID = 'data';
const DATA_GROUP_TYPE = 'local-knowledge-data-group';

const EMPTY_DATA_FILES = {
  'siteTitle.json': { title: '知识库' },
  'siteAppearance.json': { useSpecialLogo: false },
  'nav.json': [],
  'groups.json': {},
  'pages.json': {},
  'pageContents.json': {}
};

function nowIso() {
  return new Date().toISOString();
}

function isSafeDataGroupId(id) {
  return typeof id === 'string' && /^data(?:[A-Za-z0-9_.-]*)$/.test(id) && id.length <= 80;
}

function slugify(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function getMarkerPath(dataDir) {
  return path.join(dataDir, DATA_GROUP_MARKER);
}

function readMarker(dataDir) {
  const markerPath = getMarkerPath(dataDir);
  if (!fs.existsSync(markerPath)) return null;
  try {
    const marker = JSON.parse(fs.readFileSync(markerPath, 'utf-8'));
    if (marker?.type !== DATA_GROUP_TYPE || !isSafeDataGroupId(marker.id)) return null;
    return marker;
  } catch {
    return null;
  }
}

function writeMarker(dataDir, marker) {
  fs.writeFileSync(getMarkerPath(dataDir), JSON.stringify(marker, null, 2), 'utf-8');
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function createMarker(id, name, createdAt = nowIso(), metadata = {}) {
  return {
    type: DATA_GROUP_TYPE,
    version: 1,
    id,
    name: name || id,
    independent: true,
    createdAt,
    description: metadata.description || '',
    cover: metadata.cover || ''
  };
}

function ensureDefaultDataGroup() {
  ensureDir(DATA_DIR);
  const marker = readMarker(DATA_DIR);
  if (marker) return marker;

  const legacyCreatedAt = fs.existsSync(DATA_DIR)
    ? fs.statSync(DATA_DIR).birthtime.toISOString()
    : nowIso();
  const nextMarker = createMarker(DEFAULT_DATA_GROUP_ID, '默认数据', legacyCreatedAt);
  writeMarker(DATA_DIR, nextMarker);
  return nextMarker;
}

function listDataGroups() {
  ensureDefaultDataGroup();
  const groups = [];

  for (const entry of fs.readdirSync(ROOT_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dataDir = path.join(ROOT_DIR, entry.name);
    const marker = readMarker(dataDir);
    if (!marker || marker.id !== entry.name) continue;
    groups.push({
      id: marker.id,
      name: marker.name || marker.id,
      path: dataDir,
      markerFile: DATA_GROUP_MARKER,
      createdAt: marker.createdAt || null,
      description: marker.description || '',
      cover: marker.cover || '',
      isDefault: marker.id === DEFAULT_DATA_GROUP_ID
    });
  }

  return groups.sort((a, b) => {
    if (a.isDefault) return -1;
    if (b.isDefault) return 1;
    return (a.createdAt || '').localeCompare(b.createdAt || '') || a.id.localeCompare(b.id);
  });
}

function getDataGroup(dataGroupId) {
  const id = isSafeDataGroupId(dataGroupId) ? dataGroupId : DEFAULT_DATA_GROUP_ID;
  return listDataGroups().find((group) => group.id === id) || listDataGroups()[0];
}

function resolveDataGroupId(dataGroupId) {
  return getDataGroup(dataGroupId).id;
}

function getDataGroupDir(dataGroupId) {
  return getDataGroup(dataGroupId).path;
}

function getDataGroupStoreDir(dataGroupId) {
  return path.join(getDataGroupDir(dataGroupId), '.kb-agent');
}

function getDataGroupDraftDir(dataGroupId) {
  return path.join(getDataGroupStoreDir(dataGroupId), 'draft');
}

function createDataGroup({ name, description = '', cover = '' } = {}) {
  const readableName = String(name || '').trim() || '新数据组';
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const base = `data-${slugify(readableName) || stamp}`;
  let id = base;
  let index = 2;

  while (fs.existsSync(path.join(ROOT_DIR, id))) {
    id = `${base}-${index}`;
    index += 1;
  }

  const dataDir = path.join(ROOT_DIR, id);
  ensureDir(dataDir);
  ensureDir(path.join(dataDir, 'uploads'));
  writeMarker(dataDir, createMarker(id, readableName, nowIso(), { description, cover }));

  for (const [filename, data] of Object.entries(EMPTY_DATA_FILES)) {
    fs.writeFileSync(path.join(dataDir, filename), JSON.stringify(data, null, 2), 'utf-8');
  }

  return getDataGroup(id);
}

function getUploadDirForDataGroup(dataGroupId) {
  const id = resolveDataGroupId(dataGroupId);
  if (id === DEFAULT_DATA_GROUP_ID) return UPLOAD_DIR;
  return path.join(getDataGroupDir(id), 'uploads');
}

function getUploadPublicPath(dataGroupId, filename) {
  const id = resolveDataGroupId(dataGroupId);
  return id === DEFAULT_DATA_GROUP_ID ? `/uploads/${filename}` : `/uploads/${id}/${filename}`;
}

module.exports = {
  DATA_GROUP_MARKER,
  DEFAULT_DATA_GROUP_ID,
  createDataGroup,
  ensureDefaultDataGroup,
  getDataGroup,
  getDataGroupDir,
  getDataGroupDraftDir,
  getDataGroupStoreDir,
  getUploadDirForDataGroup,
  getUploadPublicPath,
  isSafeDataGroupId,
  listDataGroups,
  resolveDataGroupId
};
