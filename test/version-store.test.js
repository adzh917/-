const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT_DIR } = require('../src/server/paths');
const { readJSON, runWithDataGroup, writeJSON } = require('../src/server/storage/jsonStore');
const versionStore = require('../src/server/version/store');

function makeTestGroup() {
  const dir = fs.mkdtempSync(path.join(ROOT_DIR, 'data-test-'));
  const id = path.basename(dir);
  fs.writeFileSync(path.join(dir, 'data-group.json'), JSON.stringify({
    type: 'local-knowledge-data-group',
    version: 1,
    id,
    name: '版本层测试',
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

test('版本层：初始化、提交、批准、拒绝、回滚', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  const first = versionStore.ensureVersionStore(id);
  const firstStatus = versionStore.getVersionStatus(id);
  assert.equal(firstStatus.pendingCount, 0);
  assert.equal(firstStatus.draft.id, firstStatus.approved.id);
  assert.equal(firstStatus.draft.message, '初始化版本库');
  assert.equal(firstStatus.changedPages.length, 0);

  const draftPath = path.join(dir, '.kb-agent', 'draft', 'pageContents.json');
  const draftContents = JSON.parse(fs.readFileSync(draftPath, 'utf-8'));
  assert.equal(draftContents['page-1'].markdown, '第一版');

  runWithDataGroup(id, () => {
    const contents = readJSON('pageContents.json');
    contents['page-1'].markdown = '第二版';
    contents['page-1'].content = '<p>第二版</p>';
    writeJSON('pageContents.json', contents);
  }, { view: 'draft' });

  const liveBefore = runWithDataGroup(id, () => readJSON('pageContents.json'), { view: 'approved' });
  assert.equal(liveBefore['page-1'].markdown, '第一版');

  const commit = versionStore.commitDraftChange(id, { message: '编辑第一页', author: 'agent:test', actorType: 'agent' });
  assert.ok(commit?.id);
  const pending = versionStore.getVersionStatus(id);
  assert.equal(pending.pendingCount, 1);
  assert.equal(pending.changedPages[0].pageId, 'page-1');
  assert.equal(pending.approved.id, firstStatus.approved.id);

  const detail = versionStore.getCommitDetail(id, commit.id);
  assert.equal(detail.diff.pages.length, 1);
  assert.equal(detail.diff.pages[0].before.markdown, '第一版');
  assert.equal(detail.diff.pages[0].after.markdown, '第二版');

  versionStore.approveCommit(id, commit.id, { actor: '你' });
  const liveAfter = runWithDataGroup(id, () => readJSON('pageContents.json'), { view: 'approved' });
  assert.equal(liveAfter['page-1'].markdown, '第二版');
  assert.equal(versionStore.getVersionStatus(id).pendingCount, 0);

  runWithDataGroup(id, () => {
    const contents = readJSON('pageContents.json');
    contents['page-1'].markdown = '第三版';
    contents['page-1'].content = '<p>第三版</p>';
    writeJSON('pageContents.json', contents);
  }, { view: 'draft' });
  const rejectedCommit = versionStore.commitDraftChange(id, { message: '第三次编辑', author: '你' });
  versionStore.rejectCommit(id, rejectedCommit.id, { reason: '不需要' });
  assert.equal(versionStore.getVersionStatus(id).pendingCount, 0);
  const draftAfterReject = JSON.parse(fs.readFileSync(draftPath, 'utf-8'));
  assert.equal(draftAfterReject['page-1'].markdown, '第二版');
  const liveAfterReject = runWithDataGroup(id, () => readJSON('pageContents.json'), { view: 'approved' });
  assert.equal(liveAfterReject['page-1'].markdown, '第二版');

  versionStore.rollbackCommit(id, firstStatus.approved.id, { actor: '你', note: '回到第一版' });
  const liveRolledBack = runWithDataGroup(id, () => readJSON('pageContents.json'), { view: 'approved' });
  assert.equal(liveRolledBack['page-1'].markdown, '第一版');
  const statusAfterRollback = versionStore.getVersionStatus(id);
  assert.equal(statusAfterRollback.draft.id, statusAfterRollback.approved.id);
  assert.equal(statusAfterRollback.pendingCount, 0);
});

test('版本层：未审批提交可以切换，已发布旧版本只能回滚', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  const initial = versionStore.getVersionStatus(id);
  const firstEdit = (() => {
    runWithDataGroup(id, () => {
      const contents = readJSON('pageContents.json');
      contents['page-1'].markdown = 'A';
      contents['page-1'].content = '<p>A</p>';
      writeJSON('pageContents.json', contents);
    }, { view: 'draft' });
    return versionStore.commitDraftChange(id, { message: 'A', author: '你' });
  })();

  const secondEdit = (() => {
    runWithDataGroup(id, () => {
      const contents = readJSON('pageContents.json');
      contents['page-1'].markdown = 'B';
      contents['page-1'].content = '<p>B</p>';
      writeJSON('pageContents.json', contents);
    }, { view: 'draft' });
    return versionStore.commitDraftChange(id, { message: 'B', author: '你' });
  })();

  assert.equal(versionStore.getVersionStatus(id).pendingCount, 2);
  versionStore.checkoutCommit(id, firstEdit.id);
  const draft = runWithDataGroup(id, () => readJSON('pageContents.json'), { view: 'draft' });
  assert.equal(draft['page-1'].markdown, 'A');
  assert.equal(versionStore.getVersionStatus(id).pendingCount, 1);

  versionStore.approveCommit(id, firstEdit.id, { actor: '你' });
  assert.throws(
    () => versionStore.checkoutCommit(id, initial.approved.id),
    (error) => error.code === 'CHECKOUT_NOT_DESCENDANT'
  );
  assert.ok(versionStore.getVersionStatus(id).pendingCount >= 0);
  assert.ok(secondEdit.id);
});

test('版本层：refs 损坏或缺失可从备份恢复', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  versionStore.ensureVersionStore(id);
  const storeDir = path.join(dir, '.kb-agent');
  const refsPath = path.join(storeDir, 'refs.json');
  fs.writeFileSync(refsPath, '{ broken refs', 'utf-8');
  const repaired = versionStore.readRefs(storeDir);
  assert.ok(repaired.draft);
  assert.doesNotThrow(() => JSON.parse(fs.readFileSync(refsPath, 'utf-8')));

  fs.rmSync(refsPath);
  const restored = versionStore.readRefs(storeDir);
  assert.equal(restored.draft, repaired.draft);
  assert.ok(fs.existsSync(refsPath));
});

test('版本层：只改条目资料也会出现在差异里', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  versionStore.ensureVersionStore(id);
  runWithDataGroup(id, () => {
    const pages = readJSON('pages.json');
    pages['group-1'][0].title = '改过的标题';
    pages['group-1'][0].status = 'final';
    writeJSON('pages.json', pages);
  }, { view: 'draft' });

  const commit = versionStore.commitDraftChange(id, { message: '修改条目资料', author: '你' });
  assert.ok(commit);
  const detail = versionStore.getCommitDetail(id, commit.id);
  assert.equal(detail.diff.pages.length, 1);
  assert.equal(detail.diff.pages[0].title, '改过的标题');
  assert.equal(detail.diff.pages[0].status, 'modified');
  const changes = Object.fromEntries(detail.diff.pages[0].metaChanges.map((item) => [item.field, item]));
  assert.equal(changes.title.before, '第一页');
  assert.equal(changes.title.after, '改过的标题');
  assert.equal(changes.status.after, 'final');
  assert.deepEqual(commit.changedPages.map((page) => page.pageId), ['page-1']);
});

