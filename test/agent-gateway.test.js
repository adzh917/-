const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
process.env.KB_AGENT_TOKEN = 'test-agent-token';

const { ROOT_DIR } = require('../src/server/paths');
const { createApp } = require('../src/server/app');

function makeAgentGroup() {
  const dir = fs.mkdtempSync(path.join(ROOT_DIR, 'data-agent-test-'));
  const id = path.basename(dir);
  fs.writeFileSync(path.join(dir, 'data-group.json'), JSON.stringify({
    type: 'local-knowledge-data-group', version: 1, id, name: 'Agent test', independent: true, createdAt: new Date().toISOString()
  }));
  fs.writeFileSync(path.join(dir, 'siteTitle.json'), JSON.stringify({ title: 'Agent KB' }));
  fs.writeFileSync(path.join(dir, 'siteAppearance.json'), JSON.stringify({ useSpecialLogo: false }));
  fs.writeFileSync(path.join(dir, 'nav.json'), JSON.stringify([{ id: 'tab-1', name: 'Tab' }]));
  fs.writeFileSync(path.join(dir, 'groups.json'), JSON.stringify({ 'tab-1': [{ id: 'group-1', name: 'Group' }] }));
  fs.writeFileSync(path.join(dir, 'pages.json'), JSON.stringify({
    'group-1': [{ id: 'page-1', title: 'Page', status: 'draft', tags: ['old'] }]
  }));
  fs.writeFileSync(path.join(dir, 'pageContents.json'), JSON.stringify({
    'page-1': { content: '<p>old</p>', markdown: 'old' }
  }));
  return { dir, id };
}

async function withServer(t, callback) {
  const group = makeAgentGroup();
  t.after(() => fs.rmSync(group.dir, { recursive: true, force: true }));
  const server = createApp({ serveFrontend: false }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await callback({ ...group, base, q: `?dataGroup=${encodeURIComponent(group.id)}` });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function authHeaders() {
  return { Authorization: 'Bearer test-agent-token', 'Content-Type': 'application/json' };
}

test('Agent Gateway：token、catalog、读取、提交和冲突', async (t) => {
  await withServer(t, async ({ id, base, q }) => {
    const unauthorized = await fetch(`${base}/api/agent/v1/catalog${q}`);
    assert.equal(unauthorized.status, 401);

    const catalogResponse = await fetch(`${base}/api/agent/v1/catalog${q}`, { headers: authHeaders() });
    assert.equal(catalogResponse.status, 200);
    const catalog = await catalogResponse.json();
    assert.equal(catalog.pages.length, 1);
    assert.equal(catalog.pages[0].pageId, 'page-1');

    const page = await (await fetch(`${base}/api/agent/v1/page/page-1${q}`, { headers: authHeaders() })).json();
    assert.equal(page.markdown, 'old');
    assert.ok(page.baseHash);

    const commitResponse = await fetch(`${base}/api/agent/v1/commit${q}`, {
      method: 'POST',
      headers: { ...authHeaders(), 'X-KB-Actor': 'agent:test' },
      body: JSON.stringify({
        message: 'Agent edit',
        changes: [{
          pageId: 'page-1',
          baseHash: page.baseHash,
          markdown: '::: center\n# New\n:::\n\n- one\n- two',
          meta: { tags: ['new'] }
        }]
      })
    });
    const commitBody = await commitResponse.json();
    assert.equal(commitResponse.status, 200, JSON.stringify(commitBody));
    assert.equal(commitBody.commit.status, 'pending');
    assert.match(commitBody.reviewPath, new RegExp(`dataGroup=.*${id}`));

    const status = await (await fetch(`${base}/api/versions/status${q}&view=draft`)).json();
    assert.equal(status.pendingCount, 1);
    assert.equal(status.draft.actorType, 'agent');
    assert.equal(status.draft.author, 'agent:test');

    const updated = await (await fetch(`${base}/api/agent/v1/page/page-1${q}`, { headers: authHeaders() })).json();
    assert.match(updated.markdown, /New/);
    assert.deepEqual(updated.tags, ['new']);

    const search = await (await fetch(`${base}/api/agent/v1/search${q}&q=New`, { headers: authHeaders() })).json();
    assert.equal(search.results[0].pageId, 'page-1');
    const contextResponse = await fetch(`${base}/api/agent/v1/context${q}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ pageIds: ['page-1'], maxChars: 4000 })
    });
    const context = await contextResponse.json();
    assert.equal(contextResponse.status, 200);
    assert.match(context.context, /New/);
    assert.equal(context.sources[0].pageId, 'page-1');
    const agentStatus = await (await fetch(`${base}/api/agent/v1/status${q}`, { headers: authHeaders() })).json();
    assert.equal(agentStatus.pendingCount, 1);
    assert.equal(agentStatus.draftId, commitBody.commit.id);

    const conflictResponse = await fetch(`${base}/api/agent/v1/commit${q}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        message: 'stale',
        changes: [{ pageId: 'page-1', baseHash: page.baseHash, markdown: 'stale' }]
      })
    });
    const conflict = await conflictResponse.json();
    assert.equal(conflictResponse.status, 409);
    assert.equal(conflict.code, 'PAGE_CONFLICT');
    const after = await (await fetch(`${base}/api/versions/status${q}&view=draft`)).json();
    assert.equal(after.pendingCount, 1);
  });
});

