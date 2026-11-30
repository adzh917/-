const { text } = require('./metadata');

function descriptionToHtml(description) {
  if (typeof description !== 'string' || !description) return '';
  const escaped = description.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  return `<p>${escaped.replace(/\r\n?|\n/g, '<br>')}</p>`;
}

async function htmlToDescription(html) {
  const { parseFragment } = await import('parse5');
  const blockTags = new Set(['p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'tr']);
  function extractText(node) {
    if (node.nodeName === '#text') return node.value;
    if (['script', 'style', 'template'].includes(node.tagName)) return '';
    if (node.tagName === 'br') return '\n';
    const content = (node.childNodes || []).map(extractText).join('');
    return blockTags.has(node.tagName) ? `${content}\n` : content;
  }
  return text(extractText(parseFragment(html)).replace(/\n{3,}/g, '\n\n'), 2000);
}

module.exports = { descriptionToHtml, htmlToDescription };