test('版本层：正式数据目录被清空时恢复而不是生成空草稿', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  versionStore.ensureVersionStore(id);
  for (const name of fs.readdirSync(dir)) {
    if (name.endsWith('.json') && name !== 'data-group.json') fs.rmSync(path.join(dir, name));
  }

  versionStore.recoverVersionStore(id);
  const status = versionStore.getVersionStatus(id);
  assert.equal(status.pendingCount, 0);
  assert.equal(status.draft.id, status.approved.id);
  const live = JSON.parse(fs.readFileSync(path.join(dir, 'pageContents.json'), 'utf-8'));
  assert.equal(live['page-1'].markdown, '第一版');
});

test('版本层：损坏的草稿和正式文件可从提交恢复', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  versionStore.ensureVersionStore(id);
  const draftDir = path.join(dir, '.kb-agent', 'draft');
  fs.writeFileSync(path.join(draftDir, 'pages.json'), '{ broken json', 'utf-8');
  fs.writeFileSync(path.join(dir, 'pages.json'), '{ broken live json', 'utf-8');

  versionStore.recoverVersionStore(id);
  const recoveredDraft = JSON.parse(fs.readFileSync(path.join(draftDir, 'pages.json'), 'utf-8'));
  const recoveredLive = JSON.parse(fs.readFileSync(path.join(dir, 'pages.json'), 'utf-8'));
  assert.equal(recoveredDraft['group-1'][0].title, '第一页');
  assert.equal(recoveredLive['group-1'][0].title, '第一页');
  const backups = fs.readdirSync(path.join(dir, '.kb-agent')).filter((name) => name.startsWith('draft-corrupt-'));
  assert.equal(backups.length, 1);
});

