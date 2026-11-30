const test = require('node:test');
const assert = require('node:assert/strict');
const { getInternalPageId, renderMarkdown } = require('../src/server/agent/markdown');

test('Agent 渲染器：普通段落带默认对齐类，HTML 不直出', () => {
  assert.equal(renderMarkdown('hello'), '<p class="ql-align-justify">hello</p>');
  assert.match(renderMarkdown('<script>alert(1)</script>'), /&lt;script&gt;/);
});

test('Agent 渲染器：显式对齐和遮挡语法', () => {
  assert.equal(
    renderMarkdown('::: center\n# 标题\n:::'),
    '<h1 class="ql-align-center">标题</h1>'
  );
  assert.equal(
    renderMarkdown('[[秘密]]'),
    '<p class="ql-align-justify"><span class="kb-redacted">秘密</span></p>'
  );
});

test('Agent 渲染器：表格内换行和内部链接', () => {
  const table = renderMarkdown('| a | b |\n| --- | --- |\n| x<br>y | z |');
  assert.match(table, /<br>/);
  assert.match(table, /ql-align-justify/);
  assert.equal(getInternalPageId('kb-page:page-1'), 'page-1');
  assert.equal(getInternalPageId('/#/content/page-1?tab=t'), 'page-1');
  const html = renderMarkdown('[打开](/#/content/page-1?tab=t&group=g)');
  assert.match(html, /href="kb-page:page-1"/);
});
