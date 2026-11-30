const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const UPLOAD_DIR = path.join(PUBLIC_DIR, 'uploads');
const FRONTEND_DIST_DIR = path.join(ROOT_DIR, 'frontend', 'dist');
const RECYCLE_BIN_DIR = path.join(ROOT_DIR, '.recycle-bin');
const SHARED_DIR = path.join(PUBLIC_DIR, 'shared');

module.exports = {
  ROOT_DIR,
  DATA_DIR,
  PUBLIC_DIR,
  UPLOAD_DIR,
  FRONTEND_DIST_DIR,
  RECYCLE_BIN_DIR,
  SHARED_DIR
};