test('版本层：外部修改会被记录；有草稿时标记漂移', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  const initial = versionStore.getVersionStatus(id);
  const livePath = path.join(dir, 'siteTitle.json');
  fs.writeFileSync(livePath, JSON.stringify({ title: '被外部改了' }, null, 2));

  const refs = versionStore.recoverVersionStore(id);
  assert.equal(refs.drift, false);
  const imported = versionStore.getVersionStatus(id);
  assert.equal(imported.drift, false);
  assert.equal(imported.pendingCount, 1);
  assert.equal(imported.draft.message, '检测到外部修改（待审批）');
  assert.equal(imported.approved.id, initial.approved.id);
  assert.equal(JSON.parse(fs.readFileSync(livePath, 'utf-8')).title, '测试知识库');
  const draftTitle = runWithDataGroup(id, () => readJSON('siteTitle.json'), { view: 'draft' });
  assert.equal(draftTitle.title, '被外部改了');

  runWithDataGroup(id, () => {
    const contents = readJSON('pageContents.json');
    contents['page-1'].markdown = '待审批草稿';
    contents['page-1'].content = '<p>待审批草稿</p>';
    writeJSON('pageContents.json', contents);
  }, { view: 'draft' });
  versionStore.commitDraftChange(id, { message: '待审批', author: '你' });
  fs.writeFileSync(livePath, JSON.stringify({ title: '再次外部修改' }, null, 2));

  const refsAfterPending = versionStore.recoverVersionStore(id);
  assert.equal(refsAfterPending.drift, true);
  assert.equal(versionStore.getVersionStatus(id).drift, true);

  versionStore.discardExternalChanges(id, { note: '放弃外部修改' });
  const afterDiscard = versionStore.getVersionStatus(id);
  assert.equal(afterDiscard.drift, false);
  assert.ok(afterDiscard.pendingCount >= 1);
  assert.equal(JSON.parse(fs.readFileSync(livePath, 'utf-8')).title, '测试知识库');
});

test('版本层：data-group.json 的设置也进入提交和审批', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  versionStore.ensureVersionStore(id);
  runWithDataGroup(id, () => {
    const marker = readJSON('data-group.json');
    marker.name = '改名后的数据组';
    marker.description = '待审批的简介';
    writeJSON('data-group.json', marker);
  }, { view: 'draft' });

  const commit = versionStore.commitDraftChange(id, { message: '修改数据组设置', author: '你' });
  assert.ok(commit);
  assert.ok(commit.changedFiles.includes('data-group.json'));
  const detail = versionStore.getCommitDetail(id, commit.id);
  assert.ok(detail.diff.files.some((file) => file.name === 'data-group.json'));
  assert.equal(detail.diff.dataGroupChanges.find((change) => change.field === 'name').after, '改名后的数据组');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'data-group.json'), 'utf-8')).name, '版本层测试');

  versionStore.approveCommit(id, commit.id, { actor: '你' });
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'data-group.json'), 'utf-8')).name, '改名后的数据组');
});

