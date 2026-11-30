# Agent 接入（Gateway、MCP 已实现；DSH 原生面板待做）

这份文档记录知识库与 DSH / 外部 Agent 的实际接入方式、边界和剩余工作。当前已完成 Agent Gateway、服务端 Markdown 渲染、页面级 baseHash、分层读取/上下文接口和 stdio MCP server；DSH 原生“连接面板/系统提示词/待审批列表”还没有做成 DSH 插件。

## 1. 核心原则

**Agent 和用户是项目的同一种存在。** Agent 不直接改 JSON，不绕过审批，不拥有特殊写入通道；它使用与编辑端相同的草稿写接口，产生同样格式的提交，只是 `author` / `actorType` 标记为 Agent。只有用户能批准。

- Agent 提交：`X-KB-Actor: agent:<session>`，`actorType=agent`。
- 审批：只由人类在版本页完成；Agent 工具层没有 approve。
- 回滚、拒绝、批量批准、删除/恢复数据组同理，不进入 Agent 工具集。
- 服务启动时会清理超过 20 天的版本记录；最新已发布版本始终保留。旧待审批链会被折叠成一条当前草稿检查点，不会改动正文数据。Agent 不能依赖旧提交长期存在。
- Agent 不能直接写 `data-group.json`、`refs.json`、`.kb-agent/` 或正式数据目录；只能通过 Gateway。

## 2. 已实现的 Gateway

所有接口在 `/api/agent/v1` 下。除 `groups` 外，都必须显式提供 `dataGroup` 查询参数或 `X-Data-Group` 请求头；不要依赖默认数据组。

认证：`Authorization: Bearer <token>` 或 `X-KB-Agent-Token: <token>`。

token 来源优先级：

1. 环境变量 `KB_AGENT_TOKEN`。
2. 项目根目录 `.agent-token`（服务启动时自动生成，已在 `.gitignore` 中忽略）。

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/groups` | 列出数据组，用于连接后选择工作区 |
| GET | `/catalog?dataGroup=` | 项目、组别、条目目录，不含正文 |
| GET | `/search?dataGroup=&q=&limit=` | 按标题、标签、摘要、Markdown 搜索，返回片段 |
| GET | `/page/:pageId?dataGroup=` | 读取单页 Markdown、元数据、baseHash |
| POST | `/context` | 按 `pageIds`、`query` 或 `all=true` 组装有字符预算的上下文；`all` 可读全组 |
| POST | `/brief` | 生成包含知识结构、规则和全组上下文的可粘贴系统提示词 |
| GET | `/status?dataGroup=` | 当前草稿头、发布头、待审批数量、漂移 |
| POST | `/commit` | 修改已有条目并生成**一条待审批提交**；不批准 |
| POST | `/create-project` | 创建项目，必须 `confirmed=true` |
| POST | `/create-group` | 在项目下创建组别，必须 `confirmed=true` |
| POST | `/create-page` | 在组别下创建条目并写入初始 Markdown，必须 `confirmed=true` |

### baseHash

读取页面返回 `baseHash`，它是以下内容的规范 SHA-256：

- 页面标题、标记、摘要、标签、封面
- 页面 `content` HTML、`markdown`、`dropCap`、`paragraphIndent`

提交时必须回传每个条目的 `baseHash`；不一致返回 409 `PAGE_CONFLICT`，不会覆盖用户的新修改。可选 `baseCommit` 进一步要求当前草稿头一致，过期返回 `STALE_BASE_COMMIT`。

### 提交行为

- 一次请求最多 20 个条目，生成**一条**提交。
- 服务端渲染 Markdown → HTML，保存 `content` 和 `markdown` 两份数据。
- `message` 进入提交说明；`author` 来自 `X-KB-Actor`，`actorType=agent`。
- 当前条目标记为 `final` 时拒绝；Agent 也不能把条目标记为 `final`。
- 任一页面冲突或校验失败时，整批不写入。
- 返回 `commit.id`、`reviewPath`；只读端不会变化，直到用户批准。

### 结构创建

- `create-project` / `create-group` / `create-page` 都必须显式 `confirmed: true`；未确认返回 `USER_CONFIRMATION_REQUIRED`。
- 工具描述要求先获得用户明确同意；Agent 不能自行扩张结构。
- 页面 ID、项目 ID、组别 ID 可省略，省略时自动生成并去重。
- 新条目默认 `draft`；Agent 不能直接创建 `final` 条目。
- 结构创建同样只生成待审批提交，批准前只读端不变。
- 目前不开放删除、移动、重排结构；这些仍由用户或后续工具处理。

### brief 与系统提示词

`POST /brief` 返回：

- `structure`：项目/组别/条目树和状态
- `systemPrompt`：包含数据组 ID、写作规则、结构和全部条目 Markdown 的现成提示词
- `sources`、`truncated`、字符预算

`brief` 会生成一份包含数据组结构、规则和全部条目上下文的系统提示词文本，先给你确认，再由你自己粘贴到 DSH 会话系统提示词中；它不会静默修改 DSH 设置。默认预算 120000 字符，完整数据组可传 `maxChars: 600000`；`context all=true` 同理。

### 服务端 Markdown 渲染

`src/server/agent/markdown.js` 复刻编辑器的关键规则：

- `markdown-it` 的 `html: false`、`breaks: false`、`linkify: false`
- 表格内 `<br>` 换行
- `::: left/center/right` 对齐
- `[[遮挡]]` → `kb-redacted`
- `kb-page:` 内部链接规范化
- 默认段落加 `ql-align-justify`，与编辑器输出一致

## 3. DSH 接入：MCP

已经提供 stdio MCP server：`agent/mcp-server.js`。它只通过 HTTP 调 Gateway，不直接读数据文件。

工具名（DSH 会加 `mcp__kb__` 前缀）：

| 原始名 | 作用 |
|---|---|
| `groups` | 列出数据组 |
| `catalog` | 目录 |
| `search` | 搜索 |
| `read_page` | 读取 Markdown + baseHash |
| `context` | 组装上下文；`all=true` 读全组 |
| `brief` | 生成可粘贴的系统提示词 |
| `status` | 版本状态 |
| `commit` | 修改已有条目，创建待审批提交 |
| `create_project` | 创建项目（需用户确认） |
| `create_group` | 创建组别（需用户确认） |
| `create_page` | 创建条目（需用户确认） |

### DSH 配置示例

在 DSH 的 MCP 配置中加入（按你的实际路径调整）。也可以直接复制 [agent/dsh-mcp.patch.example.yml](agent/dsh-mcp.patch.example.yml) 为本地 `agent/dsh-mcp.patch.yml`，再追加到 profile 的 `cordis.patch.yml`。Windows 上通常是：

```text
%APPDATA%\dsh-desktop\harness\profiles\web\cordis.patch.yml
```

配置示例：

```yaml
- insert:
    - id: mcp-knowledge-base
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: kb
        transport: stdio
        command: node
        args: ['D:/path/to/knowledge-base/agent/mcp-server.js']
        env:
          KB_BASE_URL: http://localhost:3000
          # 可省略：MCP server 会读取项目的 .agent-token
          # KB_AGENT_TOKEN: <token>
          # 替换为你的数据组 ID；不设置时由模型先调用 groups 选择
          KB_DATA_GROUP: data-xxxxxxxx
          # 可省略：提交作者会显示为 agent:dsh
          # KB_AGENT_ACTOR: agent:dsh
