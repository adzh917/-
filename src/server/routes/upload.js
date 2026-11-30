const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { getCurrentDataGroupId, readJSON, runWithDataGroup } = require('../storage/jsonStore');
const { MAX_IMAGE_SIZE, saveUploadedImage } = require('../storage/images');
const { listRecycleItems, readRecyclePayload, getArchivePath } = require('../storage/recycleBin');
const {
  DATA_GROUP_MARKER,
  getDataGroup,
  getDataGroupDir,
  getUploadDirForDataGroup,
  getUploadPublicPath,
  isSafeDataGroupId,
  listDataGroups,
  resolveDataGroupId
} = require('../storage/dataGroups');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE, files: 1 }
});

function getAllReferencedImages() {
  const referenced = new Set();
  function collect(value) {
    if (typeof value === 'string') {
      for (const match of value.matchAll(/\/uploads\/[A-Za-z0-9_%./-]+/g)) {
        try { referenced.add(decodeURIComponent(match[0])); } catch { referenced.add(match[0]); }
      }
    } else if (value && typeof value === 'object') {
      Object.values(value).forEach(collect);
    }
  }
  const referenceFiles = ['pages.json', 'pageContents.json', 'intro.json'];
  for (const group of listDataGroups()) {
    collect(group.cover);
    runWithDataGroup(group.id, () => referenceFiles.forEach((filename) => collect(readJSON(filename))));
  }
  for (const item of listRecycleItems()) {
    const payload = readRecyclePayload(item);
    if (item.payloadFile && !payload) throw new Error('暂时无法读取回收站，已停止图片清理');
    collect(payload);
    const archive = getArchivePath(item);
    if (archive && fs.existsSync(archive)) {
      for (const filename of [DATA_GROUP_MARKER, ...referenceFiles]) {
        const filePath = path.join(archive, filename);
        if (fs.existsSync(filePath)) collect(JSON.parse(fs.readFileSync(filePath, 'utf-8')));
      }
    }
  }
  return referenced;
}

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

router.post('/cleanup-images', (req, res) => {
  const requestedId = req.query.dataGroup || req.get('X-Data-Group');
  if (requestedId && getDataGroup(requestedId).id !== requestedId) return res.status(404).json({ error: '数据组不存在，请重新选择' });
  const uploadDir = getUploadDirForDataGroup(getCurrentDataGroupId());
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
  const referenced = getAllReferencedImages();
  const files = fs.readdirSync(uploadDir);
  const deleted = [];
  const recentUploadCutoff = Date.now() - 24 * 60 * 60 * 1000;

  for (const file of files) {
    if (!/\.(png|jpe?g|jfif|gif|webp|avif)$/i.test(file)) continue;
    const filePath = getUploadPublicPath(getCurrentDataGroupId(), file);
    const stat = fs.lstatSync(path.join(uploadDir, file));
    if (stat.isFile() && stat.mtimeMs < recentUploadCutoff && !referenced.has(filePath)) {
      fs.unlinkSync(path.join(uploadDir, file));
      deleted.push(file);
    }
  }

  res.json({ deleted, message: `已清理 ${deleted.length} 个未引用的图片` });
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