test('版本层：图片引用进入提交，删除批准后归档，回滚可恢复', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  const uploadDir = path.join(dir, 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });
  const imagePath = path.join(uploadDir, 'pic.png');
  fs.writeFileSync(imagePath, Buffer.from('test-image-bytes'));
  const publicPath = `/uploads/${id}/pic.png`;
  const contentsPath = path.join(dir, 'pageContents.json');
  const liveContents = JSON.parse(fs.readFileSync(contentsPath, 'utf-8'));
  liveContents['page-1'].content = `<p><img src="${publicPath}" alt=""></p>`;
  liveContents['page-1'].markdown = `![pic](${publicPath})`;
  fs.writeFileSync(contentsPath, JSON.stringify(liveContents, null, 2));

  const initial = versionStore.ensureVersionStore(id);
  const initialCommit = versionStore.readCommit(path.join(dir, '.kb-agent'), initial.refs.approved);
  assert.ok(initialCommit.tree.uploads?.[publicPath]);
  assert.ok(fs.existsSync(path.join(dir, '.kb-agent', 'uploads', `${initialCommit.tree.uploads[publicPath].hash}.bin`)));

  runWithDataGroup(id, () => {
    const contents = readJSON('pageContents.json');
    contents['page-1'].content = '<p>无图</p>';
    contents['page-1'].markdown = '无图';
    writeJSON('pageContents.json', contents);
  }, { view: 'draft' });
  const removeCommit = versionStore.commitDraftChange(id, { message: '移除图片', author: '你' });
  assert.equal(versionStore.getVersionStatus(id).changedUploads[0].status, 'removed');
  versionStore.approveCommit(id, removeCommit.id, { actor: '你' });
  assert.equal(fs.existsSync(imagePath), false, '批准后图片应从活动上传目录移出');

  const archiveRoot = path.join(dir, '.kb-agent', 'uploads-archive');
  const archived = fs.existsSync(archiveRoot)
    ? fs.readdirSync(archiveRoot, { recursive: true }).filter((name) => name.endsWith('pic.png'))
    : [];
  assert.equal(archived.length, 1, '图片应保留在归档目录');

  versionStore.rollbackCommit(id, initial.refs.approved, { actor: '你' });
  assert.equal(fs.existsSync(imagePath), true, '回滚应把图片恢复到活动目录');
  assert.match(runWithDataGroup(id, () => readJSON('pageContents.json'), { view: 'approved' })['page-1'].markdown, /pic\.png/);
});

test('版本层：可以从旧提交恢复单个条目到草稿', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  const initial = versionStore.ensureVersionStore(id);
  const initialId = initial.refs.draft;

  runWithDataGroup(id, () => {
    const pages = readJSON('pages.json');
    pages['group-1'] = [];
    writeJSON('pages.json', pages);
    const contents = readJSON('pageContents.json');
    delete contents['page-1'];
    writeJSON('pageContents.json', contents);
  }, { view: 'draft' });
  const deleteCommit = versionStore.commitDraftChange(id, { message: '删除条目', author: '你' });
  versionStore.approveCommit(id, deleteCommit.id, { actor: '你' });
  assert.equal(runWithDataGroup(id, () => readJSON('pages.json'), { view: 'approved' })['group-1'].length, 0);

  const restored = versionStore.restorePageFromCommit(id, initialId, 'page-1');
  assert.ok(restored?.id);
  assert.equal(versionStore.getVersionStatus(id).pendingCount, 1);
  assert.equal(runWithDataGroup(id, () => readJSON('pages.json'), { view: 'draft' })['group-1'][0].id, 'page-1');
  assert.equal(runWithDataGroup(id, () => readJSON('pages.json'), { view: 'approved' })['group-1'].length, 0);
  assert.throws(
    () => versionStore.restorePageFromCommit(id, initialId, 'page-1'),
    (error) => error.code === 'PAGE_EXISTS'
  );

  versionStore.approveCommit(id, restored.id, { actor: '你' });
  assert.equal(runWithDataGroup(id, () => readJSON('pages.json'), { view: 'approved' })['group-1'][0].title, '第一页');
});

