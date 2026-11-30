const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT_DIR } = require('../src/server/paths');
const { readJSON, runWithDataGroup, writeJSON } = require('../src/server/storage/jsonStore');
const versionStore = require('../src/server/version/store');

const DAY = 24 * 60 * 60 * 1000;

function makeTestGroup() {
  const dir = fs.mkdtempSync(path.join(ROOT_DIR, 'data-retention-test-'));
  const id = path.basename(dir);
  fs.writeFileSync(path.join(dir, 'data-group.json'), JSON.stringify({
    type: 'local-knowledge-data-group',
    version: 1,
    id,
    name: '版本保留测试',
    independent: true,
    createdAt: new Date().toISOString()
  }, null, 2));
  fs.writeFileSync(path.join(dir, 'siteTitle.json'), JSON.stringify({ title: '测试知识库' }, null, 2));
  fs.writeFileSync(path.join(dir, 'siteAppearance.json'), JSON.stringify({ useSpecialLogo: false }, null, 2));
  fs.writeFileSync(path.join(dir, 'nav.json'), JSON.stringify([{ id: 'tab-1', name: '项目一' }], null, 2));
  fs.writeFileSync(path.join(dir, 'groups.json'), JSON.stringify({
    'tab-1': [{ id: 'group-1', name: '组一' }]
  }, null, 2));
  fs.writeFileSync(path.join(dir, 'pages.json'), JSON.stringify({
    'group-1': [{ id: 'page-1', title: '第一页', status: 'draft', summary: '摘要' }]
  }, null, 2));
  fs.writeFileSync(path.join(dir, 'pageContents.json'), JSON.stringify({
    'page-1': { content: '<p>第一版</p>', markdown: '第一版', dropCap: true, paragraphIndent: true }
  }, null, 2));
  return { dir, id };
}

function cleanup(dir) {
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

function editDraft(id, markdown) {
  runWithDataGroup(id, () => {
    const contents = readJSON('pageContents.json');
    contents['page-1'] = { content: `<p>${markdown}</p>`, markdown, dropCap: true, paragraphIndent: true };
    writeJSON('pageContents.json', contents);
  }, { view: 'draft' });
}

function ageCommit(dir, commitId, ageDays) {
  const filePath = path.join(dir, '.kb-agent', 'commits', `${commitId}.json`);
  const commit = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  commit.createdAt = new Date(Date.now() - ageDays * DAY).toISOString();
  fs.writeFileSync(filePath, JSON.stringify(commit, null, 2));
}

function contentsSnapshot(id) {
  const live = runWithDataGroup(id, () => readJSON('pageContents.json'), { view: 'approved' });
  const draft = runWithDataGroup(id, () => readJSON('pageContents.json'), { view: 'draft' });
  return JSON.stringify({ live, draft });
}

test('版本保留：超过 20 天的旧提交被删，最新发布保留，当前草稿不丢', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  const initial = versionStore.ensureVersionStore(id);
  const first = versionStore.getVersionStatus(id).approved.id;
  editDraft(id, '第二版');
  const second = versionStore.commitDraftChange(id, { message: '第二版', author: '你' });
  versionStore.approveCommit(id, second.id);
  editDraft(id, '第三版');
  const third = versionStore.commitDraftChange(id, { message: '第三版', author: '你' });
  versionStore.approveCommit(id, third.id);
  editDraft(id, '第四版');
  const pending = versionStore.commitDraftChange(id, { message: '第四版', author: '你' });

  ageCommit(dir, initial.refs.approved, 30);
  ageCommit(dir, first, 30);
  ageCommit(dir, second.id, 30);
  ageCommit(dir, third.id, 30);
  ageCommit(dir, pending.id, 30);

  const storeDir = path.join(dir, '.kb-agent');
  const latestTree = versionStore.readCommit(storeDir, third.id).tree;
  const referencedObjectHash = Object.values(latestTree.files)[0];
  const referencedObjectPath = path.join(storeDir, 'objects', `${referencedObjectHash}.json`);
  const oldTime = new Date(Date.now() - 30 * DAY);
  fs.utimesSync(referencedObjectPath, oldTime, oldTime);
  const orphanObjectPath = path.join(storeDir, 'objects', `${'0'.repeat(64)}.json`);
  fs.writeFileSync(orphanObjectPath, '{}');
  fs.utimesSync(orphanObjectPath, oldTime, oldTime);

  const before = contentsSnapshot(id);
  const result = versionStore.pruneVersionStore(id);
  assert.equal(result.collapsedPending, true);
  assert.ok(result.deletedCommits >= 3);
  assert.ok(result.deletedObjects >= 1);
  assert.equal(fs.existsSync(referencedObjectPath), true, 'retained tree objects must survive GC');
  assert.equal(fs.existsSync(orphanObjectPath), false, 'old unreferenced objects should be removed');
  assert.equal(result.approved, third.id);
  assert.equal(versionStore.getVersionStatus(id).approved.id, third.id);
  assert.equal(versionStore.getVersionStatus(id).pendingCount, 1);
  assert.equal(contentsSnapshot(id), before, 'cleanup must not touch live or draft data');

  const latest = versionStore.readCommit(path.join(dir, '.kb-agent'), third.id);
  assert.equal(latest.parent, null);
  assert.equal(latest.historyStart, true);
  const currentDraft = versionStore.readCommit(path.join(dir, '.kb-agent'), versionStore.getVersionStatus(id).draft.id);
  assert.equal(currentDraft.message, '保留当前草稿（清理旧版本记录）');
  assert.equal(currentDraft.parent, third.id);
  assert.throws(() => versionStore.readCommit(path.join(dir, '.kb-agent'), initial.refs.approved), /提交不存在/);
  assert.throws(() => versionStore.readCommit(path.join(dir, '.kb-agent'), first), /提交不存在/);
  assert.throws(() => versionStore.readCommit(path.join(dir, '.kb-agent'), pending.id), /提交不存在/);
});

