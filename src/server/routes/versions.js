const express = require('express');
const { getCurrentDataGroupId } = require('../storage/jsonStore');
const versionStore = require('../version/store');

const router = express.Router();

function currentGroupId() {
  return getCurrentDataGroupId();
}

function actor(req) {
  return {
    actor: String(req.body?.actor || req.get('X-KB-Actor') || '你').slice(0, 120),
    note: String(req.body?.note || '').slice(0, 500)
  };
}

function actorInfo(req) {
  const value = actor(req);
  return {
    ...value,
    actorType: value.actor.startsWith('agent') ? 'agent' : 'user'
  };
}

router.get('/versions/status', async (req, res, next) => {
  try {
    const dataGroupId = currentGroupId();
    const status = await versionStore.withWriteLock(dataGroupId, () => versionStore.getVersionStatus(dataGroupId));
    res.json(status);
  } catch (error) {
    next(error);
  }
});

router.get('/versions/commits', (req, res, next) => {
  try {
    res.json({
      commits: versionStore.listCommitSummaries(currentGroupId(), {
        limit: req.query.limit
      })
    });
  } catch (error) {
    next(error);
  }
});

router.get('/versions/commits/:commitId', (req, res, next) => {
  try {
    res.json(versionStore.getCommitDetail(currentGroupId(), req.params.commitId, {
      against: req.query.against === 'approved' ? 'approved' : 'parent'
    }));
  } catch (error) {
    next(error);
  }
});

router.post('/versions/commits/:commitId/approve', async (req, res, next) => {
  try {
    const dataGroupId = currentGroupId();
    const status = await versionStore.withWriteLock(dataGroupId, () => versionStore.approveCommit(
      dataGroupId,
      req.params.commitId,
      actor(req)
    ));
    res.json({ success: true, status });
  } catch (error) {
    next(error);
  }
});

router.post('/versions/commits/:commitId/reject', async (req, res, next) => {
  try {
    const dataGroupId = currentGroupId();
    const status = await versionStore.withWriteLock(dataGroupId, () => versionStore.rejectCommit(
      dataGroupId,
      req.params.commitId,
      {
        ...actor(req),
        reason: String(req.body?.reason || req.body?.note || '').slice(0, 1000)
      }
    ));
    res.json({ success: true, status });
  } catch (error) {
    next(error);
  }
});

router.post('/versions/commits/:commitId/checkout', async (req, res, next) => {
  try {
    const dataGroupId = currentGroupId();
    const status = await versionStore.withWriteLock(dataGroupId, () => versionStore.checkoutCommit(
      dataGroupId,
      req.params.commitId,
      { actor: String(req.body?.actor || '你') }
    ));
    res.json({ success: true, status });
  } catch (error) {
    next(error);
  }
});

router.post('/versions/commits/:commitId/rollback', async (req, res, next) => {
  try {
    const dataGroupId = currentGroupId();
    const status = await versionStore.withWriteLock(dataGroupId, () => versionStore.rollbackCommit(
      dataGroupId,
      req.params.commitId,
      actor(req)
    ));
    res.json({ success: true, status });
  } catch (error) {
    next(error);
  }
});

router.post('/versions/commits/:commitId/restore-page', async (req, res, next) => {
  try {
    const pageId = String(req.body?.pageId || '').trim();
    if (!pageId) return res.status(400).json({ error: '缺少 pageId' });
    const dataGroupId = currentGroupId();
    const info = actorInfo(req);
    const commit = await versionStore.withWriteLock(dataGroupId, () => versionStore.restorePageFromCommit(
      dataGroupId,
      req.params.commitId,
      pageId,
      {
        overwrite: req.body?.overwrite === true,
        actor: info.actor,
        actorType: info.actorType
      }
    ));
    res.set('X-KB-Commit', commit.id);
    res.json({ success: true, commit: { id: commit.id, shortId: commit.shortId, message: commit.message } });
  } catch (error) {
    next(error);
  }
});

router.post('/versions/discard-external', async (req, res, next) => {
  try {
    const dataGroupId = currentGroupId();
    const status = await versionStore.withWriteLock(dataGroupId, () => versionStore.discardExternalChanges(
      dataGroupId,
      actor(req)
    ));
    res.json({ success: true, status });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
