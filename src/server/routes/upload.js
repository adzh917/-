const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { UPLOAD_DIR } = require('../paths');
const { readJSON } = require('../storage/jsonStore');

const router = express.Router();

function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

ensureUploadDir();

const storage = multer.diskStorage({
  destination(req, file, cb) {
    ensureUploadDir();
    cb(null, UPLOAD_DIR);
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
  res.json({ location: `/uploads/${req.file.filename}` });
});

router.post('/cleanup-images', (req, res) => {
  ensureUploadDir();
  const referenced = getAllReferencedImages();
  const files = fs.readdirSync(UPLOAD_DIR);
  const deleted = [];

  for (const file of files) {
    const filePath = `/uploads/${file}`;
    if (!referenced.has(filePath)) {
      fs.unlinkSync(path.join(UPLOAD_DIR, file));
      deleted.push(file);
    }
  }

  res.json({ deleted, message: `已清理 ${deleted.length} 个未引用的图片` });
});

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
  uploadErrorHandler
};
