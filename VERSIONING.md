# 版本、草稿与审批

这份文档说明当前项目内建的版本层。目标是让**进入版本层的内容写入先进入草稿**，只有经过批准的提交才会覆盖只读端读取的正式数据；同时保留完整历史，可回退到任意提交。

## 1. 两个视图

| 视图 | 读取位置 | 用途 |
|---|---|---|
| `draft` | `<数据组>/.kb-agent/draft/` | 编辑端工作区；所有保存先到这里 |
| `approved` | `<数据组>/*.json` | 正式数据；只读端、分享导出读取这里 |

编辑端请求通过 `?view=draft`（前端 `http.js` 自动附加）进入草稿；只读端通过 `?view=readonly` 读取正式数据。未显式指定时默认 `approved`。

**普通写入只能写 `draft`**。`jsonStore.writeJSON()` 在 `approved` 视图下会抛出 `APPROVED_WRITE_BLOCKED`，只有审批/回滚服务能写正式数据。

## 2. 数据组织

每个数据组自己维护一套版本库，不跨组共享：

```text
data-*/
  data-group.json             # 数据组标记与设置（名称/简介/封面；也进入版本层）
  siteTitle.json              # 已发布
  siteAppearance.json
  nav.json
  groups.json
  pages.json
  pageContents.json
  uploads/                    # 当前活动图片（默认组在 public/uploads/）
  .kb-agent/
    objects/<sha256>.json     # 不可变文本内容块（按页/按文件）
    uploads/<sha256>.bin      # 被版本化 JSON 引用的图片内容
    uploads-archive/          # 审批移除的旧图片（按时间归档）
    commits/<commitId>.json   # 提交清单
    commits/amended/          # 连续编辑合并前的旧清单
    refs.json                 # { draft, approved }
    refs.backup.json          # refs 的实时备份
    reflog.jsonl              # ref 移动记录
    reviews.jsonl             # 批准/拒绝/回滚记录
    draft/                    # 草稿工作区
    draft-state.json
    journal.json              # 审批/回滚进行中的恢复日志
```

提交按“文件 + 页面 + 被引用图片”拆分存储：`pageContents.json` 里每个页面单独成为一个对象，图片按内容哈希去重，只有改动过的页面或图片会产生新对象。只被历史引用、当前已移除的图片会从活动上传目录移动到 `uploads-archive/`，需要时由提交对象恢复。

数据组目录整体复制即可备份（包括 `.kb-agent/`）。不要把 `.kb-agent/` 当成普通正文编辑；它包含草稿、历史对象和图片对象。

## 3. 一次修改的生命周期

1. 编辑端保存。
2. 请求写入 `draft/`。
3. `versionCommitMiddleware` 在请求成功后对比草稿树，自动生成一条提交。
4. 如果同一用户在同一条待审批提交上、短时间内反复保存**同一个条目**，新保存会合并到最后一条待审批提交，而不是继续增加提交；旧清单保存在 `commits/amended/`，`amendCount` 递增。默认空闲窗口 3 分钟、单次会话上限 30 分钟，可用 `KB_COMMIT_COALESCE_MS`、`KB_COMMIT_COALESCE_SESSION_MS` 调整。不同条目、不同用户、Agent 提交、已发布提交不会自动合并。
5. 只读端仍然读取 `approved`，不会变化。
6. 在 **版本与提交** 页面查看差异。数据组名称/简介/封面、页面标签/标题/摘要、图片增删也会出现在差异里。
7. 点“批准”后，提交树被复制到数据组根目录，`approved` 前移，只读端更新；批准的若是当前草稿头，会一并发布它之前的全部待审批提交（版本页提供“批准全部”）。
8. 点“拒绝”会把草稿回退到该提交的父提交；正式数据不变。
9. 点“切换草稿 / 恢复草稿”只移动 `draft`，正式数据不变。
10. 点“回滚发布”把 `approved` 和 `draft` 一起移动到某个已发布提交，正式数据恢复；之后的提交仍保留在历史里。
11. 在提交详情的条目差异里，可以把删除/旧版本的条目“恢复到草稿”或用旧版本“覆盖草稿”。恢复会生成一条新的待审批提交，不自动合并；当前草稿已有同一条目时会要求确认覆盖。

图片处理：审批一个提交时，只归档**上一个已发布树里存在、但新已发布树和当前草稿都不再引用**的图片；新上传但尚未被任何提交引用的文件不会自动删除。拒绝/切换草稿时，只归档被丢弃的草稿提交里新增、且发布树/目标草稿都不再引用的图片。所有归档都移动文件，不直接删除；需要时可由历史提交对象恢复。

