const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createApp } = require('../src/server/app');
const { createDataGroup, getDataGroupDir } = require('../src/server/storage/dataGroups');

function writeGroupData(group, pageId, title) {
  const dir = getDataGroupDir(group.id);
  fs.writeFileSync(path.join(dir, 'nav.json'), JSON.stringify([{ id: 'tab-1', name: 'Tab' }]));
  fs.writeFileSync(path.join(dir, 'groups.json'), JSON.stringify({ 'tab-1': [{ id: 'group-1', name: 'Group' }] }));
  fs.writeFileSync(path.join(dir, 'pages.json'), JSON.stringify({
    'group-1': [{ id: pageId, title, status: 'draft' }]
  }));
  fs.writeFileSync(path.join(dir, 'pageContents.json'), JSON.stringify({
    [pageId]: { content: `<p>${title}</p>`, markdown: title }
  }));
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

test('API 作用域：缺少 dataGroup 拒绝、错组拒绝、设置按路径目标写入', async (t) => {
  const groupA = createDataGroup({ name: 'Scope A' });
  const groupB = createDataGroup({ name: 'Scope B' });
  writeGroupData(groupA, 'page-a', 'A page');
  writeGroupData(groupB, 'page-b', 'B page');
  t.after(() => {
    fs.rmSync(getDataGroupDir(groupA.id), { recursive: true, force: true });
    fs.rmSync(getDataGroupDir(groupB.id), { recursive: true, force: true });
  });

  const server = createApp({ serveFrontend: false }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  try {
    const list = await fetch(`${base}/api/dataGroups`);
    assert.equal(list.status, 200, 'data group list must remain context-free');

    const missing = await fetch(`${base}/api/allPages`);
    assert.equal(missing.status, 400);
    assert.equal((await missing.json()).code, 'DATA_GROUP_REQUIRED');

    const wrongGroup = await fetch(`${base}/api/pageContent/page-a?dataGroup=${encodeURIComponent(groupB.id)}&view=draft`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Data-Group': groupB.id },
      body: JSON.stringify({ content: '<p>wrong</p>', markdown: 'wrong' })
    });
    assert.equal(wrongGroup.status, 404);
    assert.equal((await wrongGroup.json()).code, 'PAGE_NOT_FOUND');

    const bDraftContents = readJsonIfExists(path.join(getDataGroupDir(groupB.id), '.kb-agent', 'draft', 'pageContents.json'));
    assert.ok(!bDraftContents?.['page-a'], 'wrong-group content must not be written');
    const bStatus = await (await fetch(`${base}/api/versions/status?dataGroup=${encodeURIComponent(groupB.id)}&view=draft`)).json();
    assert.equal(bStatus.pendingCount, 0, 'wrong-group request must not create a B commit');

    const valid = await fetch(`${base}/api/pageContent/page-a?view=draft`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Data-Group': groupA.id },
      body: JSON.stringify({ content: '<p>valid</p>', markdown: 'valid' })
    });
    assert.equal(valid.status, 200);

    const aContent = await (await fetch(`${base}/api/pageContent/page-a?dataGroup=${encodeURIComponent(groupA.id)}&view=draft`)).json();
    assert.equal(aContent.markdown, 'valid');
    const bStillMissing = await fetch(`${base}/api/pageContent/page-a?dataGroup=${encodeURIComponent(groupB.id)}&view=draft`);
    assert.equal(bStillMissing.status, 404);

    const settings = await fetch(`${base}/api/dataGroups/${encodeURIComponent(groupB.id)}?dataGroup=${encodeURIComponent(groupA.id)}&view=draft`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Data-Group': groupA.id },
      body: JSON.stringify({ name: 'B changed by path' })
    });
    assert.equal(settings.status, 200);
    const bDraftMarker = readJsonIfExists(path.join(getDataGroupDir(groupB.id), '.kb-agent', 'draft', 'data-group.json'));
    assert.equal(bDraftMarker?.name, 'B changed by path');
    const aDraftMarker = readJsonIfExists(path.join(getDataGroupDir(groupA.id), '.kb-agent', 'draft', 'data-group.json'));
    assert.notEqual(aDraftMarker?.name, 'B changed by path');

    const statusA = await (await fetch(`${base}/api/versions/status?dataGroup=${encodeURIComponent(groupA.id)}&view=draft`)).json();
    assert.equal(statusA.pendingCount, 1);
  } finally {
    // server close is registered in t.after; nothing else.
  }
});
