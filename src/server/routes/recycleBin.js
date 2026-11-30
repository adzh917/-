const express = require('express');
const fs = require('fs');
const path = require('path');
const { ROOT_DIR } = require('../paths');
const { isSafeDataGroupId } = require('../storage/dataGroups');
const {
  getArchivePath,
  getRecycleItem,
  listRecycleItems,
  removeRecycleItem
} = require('../storage/recycleBin');

const router = express.Router();

function dataGroupItems() {
  return listRecycleItems().filter((item) => item.type === 'dataGroup');
}

router.get('/recycleBin', (req, res) => {
  res.json({ items: dataGroupItems() });
});

router.post('/recycleBin/:itemId/restore', (req, res, next) => {
  const item = getRecycleItem(req.params.itemId);
  if (!item) return res.status(404).json({ error: '归档项目不存在' });
  if (item.type !== 'dataGroup') return res.status(400).json({ error: '只有数据组归档可以恢复' });

  try {
    const archivePath = getArchivePath(item);
    if (!isSafeDataGroupId(item.dataGroupId)) return res.status(409).json({ error: '数据组 ID 无效，无法恢复' });
    const targetPath = path.join(ROOT_DIR, item.dataGroupId);
    if (!archivePath || !fs.existsSync(archivePath)) return res.status(409).json({ error: '数据组归档不存在，无法恢复' });
    if (fs.existsSync(targetPath)) return res.status(409).json({ error: '同 ID 数据组已存在' });
    fs.renameSync(archivePath, targetPath);
    removeRecycleItem(item.id, { purgeArchive: false });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.delete('/recycleBin/:itemId', (req, res) => {
  const item = removeRecycleItem(req.params.itemId);
  if (!item) return res.status(404).json({ error: '归档项目不存在' });
  res.json({ success: true });
});

router.delete('/recycleBin', (req, res) => {
  const items = listRecycleItems();
  items.forEach((item) => removeRecycleItem(item.id));
  res.json({ success: true, count: items.length });
});

module.exports = router;
