const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { UPLOAD_DIR } = require('../paths');
const { getCurrentDataGroupId, readJSON } = require('../storage/jsonStore');
const {
  getDataGroupDir,
  getUploadDirForDataGroup,
  getUploadPublicPath,
  isSafeDataGroupId,
  resolveDataGroupId
} = require('../storage/dataGroups');

const router = express.Router();

function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

ensureUploadDir();

const storage = multer.diskStorage({
  destination(req, file, cb) {
    const uploadDir = getUploadDirForDataGroup(getCurrentDataGroupId());
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename(req, file, cb) {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1E9)}`;
    cb(null, unique + path.extname(file.originalname));
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }
});

function extractImagePaths(html) {
  const regex = /<img[^>]+src=["'](\/uploads\/[^"']+)["']/g;
  const paths = [];
  let match;
  while ((match = regex.exec(html)) !== null) {
    paths.push(match[1]);
  }
  return paths;
}

function getAllReferencedImages() {
  const contents = readJSON('pageContents.json') || {};
  const referenced = new Set();
  for (const pageId in contents) {
    extractImagePaths(contents[pageId].content || '').forEach((imagePath) => referenced.add(imagePath));
  }
  return referenced;
}

router.post('/upload', upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: '没有上传文件' });
  res.json({ location: getUploadPublicPath(getCurrentDataGroupId(), req.file.filename) });
});

router.post('/cleanup-images', (req, res) => {
  const uploadDir = getUploadDirForDataGroup(getCurrentDataGroupId());
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
  const referenced = getAllReferencedImages();
  const files = fs.readdirSync(uploadDir);
  const deleted = [];

  for (const file of files) {
    const filePath = getUploadPublicPath(getCurrentDataGroupId(), file);
    if (!referenced.has(filePath)) {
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
    return res.status(400).json({ error: err.message });
  }
  return res.status(500).json({ error: `上传失败：${err.message}` });
}

module.exports = {
  router,
  serveGroupUploads,
  uploadErrorHandler
};
