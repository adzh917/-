const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key)
  };
}

test('前端作用域：session 优先于其他标签页写入的 localStorage，路由 query 优先', async () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'src', 'utils', 'dataGroups.js'), 'utf8');
  const previousWindow = global.window;
  const window = {
    location: { hash: '#/content/page?dataGroup=tab-a' },
    localStorage: memoryStorage(),
    sessionStorage: memoryStorage(),
    dispatchEvent() {}
  };
  global.window = window;
  try {
    const scope = await import(`data:text/javascript,${encodeURIComponent(source)}`);
    scope.setActiveDataGroupId('admin', 'tab-a');
    // Another tab changes the shared preference. This tab's session must win.
    window.localStorage.setItem('knowledge-data-group:admin', 'tab-b');
    assert.equal(scope.getActiveDataGroupId('admin'), 'tab-a');
    assert.equal(scope.getRequestDataGroupId(), 'tab-a');
    window.location.hash = '#/workspace';
    assert.equal(scope.getRequestDataGroupId(), 'tab-a');
    // An explicit switch in this tab is still allowed.
    scope.setActiveDataGroupId('admin', 'tab-b');
    assert.equal(scope.getRequestDataGroupId(), 'tab-b');
  } finally {
    global.window = previousWindow;
  }
});