test('版本层：非默认组引用 /uploads/ 旧路径也会进入版本库', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  const filename = `legacy-${Date.now()}-${Math.random().toString(16).slice(2)}.png`;
  const publicPath = `/uploads/${filename}`;
  const publicFile = path.join(ROOT_DIR, 'public', 'uploads', filename);
  fs.mkdirSync(path.dirname(publicFile), { recursive: true });
  fs.writeFileSync(publicFile, Buffer.from('legacy-image'));
  t.after(() => fs.rmSync(publicFile, { force: true }));

  const contentsPath = path.join(dir, 'pageContents.json');
  const contents = JSON.parse(fs.readFileSync(contentsPath, 'utf-8'));
  contents['page-1'].content = `<p><img src="${publicPath}" alt=""></p>`;
  contents['page-1'].markdown = `![legacy](${publicPath})`;
  fs.writeFileSync(contentsPath, JSON.stringify(contents, null, 2));

  const initial = versionStore.ensureVersionStore(id);
  const commit = versionStore.readCommit(path.join(dir, '.kb-agent'), initial.refs.approved);
  assert.ok(commit.tree.uploads?.[publicPath]?.hash);
  assert.ok(fs.existsSync(path.join(dir, '.kb-agent', 'uploads', `${commit.tree.uploads[publicPath].hash}.bin`)));

  runWithDataGroup(id, () => {
    const contents = readJSON('pageContents.json');
    contents['page-1'].content = '<p>no legacy image</p>';
    contents['page-1'].markdown = 'no legacy image';
    writeJSON('pageContents.json', contents);
  }, { view: 'draft' });
  const remove = versionStore.commitDraftChange(id, { message: 'remove legacy image', author: '你' });
  versionStore.approveCommit(id, remove.id, { actor: '你' });
  assert.equal(fs.existsSync(publicFile), false);
  const archiveRoot = path.join(dir, '.kb-agent', 'uploads-archive');
  const archived = fs.existsSync(archiveRoot) ? fs.readdirSync(archiveRoot, { recursive: true }).filter((name) => name.endsWith(filename)) : [];
  assert.equal(archived.length, 1);
});

test('版本层：旧版本库缺少图片清单时不会凭空生成恢复提交', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  const uploadDir = path.join(dir, 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });
  fs.writeFileSync(path.join(uploadDir, 'legacy.png'), Buffer.from('legacy'));
  const contentsPath = path.join(dir, 'pageContents.json');
  const contents = JSON.parse(fs.readFileSync(contentsPath, 'utf-8'));
  contents['page-1'].markdown = `![x](/uploads/${id}/legacy.png)`;
  fs.writeFileSync(contentsPath, JSON.stringify(contents, null, 2));

  const initial = versionStore.ensureVersionStore(id);
  const storeDir = path.join(dir, '.kb-agent');
  const commitPath = path.join(storeDir, 'commits', `${initial.refs.approved}.json`);
  const commit = JSON.parse(fs.readFileSync(commitPath, 'utf-8'));
  delete commit.tree.uploads;
  delete commit.tree.files['data-group.json'];
  commit.tree.treeHash = require('crypto').createHash('sha256').update(JSON.stringify({
    files: commit.tree.files,
    pages: commit.tree.pages,
    pageOrder: commit.tree.pageOrder
  })).digest('hex');
  fs.writeFileSync(commitPath, JSON.stringify(commit, null, 2));
  fs.rmSync(path.join(storeDir, 'draft', 'data-group.json'), { force: true });

  const recovered = versionStore.recoverVersionStore(id);
  assert.equal(recovered.draft, recovered.approved);
  assert.equal(versionStore.getVersionStatus(id).pendingCount, 0);
});

test('版本层：同一用户同一页面的连续保存会合并为一条待审批提交', async (t) => {
  const { dir, id } = makeTestGroup();
  t.after(() => cleanup(dir));

  versionStore.ensureVersionStore(id);
  const edit = (text) => {
    runWithDataGroup(id, () => {
      const contents = readJSON('pageContents.json');
      contents['page-1'].content = `<p>${text}</p>`;
      contents['page-1'].markdown = text;
      writeJSON('pageContents.json', contents);
    }, { view: 'draft' });
  };

  edit('连续一');
  const first = versionStore.commitDraftChange(id, { message: '连续编辑', author: 'user', actorType: 'user', coalesce: true });
  assert.ok(first);
  edit('连续二');
  const second = versionStore.commitDraftChange(id, { message: '连续编辑', author: 'user', actorType: 'user', coalesce: true });
  assert.equal(second.id, first.id);
  assert.equal(second.amendCount, 1);
  assert.equal(versionStore.getVersionStatus(id).pendingCount, 1);
  assert.equal(versionStore.getCommitDetail(id, first.id).diff.pages[0].after.markdown, '连续二');
  assert.ok(fs.readdirSync(path.join(dir, '.kb-agent', 'commits', 'amended')).length >= 1);

  edit('连续三');
  const agent = versionStore.commitDraftChange(id, { message: 'AI 编辑', author: 'agent:test', actorType: 'agent', coalesce: true });
  assert.notEqual(agent.id, first.id);
  assert.equal(versionStore.getVersionStatus(id).pendingCount, 2);
});