如果保存请求失败，中间件会把草稿恢复到请求前的树，避免留下半截修改。审批过程中写 `journal.json`；进程崩溃后，下次启动会按日志完成或恢复。

如果检测到正式数据在应用外被修改：

- 没有待审批草稿时，启动会把外部内容记录成一条**待审批**提交，并恢复已发布的正式文件；不会绕过审批直接发布。
- 已有待审批草稿时，版本状态标记为漂移；批准和回滚会被拒绝，直到在版本页点“恢复已发布”，用已发布提交覆盖正式文件。
- 草稿或正式 JSON 损坏时：草稿目录会先备份为 `draft-corrupt-*` 再从提交恢复；正式文件会直接从已发布提交恢复。若 `refs` 丢失但草稿仍在，草稿会保留为 `draft-orphan-*`。

## 4. 页面入口

- 编辑端：`/#/versions`
- 提交详情：`/#/versions/{commitId}`
- 编辑端顶部显示“草稿工作区”和待审批数量；有未审批提交时显示提示条。
- 条目页在存在待审批修改时显示“待审批”标记。
- 只读端只读取正式数据，不显示草稿。

## 5. 版本化范围

进入版本层：

- `data-group.json`（名称、简介、封面路径）
- `siteTitle.json`
- `siteAppearance.json`
- `nav.json`
- `groups.json`
- `pages.json`（标题、标记、摘要、标签、封面）
- `pageContents.json`（包括 `__intro_page__`）
- 数据组根目录下其他顶层 `*.json`
- 上述 JSON 中被 `/uploads/...` 引用的图片文件；按内容哈希保存，审批时同步活动上传目录

仍不进入版本层：

- 数据组本身的创建/删除（属于目录生命周期；删除仍进入首页回收站归档）
- 未被任何版本化 JSON 引用的上传文件（例如上传后从未保存进页面、或被拒绝的孤立上传）；它们不会自动删除
- 数据组的回收站索引和归档目录（整组归档是生命周期操作，不是内容提交）

说明：数据组删除会把整个目录（包括 `.kb-agent/`）移入 `.recycle-bin/data-groups/`；恢复时整体移回。回收站只在首页出现，不再保存条目/组别/项目级快照。

## 6. 历史模型

- 线性提交链，不做分支和自动合并。
- `approved` 不一定是 `draft` 的最新提交：可以只批准到某个提交，后面的继续待审批。
- 未审批提交可以切换到任意“当前发布版本之后”的提交；切换会丢弃工作区里更晚的未审批提交，但它们仍保留在对象库和历史列表里。
- 已发布版本的旧提交只能用“回滚发布”，不能用“切换草稿”；回滚会把 `draft` 和 `approved` 一起移回目标提交。
- 被拒绝或退出的提交会保留在历史里，可从版本页“恢复草稿”重新拿回工作区。
- 条目级恢复从提交详情触发：把旧条目的正文和资料拉回当前草稿，生成一条新提交；当前草稿已有同一条目时必须显式确认覆盖，不做自动合并。
- 删除项目/组别/条目不再生成回收站快照；待审批的删除可以拒绝/切换草稿撤回，已批准的删除可以回滚或从提交详情恢复条目。回收站只处理数据组整组归档。
- 同一用户同一页面的短时间连续保存会合并到最后一条待审批提交；`commits/amended/` 保留合并前清单。不同条目、不同用户、Agent 提交不会自动合并。
- 运行期间发现外部修改时，如果有待审批草稿，只会标记漂移并要求“恢复已发布”；不会自动把外部修改合并进草稿。
- 启动时执行一次版本记录清理，默认只保留最近 20 天的记录；最新已发布版本无论多久都保留。更早的提交、无引用对象、无引用上传对象、amended 和旧审查日志会被删除。
- 旧待审批链超过 20 天时，会折叠为一条新的当前草稿检查点，保留草稿内容；不会改动正式数据或草稿文件本身。
- 清理只在 `server.js` 启动时执行一次，不常驻监视；`KB_VERSION_RETENTION_DAYS` 可覆盖天数，设为 `0` 临时关闭。清理摘要写入 `.kb-agent/retention.log`。
- 清理后旧版本不能再回滚或从旧的 `reviewPath` 打开；请及时审批重要更改。
- 旧版本库（提交树里还没有 `data-group.json` / `uploads` 清单）按兼容模式读取：不会因为缺少这些新字段而误报漂移或生成恢复提交；下一次实际写入会把当前设置和图片引用纳入新提交。

## 7. API

所有接口都在 `/api` 下，数据组通过 `dataGroup` 查询参数或 `X-Data-Group` 请求头指定。

