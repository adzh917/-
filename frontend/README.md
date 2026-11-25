# 知识库前端

这是知识库系统的前端工程，基于 Vue 3、Vite、Pinia 和 Vue Router。内容编辑器使用 Markdown textarea 输入层，保存时将 Markdown 转换为 HTML 交给后端存储。日常使用建议从项目根目录执行 `npm start`，由根目录脚本完成前端构建并启动本地服务。

## 开发启动

后端 API：

```powershell
cd D:\others\app
npm run server
```

前端开发服务器：

```powershell
cd D:\others\app\frontend
npm run dev
```

默认入口：

```text
编辑端：http://127.0.0.1:5173/
只读端：http://127.0.0.1:5173/#/readonly
```

开发服务器只监听 `127.0.0.1`。

## 构建

```powershell
cd D:\others\app\frontend
npm run build
```

构建产物输出到 `frontend/dist/`，由根目录 Express 服务托管。

## 目录说明

```text
src/
├── api/             后端接口封装
├── components/      通用组件
├── composables/     组合式逻辑
├── router/          路由配置
├── stores/          Pinia 状态
├── styles/          管理端、只读端和编辑器样式
└── views/           编辑端、只读端和诊断页面
```

## 路由说明

主应用使用内存路由配合 hash 地址同步，以避免浏览器在最小化时被 `vue-router` 浏览器 history 监听影响。日常访问请使用：

```text
/#/
/#/readonly
```
