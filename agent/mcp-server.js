#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const BASE_URL = String(process.env.KB_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const DEFAULT_DATA_GROUP = String(process.env.KB_DATA_GROUP || '').trim();
const AGENT_ACTOR = String(process.env.KB_AGENT_ACTOR || 'agent:mcp').trim().slice(0, 120) || 'agent:mcp';
const TOKEN_FILE = path.join(__dirname, '..', '.agent-token');

function agentToken() {
  const fromEnv = String(process.env.KB_AGENT_TOKEN || '').trim();
  if (fromEnv) return fromEnv;
  if (fs.existsSync(TOKEN_FILE)) return fs.readFileSync(TOKEN_FILE, 'utf-8').trim();
  return '';
}

async function gateway(pathname, { method = 'GET', query = {}, body } = {}) {
  const token = agentToken();
  if (!token) throw new Error('缺少 Agent token，请先启动知识库服务生成 .agent-token，或在 DSH MCP 配置中设置 KB_AGENT_TOKEN');
  const url = new URL(`${BASE_URL}${pathname}`);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'X-KB-Actor': AGENT_ACTOR,
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const code = data?.code ? ` [${data.code}]` : '';
    throw new Error(`${data?.error || `HTTP ${response.status}`}${code}`);
  }
  return data;
}

function dataGroupFor(args) {
  const value = String(args?.dataGroup || DEFAULT_DATA_GROUP || '').trim();
  if (!value) throw new Error('缺少 dataGroup；请先调用 groups 选择数据组，或在 MCP 配置中设置 KB_DATA_GROUP');
  return value;
}

const tools = [
  {
    name: 'groups',
    description: '列出可用的知识库数据组。写操作前必须先用它选择 dataGroup。',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'catalog',
    description: '读取指定数据组的项目、组别和条目目录（不含正文）。',
    inputSchema: {
      type: 'object',
      properties: { dataGroup: { type: 'string', description: '数据组 ID；省略时使用 KB_DATA_GROUP' } }
    }
  },
  {
    name: 'search',
    description: '在指定数据组草稿中按标题、标签、摘要和 Markdown 正文搜索条目。',
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        dataGroup: { type: 'string' },
        query: { type: 'string', description: '搜索词' },
        limit: { type: 'number', description: '返回数量，默认 10，最多 30' }
      }
    }
  },
  {
    name: 'read_page',
    description: '读取单个条目的 Markdown、元数据和 baseHash。写条目前必须读取，提交时传回 baseHash。',
    inputSchema: {
      type: 'object',
      required: ['pageId'],
      properties: {
        dataGroup: { type: 'string' },
        pageId: { type: 'string' }
      }
    }
  },
  {
    name: 'context',
    description: '按 pageIds、搜索词或 all=true 组装受字符预算限制的写作上下文，并返回来源。需要完整数据组时传 all=true。',
    inputSchema: {
      type: 'object',
      properties: {
        dataGroup: { type: 'string' },
        all: { type: 'boolean', description: '读取整个数据组的全部条目（受 maxChars 限制）' },
        pageIds: { type: 'array', items: { type: 'string' }, description: '优先读取的条目 ID' },
        query: { type: 'string', description: '没有 pageIds 时用搜索词选条目' },
        maxChars: { type: 'number', description: '上下文预算，1000-600000，默认 12000' }
      }
    }
  },
  {
    name: 'brief',
    description: '生成一份可直接加入 DSH 系统提示词的知识库写作 brief：数据组结构、规则和上下文。用户确认后使用。',
    inputSchema: {
      type: 'object',
      properties: {
        dataGroup: { type: 'string' },
        maxChars: { type: 'number', description: 'brief 内容预算，4000-600000，默认 120000' }
      }
    }
  },
  {
    name: 'create_project',
    description: '在数据组中创建项目。只能在用户明确要求并同意后调用，且必须传 confirmed=true。',
    inputSchema: {
      type: 'object',
      required: ['name', 'confirmed'],
      properties: {
        dataGroup: { type: 'string' },
        name: { type: 'string' },
        id: { type: 'string', description: '可选；省略时自动生成' },
        confirmed: { type: 'boolean', description: '必须由用户明确确认创建' }
      }
    }
  },
  {
    name: 'create_group',
    description: '在指定项目下创建组别。只能在用户明确要求并同意后调用，且必须传 confirmed=true。',
    inputSchema: {
      type: 'object',
      required: ['tabId', 'name', 'confirmed'],
      properties: {
        dataGroup: { type: 'string' },
        tabId: { type: 'string' },
        name: { type: 'string' },
        id: { type: 'string' },
        confirmed: { type: 'boolean' }
      }
    }
  },
  {
    name: 'create_page',
    description: '在指定组别下创建条目，可同时写入初始 Markdown。只能在用户明确要求并同意后调用，且必须传 confirmed=true。',
    inputSchema: {
      type: 'object',
      required: ['groupId', 'title', 'confirmed'],
      properties: {
        dataGroup: { type: 'string' },
        groupId: { type: 'string' },
        title: { type: 'string' },
        id: { type: 'string' },
        markdown: { type: 'string' },
        meta: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['draft', 'incomplete', 'private'] },
            summary: { type: 'string' },
            tags: { type: 'array', items: { type: 'string' } },
            cover: { type: 'string' }
          }
        },
        confirmed: { type: 'boolean' }
      }
    }
  },
  {
    name: 'status',
    description: '查看指定数据组当前草稿头、已发布头、待审批数量和漂移状态。',
    inputSchema: {
      type: 'object',
      properties: { dataGroup: { type: 'string' } }
    }
  },
  {
    name: 'commit',
    description: '把 Markdown 改动写成待审批草稿提交。不会自动批准；每个条目必须带正确的 baseHash。',
    inputSchema: {
      type: 'object',
      required: ['changes'],
      properties: {
        dataGroup: { type: 'string' },
        message: { type: 'string', description: '提交说明' },
        baseCommit: { type: 'string', description: '可选：要求当前草稿头等于该提交 ID，防止覆盖并发修改' },
        changes: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            required: ['pageId', 'markdown', 'baseHash'],
            properties: {
              pageId: { type: 'string' },
              baseHash: { type: 'string' },
              markdown: { type: 'string' },
              meta: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  status: { type: 'string', enum: ['draft', 'incomplete', 'private'] },
                  summary: { type: 'string' },
                  tags: { type: 'array', items: { type: 'string' } },
                  cover: { type: 'string' }
                }
              }
            }
          }
        }
      }
    }
  }
];