```

**注意**：DSH profile 的 patch 层里，新增插件必须放在 `- insert:` 下面。直接写 `- id: mcp-knowledge-base` 会被当成“修改已有条目”，启动时报 `patch: entry "mcp-knowledge-base" not found`。

步骤：

1. 启动知识库：`cd D:\others\app; npm start`。首次启动会生成 `.agent-token`。
2. 在 DSH 中加入上面的 MCP 配置并重载。
3. 对 DSH 说：“先列出知识库数据组，选 `data-xxx` 作为本次工作区；用 brief 生成系统提示词给我确认；然后读目录。”
4. 模型通过 `mcp__kb__groups` / `catalog` / `read_page` / `brief` / `commit` / `create_*` 工作；提交后把 `reviewPath` 给你。
5. 你把 brief 中满意的部分加入 DSH 系统提示词，并在知识库版本页审批提交；Agent 不能审批。

### 新环境检查清单

换机器、换 DSH profile 或换工作区时，按顺序检查：

1. `cd D:\path\to\knowledge-base; npm install; npm start`，确认 `http://localhost:3000` 可访问，项目根有 `.agent-token`。
2. 确认 profile 路径：

```powershell
Get-ChildItem "$env:APPDATA\dsh-desktop\harness\profiles" -Directory
```

当前通常是 `profiles\web\cordis.patch.yml`；如果使用其他 profile，就改对应文件。
3. `cordis.patch.yml` 中新增插件必须在 `- insert:` 下；`args` 指向当前机器上的绝对路径，不能照抄旧机器路径。
4. `KB_BASE_URL`、`KB_DATA_GROUP` 与实际服务和数据组一致；不写 `KB_DATA_GROUP` 时，先调用 `groups`。
5. 重载或重启 DSH 后，在**新的空工作区**调用 `mcp__kb__groups`；这是判断工具是否真正加载的最直接方式。
6. 如果知识库或 DSH 重启过，先确认服务端路由是新版本。`brief` 返回 404 通常表示知识库进程还是旧代码，重启 `npm start` 即可。

DSH 工作区可以完全是空的；MCP server 是独立 stdio 进程，只通过 HTTP 访问本机知识库，不要求当前工作区包含本项目代码。

建议在 DSH 会话系统提示词中写：

```text
你在为本地知识库写作。先用 kb 工具确认数据组，再用 brief 获取结构/上下文；
每次修改已有条目前必须 read_page 拿到 baseHash，再 commit；
创建项目/组别/条目必须先获得我的明确同意，并传 confirmed:true；
commit/create 只产生待审批草稿，不要声称已经发布；
不要尝试 approve/reject/rollback。
```

