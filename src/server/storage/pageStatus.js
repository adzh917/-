const PAGE_STATUSES = ['draft', 'final', 'incomplete', 'private'];

function normalizePageStatus(status) {
  return PAGE_STATUSES.includes(status) ? status : 'draft';
}

function normalizePage(page) {
  return {
    ...page,
    status: normalizePageStatus(page?.status)
  };
}

module.exports = {
  PAGE_STATUSES,
  normalizePage,
  normalizePageStatus
};