async function callTool(name, args) {
  if (name === 'groups') {
    const data = await gateway('/api/agent/v1/groups');
    return JSON.stringify(data, null, 2);
  }
  const dataGroup = dataGroupFor(args);
  if (name === 'catalog') {
    return JSON.stringify(await gateway('/api/agent/v1/catalog', { query: { dataGroup } }), null, 2);
  }
  if (name === 'search') {
    return JSON.stringify(await gateway('/api/agent/v1/search', {
      query: { dataGroup, q: args.query, limit: args.limit }
    }), null, 2);
  }
  if (name === 'read_page') {
    return JSON.stringify(await gateway(`/api/agent/v1/page/${encodeURIComponent(args.pageId)}`, {
      query: { dataGroup }
    }), null, 2);
  }
  if (name === 'context') {
    return JSON.stringify(await gateway('/api/agent/v1/context', {
      method: 'POST',
      query: { dataGroup },
      body: { all: args.all === true, pageIds: args.pageIds, query: args.query, maxChars: args.maxChars }
    }), null, 2);
  }
  if (name === 'brief') {
    return JSON.stringify(await gateway('/api/agent/v1/brief', {
      method: 'POST',
      query: { dataGroup },
      body: { maxChars: args.maxChars }
    }), null, 2);
  }
  if (name === 'create_project') {
    const result = await gateway('/api/agent/v1/create-project', {
      method: 'POST',
      query: { dataGroup },
      body: { name: args.name, id: args.id, confirmed: args.confirmed === true }
    });
    return `已创建待审批项目\n${JSON.stringify(result, null, 2)}`;
  }
  if (name === 'create_group') {
    const result = await gateway('/api/agent/v1/create-group', {
      method: 'POST',
      query: { dataGroup },
      body: { tabId: args.tabId, name: args.name, id: args.id, confirmed: args.confirmed === true }
    });
    return `已创建待审批组别\n${JSON.stringify(result, null, 2)}`;
  }
  if (name === 'create_page') {
    const result = await gateway('/api/agent/v1/create-page', {
      method: 'POST',
      query: { dataGroup },
      body: {
        groupId: args.groupId,
        title: args.title,
        id: args.id,
        markdown: args.markdown,
        meta: args.meta,
        confirmed: args.confirmed === true
      }
    });
    return `已创建待审批条目\n${JSON.stringify(result, null, 2)}`;
  }
  if (name === 'status') {
    return JSON.stringify(await gateway('/api/agent/v1/status', { query: { dataGroup } }), null, 2);
  }
  if (name === 'commit') {
    const result = await gateway('/api/agent/v1/commit', {
      method: 'POST',
      query: { dataGroup },
      body: {
        message: args.message,
        baseCommit: args.baseCommit,
        changes: args.changes
      }
    });
    return `已创建待审批提交 #${result.commit.shortId}\n审核路径：${result.reviewPath}\n\n${JSON.stringify(result, null, 2)}`;
  }
  throw new Error(`未知工具：${name}`);
}

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function result(id, value) {
  send({ jsonrpc: '2.0', id, result: value });
}

function rpcError(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  const text = line.trim();
  if (!text) return;
  let request;
  try {
    request = JSON.parse(text);
  } catch {
    rpcError(null, -32700, 'Invalid JSON');
    return;
  }
  const { id, method, params } = request;
  try {
    if (method === 'initialize') {
      const requested = String(params?.protocolVersion || '');
      const protocolVersion = ['2025-06-18', '2025-03-26', '2024-11-05'].includes(requested)
        ? requested
        : '2025-06-18';
      result(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'knowledge-base', version: '1.0.0' },
        instructions: '知识库工具：先用 groups 选择数据组，再用 catalog/search/read_page 读取；写作用 read_page 获取 baseHash，再用 commit 生成待审批提交。不要声称提交已经发布，批准由用户完成。'
      });
      return;
    }
    if (method === 'notifications/initialized' || method === 'notifications/cancelled') return;
    if (method === 'ping') {
      result(id, {});
      return;
    }
    if (method === 'tools/list') {
      result(id, { tools });
      return;
    }
    if (method === 'tools/call') {
      try {
        const textResult = await callTool(params?.name, params?.arguments || {});
        result(id, { content: [{ type: 'text', text: textResult }] });
      } catch (error) {
        result(id, {
          content: [{ type: 'text', text: `知识库工具错误：${error.message}` }],
          isError: true
        });
      }
      return;
    }
    rpcError(id, -32601, `Method not found: ${method}`);
  } catch (error) {
    rpcError(id, -32603, error.message);
  }
});