### 数据组选择

MCP 的工具都接受 `dataGroup`。可以用 `KB_DATA_GROUP` 固定一个工作区，也可以让模型每次显式传。这样避免 Agent 误写默认空数据组。

### 故障排查

- **DSH 里看不到工具**：打开 `harness.log`，如果出现 `patch: entry "..." not found`，说明新增插件没有放进 `- insert:`；按上面的结构修正后重载。
- **`brief` / `create_*` 返回 404**：通常是知识库服务进程比代码旧。Node 进程在启动时加载了路由；改完代码必须重启 `npm start`。可以直接 `POST /api/agent/v1/brief` 验证服务端。
- **`list_mcp_resources(kb)` 为空**：正常。当前 MCP server 只提供工具，没有 resources。
- **401**：`.agent-token` 与服务端不一致，或 `KB_AGENT_TOKEN` 设置了不同值；重启服务生成/读取同一 token。
- 修正 DSH profile 后，MCP server 连接会自动重连；工具调用本身每次走 HTTP，不需要重启 MCP server。

### 当前限制

- 还没有 DSH 原生连接面板/数据组下拉框/待审批列表；现在依赖 DSH 的 MCP 配置和会话系统提示词。
- 没有独立的 Agent 页面；审批仍在知识库版本页。
- Agent 可以创建项目/组别/条目并编辑已有条目，但不能删除、移动或重排结构。
- 一次提交是整批原子写入，不做逐条部分成功。
- `rationale` 还没有单独存储；当前只有提交 `message`。
- MCP 的调用超时继承 DSH；长任务需要拆分。
- 版本 UI 本身没有真正的登录鉴权，Agent token 只保护 Gateway。

## 4. 安全与边界

- 默认只监听 `127.0.0.1`；Gateway 需要 token。
- Agent 工具集不包含 approve、reject、rollback、discard-external、删除/恢复数据组。
- `final` 条目不能被 Agent 直接改；Agent 也不能把条目标记为 `final`。
- `private` 条目可以通过 Agent 读取/修改，但不会出现在只读端；如果不需要，后续可在 Gateway 增加策略。
- 不把 token 写入数据组、提交内容或前端页面。
- 同一数据组仍建议单服务进程；写锁是进程内的。
- Agent 的每个提交都进入同一条线性历史，和用户提交一样被审批、回滚、审计。

## 5. 分阶段状态

### 阶段 A：版本层收尾（已完成）

- 回收站仅保留数据组整组归档，只在首页出现。
- 条目/组别/项目删除不再生成快照。
- `data-group.json` 设置、封面、标签等进入版本层。
- 图片按内容哈希进入版本层；审批移除时归档，回滚恢复。
- 从旧提交恢复单个条目到草稿。
- 同一用户同一页面短时间连续保存合并；批量批准。
- 版本层测试 13 项。

### 阶段 B：Agent 写入底座（已完成）

- 服务端 Markdown 渲染器 + 对照测试。
- 页面级 baseHash / 冲突检测。
- `POST /api/agent/v1/commit`，只创建草稿提交。
- `create-project` / `create-group` / `create-page`，都必须用户确认。
- Agent actor、token、数据组绑定。
- 集成测试：HTTP 提交、冲突、定稿保护、过期 baseCommit、结构创建。

### 阶段 C：Agent 读取与上下文（已完成的薄层）

- `groups` / `catalog` / `search` / `read_page` / `context` / `brief` / `status`。
- `context all=true` 和 `brief` 可覆盖整个数据组，受字符预算限制。
- 尚未做私密/定稿的独立检索策略，也尚未做向量检索。

### 阶段 D：DSH 接入（MCP 已完成，原生面板待做）

- 已提供 stdio MCP server 和配置示例。
- 未做 DSH 客户端插件中的连接面板、数据组下拉框、系统提示词编辑器和待审批列表。
- 未做 DSH 端到端自动化验收；需要真实 DSH 会话验证。

### 阶段 E：长期上下文

- 提交说明/理由、页面级历史、检索与摘要。
- 可选的 canon/写作规范页。
- 不在第一阶段引入向量数据库或自动多 Agent 编排。

## 6. 当前明确阻塞

1. DSH 原生连接面板需要 DSH 客户端插件 API；尚未实现，当前用 MCP 配置代替。
2. 结构只支持创建，不支持删除、移动、重排。
3. `rationale` 没有单独落库，只有 `message`。
4. 没有真正的版本 UI 鉴权；仍是本机应用边界。
5. MCP server 目前是 stdio，没有 Streamable HTTP 和连接测试 UI。
6. 没有 DSH 会话内的待审批列表；审查仍跳转知识库。
7. `brief` 只生成系统提示词文本，不能直接写入 DSH 会话系统提示词；需要用户确认后粘贴。

当前测试总数 25（版本层 16、渲染器 3、Gateway 3、请求作用域 3）；MCP server 做过独立的 stdio 冒烟，不在自动测试里。
