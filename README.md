## 知识库系统使用说明书

### 一、简介

这是一个本地运行的个人知识库系统，支持“项目 -> 组别 -> 条目”的层级管理，并提供内容编辑、图片上传、内部链接、只读浏览等功能。数据保存在本机 `data/` 或 `data-*` 数据组目录中的 JSON 文件里，不依赖数据库。

当前服务默认监听 `0.0.0.0`，但终端与文档中统一使用 `localhost` 作为本机访问入口，便于直接查看效果。`0.0.0.0` 只是监听所有网卡，不等于公网部署。

---

### 二、环境要求

- Node.js 14.0.0 或更高版本
- 现代浏览器，例如 Chrome、Edge、Firefox

---

### 三、项目结构

```text
app/
├── data/                    默认数据组目录
│   ├── data-group.json      数据组独立标志
│   ├── siteTitle.json       站点标题
│   ├── intro.json           首页介绍
│   ├── nav.json             项目列表
│   ├── groups.json          组别列表
│   ├── pages.json           条目列表
│   └── pageContents.json    条目正文 HTML
├── data-*/                  编辑端新建的独立数据组
├── frontend/                前端工程
│   ├── src/                 Vue 应用源码
│   └── dist/                构建产物
├── public/
│   └── uploads/             上传图片目录
├── scripts/
│   └── start-app.js         构建前端并启动本地服务
├── src/server/              后端源码
├── package.json             根目录启动脚本与后端依赖
└── server.js                后端入口
```

---

### 四、安装与启动

首次使用，分别安装根目录和前端目录依赖：

```powershell
cd D:\others\app
npm install
cd frontend
npm install
```

日常使用时，在项目根目录执行：

```powershell
cd D:\others\app
npm start
```

该命令会先构建前端，再启动本地服务。终端提示的本机访问地址使用：

```text
http://localhost:3000/
```

常用入口：

```text
编辑端：http://localhost:3000/#/
只读端：http://localhost:3000/#/readonly
```

停止服务：在运行服务的终端按 `Ctrl+C`。

---

### 五、开发模式

开发时需要两个终端：

终端一，启动后端 API：

```powershell
cd D:\others\app
npm run server
```

终端二，启动前端开发服务器：

```powershell
cd D:\others\app\frontend
npm run dev
```

开发入口：

```text
编辑端：http://127.0.0.1:5173/
只读端：http://127.0.0.1:5173/#/readonly
```

---

### 六、编辑端功能

#### 首页

- 修改站点标题。
- 切换当前编辑的数据组。
- 建立新数据组，生成新的空 `data-*` 目录并自动切换。
- 编辑首页介绍。
- 新建、重命名、删除项目。
- 点击项目进入对应分组页。

#### 分组页

- 新建、重命名、删除组别。
- 在组别内新建、重命名、删除条目。
- 点击条目进入内容页。
- 页面会显示编号冲突提示，便于检查正文中的编号重复。

#### 内容页

- 默认显示阅读视图。
- 点击编辑按钮进入 Markdown 编辑。
- 支持标题、加粗、斜体、列表、引用、代码块、分割线、图片、内部链接和对齐块等 Markdown 写法。
- 支持上传图片。默认数据组图片保存在 `public/uploads/`，新数据组图片保存在对应数据组目录的 `uploads/` 子目录。
- 支持插入内部页面链接。
- 支持单页“首字下沉”和“段首缩进”开关，默认开启。
- 保存后内容写入 `data/pageContents.json`：`content` 保存渲染用 HTML，`markdown` 保存再次编辑用 Markdown 源文。

---

### 七、只读端功能

只读端用于浏览内容，不提供真实鉴权。登录页只是入口界面，输入任意内容都可以进入。

只读端保留独立样式，包括终端风格页面、加载动画、首页卡片动画、分组展开/收起动画和内容页阅读排版。内容页会根据单页设置显示或关闭首字下沉，并可独立控制段首缩进。只读端右上角可以切换当前浏览的数据组，这个选择与编辑端相互独立。

---

### 八、数据管理

### 数据组

所有核心数据都在数据组目录中。默认数据组是 `data/`，编辑端建立的新数据组会生成同级的 `data-*` 目录。每个数据组目录都有 `data-group.json` 标志文件，用来声明该目录是一组独立数据。

编辑端和只读端各自保存当前选择的数据组，互不影响。切换数据组后，界面会回到对应端首页并重新加载该组数据。

备份时复制需要保留的数据组目录即可；如果使用默认数据组的旧图片路径，也要同时备份 `public/uploads/`。

如果要迁入旧数据，保持下面这些文件名和结构一致即可直接读取：

```text
data-group.json
siteTitle.json
intro.json
nav.json
groups.json
pages.json
pageContents.json
```

旧 `data/` 如果没有 `data-group.json`，服务启动或读取数据组时会自动补上默认数据组标志。

默认数据组的上传图片保存在：

```text
public/uploads/
```

如果旧正文引用了 `/uploads/xxx` 图片路径，请同时保留对应图片文件。

新数据组上传的图片保存在该数据组目录下的 `uploads/` 子目录，并在正文中以 `/uploads/{dataGroupId}/xxx` 形式引用。

清理未引用图片可以向接口发送 POST 请求：

```js
fetch('/api/cleanup-images', { method: 'POST' })
  .then((response) => response.json())
  .then(console.log)
```

该接口会清理当前数据组上传目录中没有被该组正文引用的图片。执行前建议先备份对应上传目录。

---

### 九、常见问题

#### 端口被占用

默认端口是 `3000`。如果端口被占用，可以先关闭旧的 Node 进程：

```powershell
Get-Process node | Stop-Process
```

然后重新执行：

```powershell
npm start
```

#### 浏览器地址

推荐使用 hash 入口：

```text
http://localhost:3000/#/
http://localhost:3000/#/readonly
```

#### 外部访问

`0.0.0.0` 只表示监听所有网卡，不等于公网可访问。若要通过局域网或内网穿透访问，还要配合防火墙、路由或穿透工具。