test('版本保留：启动入口只执行一次清理并保留最新发布', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  const initial = versionStore.ensureVersionStore(id);
  editDraft(id, '启动测试版本');
  const approved = versionStore.commitDraftChange(id, { message: '启动测试版本', author: '你' });
  versionStore.approveCommit(id, approved.id);
  ageCommit(dir, initial.refs.approved, 40);
  ageCommit(dir, approved.id, 40);

  const before = contentsSnapshot(id);
  versionStore.initializeExistingVersionStores({ dataGroupIds: [id] });

  assert.equal(versionStore.getVersionStatus(id).approved.id, approved.id);
  assert.equal(contentsSnapshot(id), before, 'startup cleanup must not touch live or draft data');
  assert.throws(() => versionStore.readCommit(path.join(dir, '.kb-agent'), initial.refs.approved), /提交不存在/);
  const latest = versionStore.readCommit(path.join(dir, '.kb-agent'), approved.id);
  assert.equal(latest.parent, null);
  assert.equal(latest.historyStart, true);
});

test('版本保留：近 20 天的待审批链保留，过期父提交被截断', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  const initial = versionStore.ensureVersionStore(id);
  const firstApproved = versionStore.getVersionStatus(id).approved.id;
  editDraft(id, 'A');
  const a = versionStore.commitDraftChange(id, { message: 'A', author: '你' });
  versionStore.approveCommit(id, a.id);
  editDraft(id, 'B');
  const b = versionStore.commitDraftChange(id, { message: 'B', author: '你' });
  versionStore.approveCommit(id, b.id);
  editDraft(id, 'C');
  const pending = versionStore.commitDraftChange(id, { message: 'C', author: '你' });

  ageCommit(dir, initial.refs.approved, 30);
  ageCommit(dir, firstApproved, 30);
  ageCommit(dir, a.id, 30);
  ageCommit(dir, b.id, 30);
  // pending is recent, so the pending chain must not be collapsed.

  const before = contentsSnapshot(id);
  const result = versionStore.pruneVersionStore(id);
  assert.equal(result.collapsedPending, false);
  assert.equal(result.approved, b.id);
  assert.equal(versionStore.getVersionStatus(id).draft.id, pending.id);
  assert.equal(versionStore.getVersionStatus(id).pendingCount, 1);
  assert.equal(contentsSnapshot(id), before, 'cleanup must not touch live or draft data');
  assert.throws(() => versionStore.readCommit(path.join(dir, '.kb-agent'), initial.refs.approved), /提交不存在/);
  assert.throws(() => versionStore.readCommit(path.join(dir, '.kb-agent'), a.id), /提交不存在/);
  const latest = versionStore.readCommit(path.join(dir, '.kb-agent'), b.id);
  assert.equal(latest.parent, null);
  assert.equal(latest.historyStart, true);
});
