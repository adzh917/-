const express = require('express');
const fs = require('fs');
const path = require('path');
const siteRoutes = require('./routes/site');
const navRoutes = require('./routes/nav');
const sectionRoutes = require('./routes/sections');
const pageRoutes = require('./routes/pages');
const dataGroupRoutes = require('./routes/dataGroups');
const { router: uploadRoutes, serveGroupUploads, uploadErrorHandler } = require('./routes/upload');
const contextRoutes = require('./routes/context');
const recycleBinRoutes = require('./routes/recycleBin');
const shareExportRoutes = require('./routes/shareExport');
const versionRoutes = require('./routes/versions');
const agentRoutes = require('./agent/routes');
const { versionCommitMiddleware } = require('./version/middleware');
const { FRONTEND_DIST_DIR, PUBLIC_DIR, SHARED_DIR, UPLOAD_DIR } = require('./paths');
const { runWithDataGroup } = require('./storage/jsonStore');
const { getDataGroup, isSafeDataGroupId } = require('./storage/dataGroups');

const JSON_BODY_LIMIT = process.env.JSON_BODY_LIMIT || '10mb';

function jsonBodyErrorHandler(err, req, res, next) {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: `请求正文过大，当前限制为 ${JSON_BODY_LIMIT}` });
  }
  if (err) return next(err);
  next();
}

function apiErrorHandler(err, req, res, next) {
  if (!err) return next();
  if (!req.path.startsWith('/api')) return next(err);
  res.status(err.status || 500).json({
    error: err.message || '服务器内部错误',
    ...(err.code ? { code: err.code } : {})
  });
}

function dataGroupFromPath(req) {
  const match = req.path.match(/^\/dataGroups\/([^/]+)$/);
  if (!match) return '';
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return '';
  }
}

function isContextFreeApi(req) {
  if (req.path === '/dataGroups' && ['GET', 'POST'].includes(req.method)) return true;
  if (req.path === '/recycleBin' || req.path.startsWith('/recycleBin/')) return true;
  if (/^\/dataGroups\/[^/]+$/.test(req.path) && req.method === 'DELETE') return true;
  return false;
}

function dataGroupMiddleware(req, res, next) {
  // Agent Gateway validates its own explicit dataGroup after its token check.
  if (req.path === '/agent' || req.path.startsWith('/agent/')) return next();

  const pathGroup = req.method === 'PUT' ? dataGroupFromPath(req) : '';
  const requestedGroup = String(
    pathGroup || req.query.dataGroup || req.get('X-Data-Group') || ''
  ).trim();
  const requestedView = req.query.view || req.get('X-Data-View');
  const view = requestedView === 'draft' ? 'draft' : 'approved';

  if (isContextFreeApi(req)) return runWithDataGroup(undefined, next, { view });

  if (!requestedGroup) {
    return res.status(400).json({
      error: '数据组相关请求必须显式指定 dataGroup（查询参数或 X-Data-Group）',
      code: 'DATA_GROUP_REQUIRED'
    });
  }

  if (!isSafeDataGroupId(requestedGroup)) {
    return res.status(400).json({ error: 'dataGroup 格式非法', code: 'INVALID_DATA_GROUP' });
  }
  const group = getDataGroup(requestedGroup);
  if (!group || group.id !== requestedGroup) {
    return res.status(404).json({ error: '数据组不存在', code: 'UNKNOWN_DATA_GROUP' });
  }

  runWithDataGroup(requestedGroup, next, { view });
}

function createApp({ serveFrontend = true } = {}) {
  const app = express();

  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(jsonBodyErrorHandler);
  app.use('/uploads/:dataGroupId', serveGroupUploads);
  app.use('/uploads', express.static(UPLOAD_DIR));
  app.use('/shared', express.static(SHARED_DIR));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', dataGroupMiddleware);
  app.use('/api', versionRoutes);
  app.use('/api/agent', agentRoutes);
  app.use('/api', versionCommitMiddleware);
  app.use('/api', dataGroupRoutes);
  app.use('/api', siteRoutes);
  app.use('/api', navRoutes);
  app.use('/api', sectionRoutes);
  app.use('/api', pageRoutes);
  app.use('/api', uploadRoutes);
  app.use('/api', contextRoutes);
  app.use('/api', recycleBinRoutes);
  app.use('/api', shareExportRoutes);
  app.use(uploadErrorHandler);
  app.use(apiErrorHandler);

  if (serveFrontend && fs.existsSync(FRONTEND_DIST_DIR)) {
    app.get('/readonly', (req, res) => {
      res.redirect('/#/readonly');
    });
    app.get('/readonly/', (req, res) => {
      res.redirect('/#/readonly');
    });
    app.get('/section.html', (req, res) => {
      const id = req.query.id ? encodeURIComponent(req.query.id) : '';
      res.redirect(id ? `/#/section/${id}` : '/#/');
    });
    app.get('/content.html', (req, res) => {
      const id = req.query.id ? encodeURIComponent(req.query.id) : '';
      const params = new URLSearchParams();
      if (req.query.tab) params.set('tab', req.query.tab);
      if (req.query.group) params.set('group', req.query.group);
      const query = params.toString();
      res.redirect(id ? `/#/content/${id}${query ? `?${query}` : ''}` : '/#/');
    });
    app.get('/readonly/index.html', (req, res) => {
      res.redirect('/#/readonly');
    });
    app.get('/readonly/login.html', (req, res) => {
      res.redirect('/#/readonly/login');
    });
    app.get('/readonly/section.html', (req, res) => {
      const id = req.query.id ? encodeURIComponent(req.query.id) : '';
      res.redirect(id ? `/#/readonly/section/${id}` : '/#/readonly');
    });
    app.get('/readonly/content.html', (req, res) => {
      const id = req.query.id ? encodeURIComponent(req.query.id) : '';
      const params = new URLSearchParams();
      if (req.query.tab) params.set('tab', req.query.tab);
      if (req.query.group) params.set('group', req.query.group);
      const query = params.toString();
      res.redirect(id ? `/#/readonly/content/${id}${query ? `?${query}` : ''}` : '/#/readonly');
    });
    app.get('/diagnostic-static.html', (req, res) => {
      res.sendFile(path.join(PUBLIC_DIR, 'diagnostic-static.html'));
    });
    app.get('/diagnostic-js.html', (req, res) => {
      res.sendFile(path.join(PUBLIC_DIR, 'diagnostic-js.html'));
    });
    app.use(express.static(FRONTEND_DIST_DIR));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
      res.sendFile(path.join(FRONTEND_DIST_DIR, 'index.html'));
    });
  } else {
    app.use(express.static(PUBLIC_DIR));
  }

  return app;
}

module.exports = {
  createApp
};
