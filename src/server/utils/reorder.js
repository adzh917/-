function reorderByIds(items, ids) {
  if (!Array.isArray(ids)) {
    const error = new Error('排序数据必须是 ID 数组');
    error.status = 400;
    throw error;
  }

  const itemById = new Map(items.map((item) => [item.id, item]));
  const uniqueIds = new Set(ids);
  if (ids.length !== items.length || uniqueIds.size !== ids.length || ids.some((id) => !itemById.has(id))) {
    const error = new Error('排序数据与当前列表不一致，请刷新后重试');
    error.status = 409;
    throw error;
  }

  return ids.map((id) => itemById.get(id));
}

module.exports = {
  reorderByIds
};
