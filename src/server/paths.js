const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const UPLOAD_DIR = path.join(PUBLIC_DIR, 'uploads');
const FRONTEND_DIST_DIR = path.join(ROOT_DIR, 'frontend', 'dist');

module.exports = {
  ROOT_DIR,
  DATA_DIR,
  PUBLIC_DIR,
  UPLOAD_DIR,
  FRONTEND_DIST_DIR
};
