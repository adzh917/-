const fs = require('fs');
const path = require('path');
const { createHash, randomUUID } = require('crypto');
const { ROOT_DIR, UPLOAD_DIR } = require('../paths');
const { getUploadDirForDataGroup } = require('../storage/dataGroups');
const { getCurrentDataGroupId, readJSON } = require('../storage/jsonStore');
const { normalizePage } = require('../storage/pageStatus');
const { descriptionToHtml } = require('./description');

const FRONTEND_DIR = path.resolve(__dirname, '../../../frontend');
const INTRO_PAGE_ID = '__intro_page__';

async function createShareExport(dataGroup, { outputDir = '', origin = '' } = {}) {
  const { parseFragment, serialize } = await import('parse5');
  if (getCurrentDataGroupId() !== dataGroup.id) throwExportError('数据组已变更，请重新选择后导出');
  const exportDir = resolveExportDir(outputDir, dataGroup.id);
  const nav = readJSON('nav.json') || [];
  const groups = readJSON('groups.json') || {};
  const pages = readJSON('pages.json') || {};
  const contents = readJSON('pageContents.json') || {};
  const siteTitle = (readJSON('siteTitle.json') || {}).title || dataGroup.name;
  const appearance = readJSON('siteAppearance.json') || {};
  const files = new Map();
  const warnings = new Set();
  const pagePaths = new Map([[INTRO_PAGE_ID, 'intro.html']]);
  const tabPaths = new Map();
  const tabs = nav.map((tab) => {
    tabPaths.set(tab.id, `section/${fileId(tab.id)}.html`);
    return {
      ...tab,
      groups: (groups[tab.id] || []).map((group) => ({
        ...group,
        pages: (pages[group.id] || []).map(normalizePage).filter((page) => page.status !== 'private')
      }))
    };
  });
  for (const tab of tabs) {
    for (const group of tab.groups) {
      for (const page of group.pages) pagePaths.set(page.id, `content/${fileId(page.id)}.html`);
    }
  }

  const logoName = appearance.useSpecialLogo === true ? 'special-logo.svg' : 'logo.svg';
  files.set(`assets/${logoName}`, fs.readFileSync(path.join(FRONTEND_DIR, 'public', 'readonly', logoName)));
  files.set('assets/readonly.css', fs.readFileSync(path.join(FRONTEND_DIR, 'src', 'styles', 'readonly.css')));
  files.set('assets/workspace.css', fs.readFileSync(path.join(FRONTEND_DIR, 'src', 'styles', 'workspace.css')));
  files.set('assets/reading.js', fs.readFileSync(path.join(FRONTEND_DIR, 'src', 'utils', 'staticReading.js')));

  const copyResource = (value, fromFile) => {
    if (!value || /^data:/i.test(value)) return value;
    const url = new URL(value, origin || 'http://knowledge.local');
    if (/^https?:$/.test(url.protocol) && url.origin !== (origin || 'http://knowledge.local') &&
        !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      throwExportError('正文含外部媒体，无法保证离线阅读。请先将媒体上传到知识库，再重新导出。');
    }
    const uploadPath = decodeURIComponent(url.pathname);
    if (!uploadPath.startsWith('/uploads/')) throwExportError('正文含无法离线打包的资源，请先将图片上传到知识库。');
    const segments = uploadPath.slice('/uploads/'.length).split('/');
    let uploadDir = UPLOAD_DIR;
    if (segments.length > 1) {
      if (segments.shift() !== dataGroup.id) throwExportError('正文引用了其他数据组的图片，请先复制到当前数据组后再导出。');
      uploadDir = getUploadDirForDataGroup(dataGroup.id);
    }
    const sourcePath = path.resolve(uploadDir, ...segments);
    if (!isInside(uploadDir, sourcePath) || !fs.existsSync(sourcePath) ||
        !isInside(fs.realpathSync(uploadDir), fs.realpathSync(sourcePath)) || !fs.statSync(sourcePath).isFile()) {
      throwExportError(`图片或附件不存在，未生成不完整的分享包：${uploadPath}`);
    }
    const suffix = path.extname(sourcePath).toLowerCase().replace(/[^a-z0-9.]/g, '');
    const assetPath = `assets/uploads/${fileId(sourcePath)}${suffix}`;
    if (!files.has(assetPath)) files.set(assetPath, fs.readFileSync(sourcePath));
    return relativeHref(fromFile, assetPath) + url.hash;
  };

  const prepareContent = (html, fromFile) => {
    const fragment = parseFragment(String(html || ''));
    const visit = (parent) => {
      parent.childNodes = (parent.childNodes || []).filter((node) => !['script', 'style', 'iframe', 'object', 'embed', 'base', 'meta', 'link', 'form', 'template'].includes(node.tagName));
      for (const node of parent.childNodes) {
        if (!node.tagName) continue;
        node.attrs = (node.attrs || []).filter((attribute) => !attribute.name.startsWith('on') && !['srcdoc', 'action', 'formaction'].includes(attribute.name));
        const href = node.attrs.find((attribute) => attribute.name === 'href');
        if (href) {
          const target = internalTarget(href.value, pagePaths, tabPaths);
          if (target !== undefined) {
            if (target) href.value = relativeHref(fromFile, target);
            else {
              node.attrs = node.attrs.filter((attribute) => attribute !== href && attribute.name !== 'target');
              node.attrs.push({ name: 'aria-disabled', value: 'true' }, { name: 'title', value: '此条目未包含在分享包中' });
              warnings.add('指向私密或不存在条目的链接已禁用，未导出这些条目的正文。');
            }
          } else if (/^(?:https?:\/\/[^/]+)?\/uploads\//i.test(href.value)) {
            href.value = copyResource(href.value, fromFile);
          } else if (!/^(?:https?:|mailto:|tel:|#)/i.test(href.value)) {
            node.attrs = node.attrs.filter((attribute) => attribute !== href);
            warnings.add('无法离线定位的本地链接已禁用。');
          }
        }
        for (const attribute of node.attrs) {
          if (['src', 'poster'].includes(attribute.name)) attribute.value = copyResource(attribute.value, fromFile);
          if (attribute.name === 'srcset') {
            attribute.value = attribute.value.replace(/(data:[^\s]+|[^\s,]+)(\s+[\d.]+[wx])?(?:\s*,\s*|$)/g,
              (match, source, descriptor = '') => `${copyResource(source, fromFile)}${descriptor}${match.trim().endsWith(',') ? ', ' : ''}`);
          }
          if (attribute.name === 'style') {
            attribute.value = attribute.value.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi,
              (match, quote, value) => `url("${copyResource(value, fromFile)}")`);
          }
        }
        visit(node);
      }
    };
    visit(fragment);
    return serialize(fragment);
  };

  const groupCover = dataGroup.cover ? copyResource(dataGroup.cover, 'index.html') : '';
  const link = (fromFile, target, title) => `<a href="${relativeHref(fromFile, target)}">${escapeHtml(title)}</a>`;
  const breadcrumb = (fromFile, title, tab) => `<div class="breadcrumb">${link(fromFile, 'index.html', '首页')}${tab ? `<span class="sep">/</span>${link(fromFile, tabPaths.get(tab.id), tab.name)}` : ''}<span class="sep">/</span><strong>${escapeHtml(title)}</strong></div>`;
  const shell = (filename, title, body) => `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} · ${escapeHtml(siteTitle)}</title>
  <link rel="stylesheet" href="${relativeHref(filename, 'assets/readonly.css')}">
  <link rel="stylesheet" href="${relativeHref(filename, 'assets/workspace.css')}">
  <script defer src="${relativeHref(filename, 'assets/reading.js')}"></script>
</head>
<body>
  <div class="readonly-app knowledge-workspace is-library">
    <div class="workspace-topbar"><a class="brand-link" href="${relativeHref(filename, 'index.html')}">▣ <span>${escapeHtml(siteTitle)}<span class="brand-caption"> / 阅读空间</span></span></a><span class="mode-badge"><span class="status-dot"></span>只读模式</span></div>
    <main class="workspace-main library-main">${body}</main>
  </div>
</body>
</html>`;

  files.set('index.html', shell('index.html', '首页', `<div class="container">
    <header class="readonly-home-header">
      <a class="logo-link" href="./intro.html" aria-label="介绍页"><img src="./assets/${logoName}" alt="书本标志" class="logo-icon" width="100" height="100"></a>
      <div><h1>${escapeHtml(siteTitle)}</h1><div class="subtitle">LIBRARY TERMINAL</div></div>
    </header>
    ${groupCover ? `<div class="page-reference-image"><img src="${groupCover}" alt="数据组封面"></div>` : ''}
    <div class="intro-card intro-reveal">${descriptionToHtml(dataGroup.description) || '<p>暂无简介</p>'}</div>
    <div class="tabs-grid">${tabs.map((tab, index) => `<a class="tab-card intro-reveal" style="animation-delay:${index * 0.05}s" href="${relativeHref('index.html', tabPaths.get(tab.id))}">${escapeHtml(tab.name)}</a>`).join('') || '<div class="empty-state">暂无项目</div>'}</div>
  </div>`));

  const renderPage = (filename, title, content, tab, incomplete = false, final = false) => {
    const themeClass = incomplete ? ' readonly-incomplete-theme' : (final ? ' readonly-final-theme' : '');
    const cover = content.cover ? copyResource(content.cover, filename) : '';
    const tags = Array.isArray(content.tags) ? content.tags.filter(Boolean).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('') : '';
    const body = `<div class="container${themeClass}">
      ${breadcrumb(filename, title, tab)}
      <div class="readonly-entry-heading"><div><h1 class="page-title">${escapeHtml(title)}</h1>${content.summary ? `<p class="page-summary">${escapeHtml(content.summary)}</p>` : ''}${tags ? `<div class="tag-list">${tags}</div>` : ''}</div></div>
      ${cover ? `<div class="page-reference-image"><img src="${cover}" alt="条目封面"></div>` : ''}
      <div class="page-content intro-reveal${content.dropCap === false ? '' : ' has-drop-cap'}${content.paragraphIndent === false ? '' : ' has-paragraph-indent'}">${prepareContent(content.content || '<p>暂无内容</p>', filename)}</div>
    </div>`;
    files.set(filename, shell(filename, title, body));
  };
  renderPage('intro.html', siteTitle, contents[INTRO_PAGE_ID] || { content: '<p>暂无介绍页内容</p>' });
  for (const tab of tabs) {
    const filename = tabPaths.get(tab.id);
    const groupBlocks = tab.groups.map((group, index) => `<div class="group-block intro-reveal collapsed" style="animation-delay:${index * 0.02}s" data-reading-group>
      <div class="group-header" role="button" tabindex="0" aria-expanded="false" aria-controls="entries-${index}">${escapeHtml(group.name)}</div>
    <ul id="entries-${index}" class="entry-list no-pointer" style="max-height:0px" inert>${group.pages.map((page) => `<li class="entry-item"><a class="entry-link${page.status === 'final' ? ' is-final' : ''}${page.status === 'incomplete' ? ' is-incomplete' : ''}" href="${relativeHref(filename, pagePaths.get(page.id))}">${escapeHtml(page.title)}</a></li>`).join('') || '<li class="empty-state">此组暂无条目</li>'}</ul>
    </div>`).join('');
    files.set(filename, shell(filename, tab.name, `<div class="container">${breadcrumb(filename, tab.name)}<div>${groupBlocks || '<div class="empty-state">暂无分组</div>'}</div></div>`));
    for (const group of tab.groups) {
      for (const page of group.pages) renderPage(pagePaths.get(page.id), page.title, contents[page.id] || {}, tab, page.status === 'incomplete', page.status === 'final');
    }
  }

  files.set('阅读说明.txt', `数据组：${dataGroup.name}\n直接双击 index.html 即可阅读，无需 npm、Node.js 或服务器。\n分享时请复制整个文件夹，不要只复制 HTML 文件。\n本包是导出时的快照，修改知识库后需重新导出。\n私密条目及 Markdown 源文未导出。\n${[...warnings].join('\n')}\n`);
  fs.mkdirSync(exportDir, { recursive: true });
  for (const [filename, content] of files) {
    const target = path.join(exportDir, filename);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, { flag: 'wx' });
  }
  return {
    exportDir,
    indexPath: path.join(exportDir, 'index.html'),
    fileCount: [...files.keys()].filter((filename) => filename.endsWith('.html')).length,
    warnings: [...warnings]
  };
}

