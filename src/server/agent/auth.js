const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { ROOT_DIR } = require('../paths');

const TOKEN_FILE = path.join(ROOT_DIR, '.agent-token');

function getAgentToken() {
  const fromEnv = String(process.env.KB_AGENT_TOKEN || '').trim();
  if (fromEnv) return fromEnv;
  if (fs.existsSync(TOKEN_FILE)) {
    const existing = fs.readFileSync(TOKEN_FILE, 'utf-8').trim();
    if (existing) return existing;
  }
  const token = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(TOKEN_FILE, `${token}\n`, { encoding: 'utf-8', mode: 0o600 });
  console.log(`[agent] 已生成访问 token：${TOKEN_FILE}`);
  return token;
}

function tokenFromRequest(req) {
  const authorization = String(req.get('Authorization') || '');
  if (authorization.startsWith('Bearer ')) return authorization.slice(7).trim();
  return String(req.get('X-KB-Agent-Token') || '').trim();
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function requireAgentToken(req, res, next) {
  const expected = getAgentToken();
  const provided = tokenFromRequest(req);
  if (!provided || !safeEqual(provided, expected)) {
    return res.status(401).json({ error: 'Agent token 无效', code: 'AGENT_UNAUTHORIZED' });
  }
  next();
}

module.exports = {
  getAgentToken,
  requireAgentToken
};
