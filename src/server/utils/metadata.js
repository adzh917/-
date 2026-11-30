const { imagePath } = require('../storage/images');

function text(value, limit = 1000) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function pageMetadata(payload, dataGroupId) {
  const result = {};
  if (payload.summary !== undefined) result.summary = text(payload.summary, 2000);
  if (payload.cover !== undefined) result.cover = imagePath(payload.cover, dataGroupId);
  if (payload.tags !== undefined) {
    result.tags = [...new Set((Array.isArray(payload.tags) ? payload.tags : []).map((tag) => text(tag, 40)).filter(Boolean))].slice(0, 12);
  }
  return result;
}

module.exports = { text, imagePath, pageMetadata };
