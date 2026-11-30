const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { getCurrentDataGroupId } = require('../storage/jsonStore');
const { MAX_IMAGE_SIZE, saveUploadedImage } = require('../storage/images');
const {
  getDataGroup,
  getDataGroupDir,
  isSafeDataGroupId,
  resolveDataGroupId
} = require('../storage/dataGroups');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE, files: 1 }
});

router.post('/upload', (req, res, next) => {
  const requestedId = req.query.dataGroup || req.get('X-Data-Group');
  if (requestedId && getDataGroup(requestedId).id !== requestedId) return res.status(404).json({ error: '数据组不存在，请重新选择' });
  const dataGroupId = getCurrentDataGroupId();
  upload.single('image')(req, res, (error) => {
    if (error) return next(error);
    if (!req.file) return res.status(400).json({ error: '没有上传文件' });
    try {
      res.json({ location: saveUploadedImage(req.file.buffer, dataGroupId) });
    } catch (failure) {
      next(failure);
    }
  });
});

function serveGroupUploads(req, res, next) {
  const dataGroupId = req.params.dataGroupId;
  if (!isSafeDataGroupId(dataGroupId) || resolveDataGroupId(dataGroupId) !== dataGroupId) return next();
  const uploadDir = path.join(getDataGroupDir(dataGroupId), 'uploads');
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
  return express.static(uploadDir)(req, res, next);
}

function uploadErrorHandler(err, req, res, next) {
  if (!err) return next();
  if (!req.path.startsWith('/api/upload')) return next(err);
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? '图片不能超过 5 MB' : '请每次上传一张图片';
    return res.status(400).json({ error: message });
  }
  return res.status(err.status || 500).json({ error: `上传失败：${err.message}` });
}

module.exports = {
  router,
  serveGroupUploads,
  uploadErrorHandler
};
