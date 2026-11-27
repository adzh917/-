# 本地个人知识库

一个本地运行的个人知识库应用，提供编辑端和只读端两套入口。项目使用 Vue 3 + Vite 构建前端，Express 提供本地 JSON 数据读写服务，正文内容以 HTML 形式存储在本机 `data/pageContents.json` 中。

## AI Vibecoding 声明

本项目 100% 由 AI Vibe Coding 完成，包括需求拆解、前端界面、后端接口、样式设计、文档整理和迭代修复。项目目标是快速构建一个可用、可维护、适合个人本地使用的知识库系统。

## 功能概览

- 项目、组别、条目的三级内容管理。
- Markdown 编辑体验，使用原生 textarea 输入层，保存时转换为 HTML。
- 编辑端和只读端都通过 HTML 渲染正文。
- 图片上传与 `/uploads/xxx`、`/uploads/{dataGroupId}/xxx` 路径引用。
- 内部页面链接。
- 只读端终端风格深色界面。
- 只读端形式登录，输入任意内容即可进入。
- 单页首字下沉和段首缩进开关，默认开启。
- 编号冲突提示。
- 上传图片清理接口。

## 技术栈

- 前端：Vue 3、Vite、Pinia、Vue Router
- 后端：Node.js、Express
- 数据：本地 JSON 文件，支持多个独立数据组
- 图片：默认组使用 `public/uploads/`，新数据组使用各自目录下的 `uploads/`

## 目录结构

```text
app/
├── data/                    默认本地 JSON 数据组
├── data-*/                  新建的独立 JSON 数据组
├── frontend/                Vue 前端工程
├── public/uploads/          默认数据组上传图片
├── scripts/start-app.js     构建并启动应用
├── src/server/              Express 后端
├── server.js                服务入口
├── 使用说明.md              使用说明
└── 项目规则.md              AI 协作与项目约束
```

## 安装

```powershell
cd D:\others\app
npm install
cd frontend
npm install
```

## 启动

```powershell
cd D:\others\app
npm start
```

启动后本机访问：

```text
编辑端：http://localhost:3000/#/
只读端：http://localhost:3000/#/readonly
```

服务默认监听 `0.0.0.0:3000`，终端提示使用 `localhost`。`0.0.0.0` 只是监听所有网卡，不代表自动公网可访问；外部访问仍需要防火墙、路由或内网穿透工具配合。

## 开发

后端：

```powershell
cd D:\others\app
npm run server
```

前端：

```powershell
cd D:\others\app\frontend
npm run dev
```

开发入口：

```text
编辑端：http://127.0.0.1:5173/
只读端：http://127.0.0.1:5173/#/readonly
```

## 数据说明

## 数据组说明

应用支持多个彼此独立的数据组。默认数据组位于 `data/`，编辑端建立的新数据组会生成同级的 `data-*` 文件夹。每个数据组目录内都有 `data-group.json` 标志文件，用来声明这是一组独立知识库数据。

编辑端和只读端的当前数据组选择分别保存在浏览器本地存储中，二者互不影响。编辑端顶部可以切换数据组，也可以点击“+ 数据组”建立新的空数据组并自动切换；只读端右上角可以独立切换浏览的数据组。

每个数据组目录内的核心数据文件包括：

```text
data-group.json
siteTitle.json
intro.json
nav.json
groups.json
pages.json
pageContents.json
```

正文渲染值必须继续以 HTML 存储。当前页面内容对象可同时保存 `content` 和 `markdown`：`content` 是编辑端和只读端通过 `v-html` 渲染的 HTML，`markdown` 是再次进入编辑模式时使用的 Markdown 源文。不要把 `pageContents.json` 批量迁移为纯 Markdown，也不要破坏旧正文中的 `/uploads/xxx` 图片路径。

默认数据组继续使用 `public/uploads/` 和旧的 `/uploads/xxx` 图片路径。新数据组上传的图片会保存在该数据组目录下的 `uploads/` 子目录，并以 `/uploads/{dataGroupId}/xxx` 形式引用。

## 安全说明

只读端登录只是形式登录，不是真实鉴权。若通过局域网或内网穿透暴露地址，应默认认为知道地址的人可以访问只读内容。编辑端也没有面向公网的权限系统，不建议直接暴露到公网。

## 验证

前端构建：

```powershell
cd D:\others\app\frontend
npm run build
```

后端结构检查：

```powershell
cd D:\others\app
node -e "const { createApp } = require('./src/server/app'); const app = createApp({ serveFrontend: true }); console.log(typeof app.listen === 'function' ? 'server app ok' : 'bad')"
```