function resolveExportDir(outputDir, dataGroupId) {
  if (typeof outputDir !== 'string') throwExportError('导出路径必须是文件夹的绝对路径');
  const requested = outputDir.trim();
  if (requested && !path.isAbsolute(requested)) throwExportError('请输入导出文件夹的绝对路径');
  const exportDir = requested ? path.resolve(requested) : path.join(ROOT_DIR, 'shared-exports', `${dataGroupId}-${Date.now()}-${randomUUID().slice(0, 8)}`);
  if (fs.existsSync(exportDir) && (!fs.statSync(exportDir).isDirectory() || fs.readdirSync(exportDir).length)) {
    throwExportError('导出位置已有内容，请选择新的或空的文件夹；不会覆盖现有文件');
  }
  return exportDir;
}

function internalTarget(href, pagePaths, tabPaths) {
  try {
    if (href.startsWith('kb-page:')) return pagePaths.get(decodeURIComponent(href.slice(8))) || null;
    const url = new URL(href, 'http://knowledge.local');
    const route = url.hash.startsWith('#/') ? url.hash.slice(1).split('?')[0] : url.pathname;
    const pageMatch = route.match(/^\/(?:readonly\/)?content\/([^/?#]+)/);
    if (pageMatch) return pagePaths.get(decodeURIComponent(pageMatch[1])) || null;
    if (['/content.html', '/readonly/content.html'].includes(route)) return pagePaths.get(url.searchParams.get('id')) || null;
    if (['/intro', '/readonly/intro'].includes(route)) return 'intro.html';
    const tabMatch = route.match(/^\/(?:readonly\/)?section\/([^/?#]+)/);
    if (tabMatch) return tabPaths.get(decodeURIComponent(tabMatch[1])) || null;
    if (['/section.html', '/readonly/section.html'].includes(route)) return tabPaths.get(url.searchParams.get('id')) || null;
    if (['/', '/readonly', '/readonly/', '/readonly/index.html'].includes(route) && (url.hash.startsWith('#/') || href.startsWith('/'))) return 'index.html';
  } catch {
    return null;
  }
  return undefined;
}

function relativeHref(fromFile, target) {
  const relative = path.posix.relative(path.posix.dirname(fromFile), target);
  return relative.startsWith('.') ? relative : `./${relative}`;
}

function fileId(value) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 24);
}

function isInside(parent, target) {
  const relative = path.relative(parent, target);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function throwExportError(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

module.exports = { createShareExport };