test('Agent Gateway：创建项目、组别、条目并读取完整 brief', async (t) => {
  await withServer(t, async ({ base, q }) => {
    const denied = await fetch(`${base}/api/agent/v1/create-project${q}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ name: 'No confirmation' })
    });
    assert.equal(denied.status, 400);
    assert.equal((await denied.json()).code, 'USER_CONFIRMATION_REQUIRED');

    const projectResponse = await fetch(`${base}/api/agent/v1/create-project${q}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ name: 'New Project', confirmed: true })
    });
    const projectBody = await projectResponse.json();
    assert.equal(projectResponse.status, 200, JSON.stringify(projectBody));
    const projectId = projectBody.created.project.id;

    const groupResponse = await fetch(`${base}/api/agent/v1/create-group${q}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ tabId: projectId, name: 'New Group', confirmed: true })
    });
    const groupBody = await groupResponse.json();
    assert.equal(groupResponse.status, 200, JSON.stringify(groupBody));
    const groupId = groupBody.created.group.id;

    const pageResponse = await fetch(`${base}/api/agent/v1/create-page${q}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        groupId,
        title: 'New Page',
        markdown: '# New Page\n\ncontent',
        confirmed: true
      })
    });
    const pageBody = await pageResponse.json();
    assert.equal(pageResponse.status, 200, JSON.stringify(pageBody));
    const pageId = pageBody.created.page.id;

    const catalog = await (await fetch(`${base}/api/agent/v1/catalog${q}`, { headers: authHeaders() })).json();
    assert.ok(catalog.pages.some((page) => page.pageId === pageId && page.groupId === groupId));

    const fullContext = await (await fetch(`${base}/api/agent/v1/context${q}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ all: true, maxChars: 100000 })
    })).json();
    assert.match(fullContext.context, /New Page/);
    assert.equal(fullContext.all, true);

    const brief = await (await fetch(`${base}/api/agent/v1/brief${q}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ maxChars: 100000 })
    })).json();
    assert.match(brief.systemPrompt, /数据组/);
    assert.match(brief.systemPrompt, /New Page/);
    assert.ok(brief.structure.some((line) => line.includes('New Project')));
    assert.equal(brief.dataGroup.id.includes('data-agent-test-'), true);
  });
});

test('Agent Gateway：定稿条目和过期 baseCommit 不能写', async (t) => {
  await withServer(t, async ({ dir, base, q }) => {
    const pagesPath = path.join(dir, 'pages.json');
    const pages = JSON.parse(fs.readFileSync(pagesPath, 'utf8'));
    pages['group-1'][0].status = 'final';
    fs.writeFileSync(pagesPath, JSON.stringify(pages, null, 2));

    const page = await (await fetch(`${base}/api/agent/v1/page/page-1${q}`, { headers: authHeaders() })).json();
    assert.equal(page.status, 'final');
    const lockedResponse = await fetch(`${base}/api/agent/v1/commit${q}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        message: 'final edit',
        changes: [{ pageId: 'page-1', baseHash: page.baseHash, markdown: 'nope' }]
      })
    });
    const locked = await lockedResponse.json();
    assert.equal(lockedResponse.status, 409);
    assert.equal(locked.code, 'FINAL_PAGE_LOCKED');

    const staleResponse = await fetch(`${base}/api/agent/v1/commit${q}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        message: 'stale base',
        baseCommit: 'c-00000000000000-000000',
        changes: [{ pageId: 'page-1', baseHash: page.baseHash, markdown: 'nope' }]
      })
    });
    const stale = await staleResponse.json();
    assert.equal(staleResponse.status, 409);
    assert.equal(stale.code, 'STALE_BASE_COMMIT');
  });
});
