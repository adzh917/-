const express = require('express');
const {
  DEFAULT_DATA_GROUP_ID,
  createDataGroup,
  listDataGroups
} = require('../storage/dataGroups');

const router = express.Router();

router.get('/dataGroups', (req, res) => {
  res.json({
    defaultId: DEFAULT_DATA_GROUP_ID,
    groups: listDataGroups().map(({ path, ...group }) => group)
  });
});

router.post('/dataGroups', (req, res) => {
  const group = createDataGroup({ name: req.body?.name });
  const { path, ...publicGroup } = group;
  res.status(201).json({ success: true, group: publicGroup });
});

module.exports = router;
