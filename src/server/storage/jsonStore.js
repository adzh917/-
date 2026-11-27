const fs = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');
const { getDataGroupDir, resolveDataGroupId } = require('./dataGroups');

const dataGroupContext = new AsyncLocalStorage();

function getCurrentDataGroupId() {
  return resolveDataGroupId(dataGroupContext.getStore());
}

function runWithDataGroup(dataGroupId, callback) {
  return dataGroupContext.run(resolveDataGroupId(dataGroupId), callback);
}

function getCurrentDataDir() {
  return getDataGroupDir(getCurrentDataGroupId());
}

function ensureDataDir() {
  const dataDir = getCurrentDataDir();
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  return dataDir;
}

function readJSON(filename) {
  const dataDir = ensureDataDir();
  const filePath = path.join(dataDir, filename);
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function writeJSON(filename, data) {
  const dataDir = ensureDataDir();
  const filePath = path.join(dataDir, filename);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

module.exports = {
  getCurrentDataGroupId,
  readJSON,
  runWithDataGroup,
  writeJSON
};
