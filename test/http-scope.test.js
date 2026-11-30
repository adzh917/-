const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key)
  };
}

test('前端请求：实际发出的 API 请求同时带 query 与 X-Data-Group', async () => {
  const sourceDir = path.join(__dirname, '..', 'frontend', 'src');
  const utilsSource = fs.readFileSync(path.join(sourceDir, 'utils', 'dataGroups.js'), 'utf8');
  const utilsUrl = `data:text/javascript,${encodeURIComponent(utilsSource)}`;
  const httpSource = fs.readFileSync(path.join(sourceDir, 'api', 'http.js'), 'utf8')
    .replace("from '../utils/dataGroups'", `from ${JSON.stringify(utilsUrl)}`);
  const httpUrl = `data:text/javascript,${encodeURIComponent(httpSource)}`;

  const previousWindow = global.window;
  const previousFetch = global.fetch;
  const calls = [];
  const window = {
    location: { origin: 'http://localhost', hash: '#/content/page?dataGroup=tab-a' },
    localStorage: memoryStorage({ 'knowledge-data-group:admin': 'tab-c' }),
    sessionStorage: memoryStorage({ 'knowledge-data-group:admin': 'tab-b' }),
    dispatchEvent() {}
  };
  global.window = window;
  global.fetch = async (url, options = {}) => {
    calls.push({ url, options });
    return {
      ok: true,
      headers: new Headers(),
      json: async () => ({ ok: true })
    };
  };

  try {
    const http = await import(httpUrl);
    await http.get('/api/allPages');
    const first = new URL(calls[0].url, 'http://localhost');
    assert.equal(first.searchParams.get('dataGroup'), 'tab-a');
    assert.equal(first.searchParams.get('view'), 'draft');
    assert.equal(calls[0].options.headers['X-Data-Group'], 'tab-a');

    // Home has no route query: the tab's own session value must win over
    // the shared localStorage seed left by another tab.
    window.location.hash = '#/';
    await http.get('/api/allPages');
    const second = new URL(calls[1].url, 'http://localhost');
    assert.equal(second.searchParams.get('dataGroup'), 'tab-b');
    assert.equal(calls[1].options.headers['X-Data-Group'], 'tab-b');
  } finally {
    global.window = previousWindow;
    global.fetch = previousFetch;
  }
});
