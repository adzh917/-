const express = require('express');
const { getCurrentDataGroupId, runWithDataGroup } = require('../storage/jsonStore');
const { getDataGroup, listDataGroups } = require('../storage/dataGroups');
const { createShareExport } = require('../utils/shareExport');

const router = express.Router();

router.post('/shareExport', async (req, res, next) => {
  try {
    const requestedId = req.query.dataGroup || req.get('X-Data-Group');
    if (requestedId && !listDataGroups().some((group) => group.id === requestedId)) {
      return res.status(404).json({ error: '选择的数据组已不存在，请重新选择后导出' });
    }
    const dataGroup = getDataGroup(getCurrentDataGroupId());
    const result = await runWithDataGroup(dataGroup.id, () => createShareExport(dataGroup, {
      outputDir: req.body?.outputDir,
      origin: `${req.protocol}://${req.get('host')}`
    }), { view: 'approved' });
    res.status(201).json({
      success: true,
      dataGroup: {
        id: dataGroup.id,
        name: dataGroup.name
      },
      ...result
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
