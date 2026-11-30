const MarkdownIt = require('markdown-it');
const parse5 = require('parse5');

const markdown = new MarkdownIt({
  html: false,
  breaks: false,
  linkify: false
});

const alignClassMap = {
  left: 'ql-align-left',
  center: 'ql-align-center',
  right: 'ql-align-right',
  justify: 'ql-align-justify'
};
const explicitAligns = ['left', 'center', 'right'];
const alignStartPattern = /^:::\s*(left|center|right)\s*$/;
const alignEndPattern = /^:::\s*$/;
const redactionTokenPattern = /\[\[([\s\S]+?)\]\]/g;
const tableBreakPattern = /<br\s*\/?\s*>/gi;

function splitTextToken(state, token) {
  const parts = token.content.split(tableBreakPattern);
  if (parts.length === 1) return [token];
  const tokens = [];
  parts.forEach((part, index) => {
    if (part) {
      const textToken = new state.Token('text', '', 0);
      textToken.content = part;
      tokens.push(textToken);
    }
    if (index < parts.length - 1) {
      tokens.push(new state.Token('hardbreak', 'br', 0));
    }
  });
  return tokens;
}

markdown.core.ruler.after('inline', 'table_cell_breaks', (state) => {
  let inTableCell = false;
  state.tokens.forEach((token) => {
    if (token.type === 'td_open' || token.type === 'th_open') {
      inTableCell = true;
      return;
    }
    if (token.type === 'td_close' || token.type === 'th_close') {
      inTableCell = false;
      return;
    }
    if (!inTableCell || token.type !== 'inline' || !token.children) return;
    token.children = token.children.flatMap((child) => (
      child.type === 'text' ? splitTextToken(state, child) : [child]
    ));
  });
});

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttribute(value) {
  return String(value).replace(/"/g, '&quot;');
}

function walk(node, callback) {
  callback(node);
  for (const child of node.childNodes || []) walk(child, callback);
}

function setAttribute(node, name, value) {
  if (!node.attrs) node.attrs = [];
  const attr = node.attrs.find((entry) => entry.name === name);
  if (attr) attr.value = value;
  else node.attrs.push({ name, value });
}

function getAttribute(node, name) {
  return (node.attrs || []).find((entry) => entry.name === name)?.value || '';
}

function applyAlignmentToBlocks(html, className) {
  const fragment = parse5.parseFragment(html);
  for (const node of fragment.childNodes || []) {
    if (!node.tagName) continue;
    const current = getAttribute(node, 'class');
    setAttribute(node, 'class', `${current} ${className}`.trim());
  }
  return parse5.serialize(fragment);
}

function pageIdFromPath(pathname) {
  const match = pathname.match(/^\/?(?:readonly\/)?content\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : '';
}

function pageIdFromLegacyUrl(url) {
  if (url.pathname !== '/content.html' && url.pathname !== '/readonly/content.html') return '';
  return url.searchParams.get('id') || '';
}

function pageIdFromHash(hash) {
  if (!hash) return '';
  const hashPath = hash.startsWith('#') ? hash.slice(1) : hash;
  return pageIdFromPath(hashPath);
}

function getInternalPageId(href) {
  if (!href) return '';
  if (href.startsWith('kb-page:')) {
    try {
      return decodeURIComponent(href.slice('kb-page:'.length));
    } catch {
      return '';
    }
  }
  try {
    const url = new URL(href, 'http://localhost');
    return pageIdFromHash(url.hash) || pageIdFromPath(url.pathname) || pageIdFromLegacyUrl(url);
  } catch {
    return '';
  }
}

function normalizeInternalLinks(html) {
  const fragment = parse5.parseFragment(html);
  walk(fragment, (node) => {
    if (node.tagName !== 'a') return;
    const href = getAttribute(node, 'href');
    const pageId = getInternalPageId(href);
    if (pageId) setAttribute(node, 'href', `kb-page:${encodeURIComponent(pageId)}`);
  });
  return parse5.serialize(fragment);
}

function renderMarkdownFragment(text) {
  const redactions = [];
  const prepared = text.replace(redactionTokenPattern, (_match, content) => {
    const index = redactions.length;
    redactions.push(content);
    return `KB_REDACTED_${index}_TOKEN`;
  });
  let html = markdown.render(prepared);
  redactions.forEach((content, index) => {
    html = html.replaceAll(
      `KB_REDACTED_${index}_TOKEN`,
      `<span class="kb-redacted">${escapeHtml(content)}</span>`
    );
  });
  return html;
}

function renderAlignedMarkdown(text) {
  const lines = String(text || '').split(/\r?\n/);
  const htmlParts = [];
  let buffer = [];

  function flushBuffer() {
    if (buffer.length === 0) return;
    const html = renderMarkdownFragment(buffer.join('\n')).trim();
    if (html) htmlParts.push(`${applyAlignmentToBlocks(html, alignClassMap.justify)}\n`);
    buffer = [];
  }

  for (let index = 0; index < lines.length; index += 1) {
    const startMatch = lines[index].match(alignStartPattern);
    if (!startMatch) {
      buffer.push(lines[index]);
      continue;
    }

    flushBuffer();
    const align = startMatch[1];
    const innerLines = [];
    index += 1;
    while (index < lines.length && !alignEndPattern.test(lines[index])) {
      innerLines.push(lines[index]);
      index += 1;
    }

    const innerHtml = renderMarkdownFragment(innerLines.join('\n')).trim();
    if (innerHtml) {
      htmlParts.push(`${applyAlignmentToBlocks(innerHtml, escapeAttribute(alignClassMap[align]))}\n`);
    }
  }

  flushBuffer();
  return htmlParts.join('\n');
}

function renderMarkdown(text) {
  return normalizeInternalLinks(renderAlignedMarkdown(text).trim());
}

module.exports = {
  getInternalPageId,
  normalizeInternalLinks,
  renderMarkdown,
  renderMarkdownFragment
};
