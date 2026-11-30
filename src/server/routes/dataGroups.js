const express = require('express');
const fs = require('fs');
const path = require('path');
const {
  DEFAULT_DATA_GROUP_ID,
  createDataGroup,
  getDataGroup,
  getDataGroupDir,
  listDataGroups,
  updateDataGroup
} = require('../storage/dataGroups');
const { runWithDataGroup } = require('../storage/jsonStore');
const { getCollectionSummary } = require('../utils/pageIndex');
const { text, imagePath } = require('../utils/metadata');
const { GROUPS_DIR, createRecycleItem } = require('../storage/recycleBin');

const router = express.Router();

router.get('/dataGroups', (req, res) => {
  res.json({
    defaultId: DEFAULT_DATA_GROUP_ID,
    groups: listDataGroups().map(({ path, ...group }) => ({
      ...group,
      stats: runWithDataGroup(group.id, () => getCollectionSummary({ includePrivate: req.query.view !== 'readonly' }))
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
  if (getDataGroup(requestedId).id !== requestedId) return res.status(404).json({ error: '数据组不存在' });
  const metadata = {};
  if (req.body.name !== undefined) {
    metadata.name = text(req.body.name, 120);
    if (!metadata.name) return res.status(400).json({ error: '名称不能为空' });
  }
  if (req.body.description !== undefined) metadata.description = text(req.body.description, 2000);
  if (req.body.cover !== undefined) metadata.cover = imagePath(req.body.cover, requestedId);
  const { path, ...group } = updateDataGroup(requestedId, metadata);
  res.json({ success: true, group });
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