内容接口必须显式指定数据组；缺失、非法或不存在时拒绝，不能回退默认组。前端按标签页从路由 query 和 `sessionStorage` 解析作用域，能解析到数据组的请求同时带 query 与 `X-Data-Group`；`localStorage` 只作为新标签页初始偏好。`PUT /api/dataGroups/:id` 以路径 ID 为上下文。`pageContent` 写入会验证 page 属于当前数据组，`__intro_page__` 除外。

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/api/versions/status` | 当前草稿/已发布、待审批数量、变更页 |
| GET | `/api/versions/commits?limit=200` | 提交列表 |
| GET | `/api/versions/commits/:id` | 提交详情与父提交差异 |
| POST | `/api/versions/commits/:id/approve` | 批准并发布；批准草稿头等于批量批准全部待审批 |
| POST | `/api/versions/commits/:id/reject` | 拒绝并回退草稿 |
| POST | `/api/versions/commits/:id/checkout` | 切换草稿到某个未审批提交 |
| POST | `/api/versions/commits/:id/rollback` | 回滚正式数据到某个已发布提交 |
| POST | `/api/versions/commits/:id/restore-page` | 从该提交把单个条目恢复到草稿（`pageId`、`overwrite`），生成新提交 |
| POST | `/api/versions/discard-external` | 用已发布提交覆盖应用外修改，清除漂移 |

`restore-page` 不会自动合并：如果当前草稿已有同一条目，会返回 `PAGE_EXISTS`，需要前端确认后带 `overwrite: true` 再试；原组别不存在、条目已移动到其他组别等情况会返回 409。

错误码包括 `UNKNOWN_DATA_GROUP`、`COMMIT_NOT_FOUND`、`NOT_AHEAD_OF_APPROVED`、`NOT_IN_DRAFT`、`CANNOT_REJECT_PUBLISHED`、`CHECKOUT_NOT_DESCENDANT`、`LIVE_DATA_DRIFT`、`APPROVED_WRITE_BLOCKED`、`PAGE_EXISTS`、`PAGE_CONTENT_EXISTS`、`PAGE_GROUP_MISSING`、`PAGE_IN_OTHER_GROUP`、`NOTHING_TO_RESTORE` 等。

## 8. 开发约束

- 版本层代码在 `src/server/version/`。
- 存储路径规则复用 `dataGroups.js`；不要在项目根目录另建版本目录。
- 写锁是进程内的；同一数据组不要同时运行多个服务实例，否则另一个实例会绕过提交中间件。
- 版本接口在 `src/server/routes/versions.js`；不要绕过 `version/store.js` 直接改 `refs.json`。
- 新增写入路由不需要手动写提交；放在 `/api` 下、使用 `writeJSON()` 即可被自动提交中间件覆盖。数据组创建/删除、上传、分享导出、上下文导出等明确跳过的路由除外；`PUT /api/dataGroups/:id` 属于设置写入，会被提交。
- 新增版本化文件时，同时检查 `captureTree`、`materializeTree`、`diffTrees` 和只读/分享读取路径。
- 新增被版本化 JSON 引用的上传资源时，必须同时在 `captureUploads`、`materializeUploadsForTree` 和审批/回滚同步路径里处理。
- 版本保留清理在 `version/store.js` 的 `pruneVersionStore()`；只允许操作 `.kb-agent/`，绝对不能写 `data`、`data-*` 或草稿正文。启动入口是 `initializeExistingVersionStores()`。
- 回收站只保存数据组整组归档；不要再给条目/组别/项目创建回收站快照。
- 前端版本状态在 `stores/versions.js`；保存成功后 `http.js` 会派发 `kb-version-changed`，顶部草稿角标和提示条会自动刷新。

## 9. 验证

```powershell
cd D:\others\app
node --test
cd frontend
npm run build
```

当前测试覆盖：初始化、提交、批准、拒绝、切换、回滚、refs 恢复、元数据差异、空正式目录恢复、损坏恢复、外部漂移、data-group.json 设置、图片归档/回滚、旧版 `/uploads/` 路径、旧版本库兼容、条目恢复、连续编辑合并。

手工验收建议：

1. 改一页正文，保存。
2. 确认只读端仍是旧内容。
3. 打开版本页，查看差异，批准。
4. 确认只读端更新。
5. 修改后拒绝，确认草稿回到修改前。
6. 回滚到初始提交，确认正式数据恢复。
7. 在审批过程中关闭服务再启动，确认日志恢复。
8. 在条目差异里删除一个条目并批准，再从删除提交恢复该条目，确认生成新的待审批提交。
9. 修改数据组名称/封面并保存，确认只进入草稿；批准后首页和只读端才变化。
10. 删除页面中的一张图片并批准，确认图片从活动 `uploads/` 移到 `.kb-agent/uploads-archive/`；回滚后图片恢复。
