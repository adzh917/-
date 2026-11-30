const express = require('express');
const fs = require('fs');
const path = require('path');
const {
  DEFAULT_DATA_GROUP_ID,
  createDataGroup,
  getDataGroup,
  getDataGroupDir,
  getDataGroupStoreDir,
  listDataGroups
} = require('../storage/dataGroups');
const { getCurrentDataGroupId, getCurrentView, readJSON, runWithDataGroup, writeJSON } = require('../storage/jsonStore');
const { getCollectionSummary } = require('../utils/pageIndex');
const { text, imagePath } = require('../utils/metadata');
const { GROUPS_DIR, createRecycleItem } = require('../storage/recycleBin');

const router = express.Router();

function draftGroupMetadata(group) {
  if (getCurrentView() !== 'draft') return {};
  if (!fs.existsSync(path.join(getDataGroupStoreDir(group.id), 'refs.json'))) return {};
  try {
    const marker = runWithDataGroup(group.id, () => readJSON('data-group.json'), { view: 'draft' });
    if (!marker) return {};
    return {
      name: marker.name || group.name,
      description: typeof marker.description === 'string' ? marker.description : group.description,
      cover: typeof marker.cover === 'string' ? marker.cover : group.cover
    };
  } catch {
    return {};
  }
}

router.get('/dataGroups', (req, res) => {
  res.json({
    defaultId: DEFAULT_DATA_GROUP_ID,
    groups: listDataGroups().map(({ path, ...group }) => ({
      ...group,
      ...draftGroupMetadata(group),
      stats: runWithDataGroup(group.id, () => getCollectionSummary({ includePrivate: req.query.view !== 'readonly' }), { view: 'approved' })
    }))
  });
});

router.post('/dataGroups', (req, res) => {
  const group = createDataGroup({ name: req.body?.name, description: req.body?.description, cover: req.body?.cover });
  const { path, ...publicGroup } = group;
  res.status(201).json({ success: true, group: publicGroup });
});

router.put('/dataGroups/:dataGroupId', (req, res) => {
  const requestedId = req.params.dataGroupId;
  if (getCurrentDataGroupId() !== requestedId) {
    return res.status(409).json({ error: '数据组上下文与目标不一致', code: 'DATA_GROUP_CONTEXT_MISMATCH' });
  }
  const liveGroup = getDataGroup(requestedId);
  if (liveGroup.id !== requestedId) return res.status(404).json({ error: '数据组不存在' });
  const metadata = {};
  if (req.body.name !== undefined) {
    metadata.name = text(req.body.name, 120);
    if (!metadata.name) return res.status(400).json({ error: '名称不能为空' });
  }
  if (req.body.description !== undefined) metadata.description = text(req.body.description, 2000);
  if (req.body.cover !== undefined) metadata.cover = imagePath(req.body.cover, requestedId);

  const marker = readJSON('data-group.json') || {
    type: 'local-knowledge-data-group',
    version: 1,
    id: requestedId,
    name: liveGroup.name,
    description: liveGroup.description || '',
    cover: liveGroup.cover || '',
    independent: true,
    createdAt: liveGroup.createdAt || new Date().toISOString()
  };
  const nextMarker = { ...marker, ...metadata };
  writeJSON('data-group.json', nextMarker);
  const { path, ...publicGroup } = liveGroup;
  res.json({
    success: true,
    group: {
      ...publicGroup,
      name: nextMarker.name,
      description: nextMarker.description || '',
      cover: nextMarker.cover || ''
    }
  });
});

router.delete('/dataGroups/:dataGroupId', (req, res) => {
  const requestedId = req.params.dataGroupId;
  const group = getDataGroup(requestedId);
  if (!group || group.id !== requestedId) return res.status(404).json({ error: '数据组不存在' });
  if (group.id === DEFAULT_DATA_GROUP_ID) {
    return res.status(400).json({ error: '默认数据组受保护，不能删除' });
  }

  fs.mkdirSync(GROUPS_DIR, { recursive: true });
  const archivePath = path.join(GROUPS_DIR, `${group.id}-${Date.now()}`);
  fs.renameSync(getDataGroupDir(group.id), archivePath);
  try {
    createRecycleItem({
      type: 'dataGroup',
      dataGroupId: group.id,
      dataGroupName: group.name,
      label: `数据组「${group.name}」`,
      archivePath
    });
  } catch (error) {
    fs.renameSync(archivePath, group.path);
    throw error;
  }

  res.json({ success: true, dataGroupId: group.id });
});

module.exports = router;
