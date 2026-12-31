# Atoms Mini Studio — 多智能体 AI 应用生成工作台

受 **DeepWisdom Atoms** 启发构建的轻量级多智能体 Web 应用生成平台。用户输入一句自然语言需求，由多智能体团队（PM / Architect / Engineer / QA）协同完成产品规划、架构设计、代码流式生成与质量校验，支持**实时在线预览、多轮对话迭代、版本回滚、双层云端数据持久化与运行时错误一键 AI 修复**。

---

## 一、实现思路与关键取舍

### 1. 整体架构
```text
Browser Studio UI (Split Workspace: Chat + Live Preview + Code + Spec + KV Inspector)
        │  REST API & SSE Streaming
        ▼
Node.js Full-Stack Server (src/server.js)
  ├── Rate Limiter (IP 滑动窗口 + 每日总配额，BYOK 豁免)
  ├── Multi-Agent Orchestrator (src/agents/orchestrator.js)
  │     ├── Iris (PM) + Alex (Architect) ──► 结构化 PRD & AtomsDB Schema
  │     ├── Bob (Full-Stack Engineer)    ──► 流式多文件协议 (index.html / styles.css / app.js)
  │     └── Eve (QA Reviewer)            ──► HTML/JS 静态语法校验 + 持久化检查
  ├── Sandbox HTML Assembler (src/utils/sandboxHtml.js)
  │     ├── 自动注入 window.AtomsDB 云端持久化 SDK
  │     └── 自动注入运行时错误捕获桥 (postMessage -> 一键 AI 自动修复)
  └── Adaptive Persistence Layer (src/db/)
        ├── PostgreSQL (Zeabur 线上自动建表)
        └── Atomic FileStore (本地/无 DB 零配置兜底)
```

### 2. 关键工程取舍
| 维度 | 采用方案 | 取舍理由 |
| :--- | :--- | :--- |
| **预览沙箱** | 同源受控 `iframe` + 原生 HTML5/CSS3/ES6+ + 注入式 `AtomsDB` SDK | 放弃云端 Docker 容器与第三方在线打包服务（如 CodeSandbox 远端 bundler），实现零冷启动、国内网络秒开、无外部 CDN 挂点，在 6–8 小时周期内稳定性最高。 |
| **智能体编排** | PM+Architect 联合结构化规划（1 次调用） + Engineer 流式编码（1 次调用） + 本地静态 QA | 既保留多智能体分角色产出可见性，又将端到端等待压缩到 2 次 LLM 往返，避免 4 轮串行调用造成网关超时或体验割裂。 |
| **持久化方案** | 平台层（项目/对话/版本）+ 生成应用层（`window.AtomsDB` 通用 KV API）双层持久化 | 不仅保存“造出来的代码”，还让“造出来的应用本身”具备真实的后端存储能力，刷新页面或跨设备打开独立预览链接均可保留用户录入数据。 |
| **用户体系** | 免注册工作区 + URL 分享（`/?project=<id>` 与 `/preview/<id>`） | 严格贴合笔试免注册要求，降低体验门槛，同时支持项目复现与独立分享。 |

---

## 二、当前完成程度（已做 vs 未做）

### 已完成（核心主流程 + 衍生能力）
- **完整主流程**：自然语言输入 → 多智能体分阶段 SSE 流式生成 → 右侧实时渲染预览 → 多轮对话增量修改。
- **双层真实数据持久化**：项目列表、对话记录、多版本快照与生成应用内部业务数据均真实落库（支持 PostgreSQL 与本地原子存储自动切换），并提供顶部 **「云端数据」** 实时检视与清空面板。
- **延展能力 1 — 运行时错误自愈闭环**：沙箱自动拦截 `window.onerror` 与 `unhandledrejection` 并上报工作台，支持 **「一键 AI 自动修复」** 自动生成修复版本。
- **延展能力 2 — 版本管理与独立分发**：支持任意历史版本一键回滚、桌面/平板/手机三端视口切换、源码查看复制、独立预览 URL（`/preview/:id`）及离线单文件 HTML 导出。
- **延展能力 3 — 生产级防护与可用性**：内置 IP 限流与每日配额保护；支持 DeepSeek / OpenAI / OpenRouter 等兼容模型及前端 BYOK 自定义 Key；无 Key 时自动降级为内置交互式演示模式，保证永不白屏。
- **自动化验证**：提供 8 项端到端冒烟测试（`npm test`）。

### 暂未覆盖（主动边界控制）
- 未引入云端容器执行 Node/Python 后端代码与自定义 SQL 迁移。
- 未接入用户登录鉴权与多租户权限隔离。
- 未实现多文件 React/TypeScript 编译（当前采用零依赖原生 Web 标准确保高成功率）。

---

## 三、如果继续投入时间：扩展规划与优先级

1. **P0（最高优先级）— 生成应用的结构化数据表与可视化管理**：将当前 `AtomsDB` KV 存储升级为按项目隔离的轻量 Schema Table（自动生成 CRUD API 与表格管理视图），让 AI 能构建更复杂的 CRM、预约系统等数据密集型应用。
2. **P0 — 浏览器端 esbuild-wasm + React/Tailwind 运行时**：在不增加服务端容器成本的前提下，支持生成多组件 React + TypeScript 应用，并保留秒级热更新与错误定位。
3. **P1 — 代码 Diff 视图与精细化局部编辑（Inline Edit）**：多轮迭代时高亮展示版本间代码差异，减少全量重写 Token 消耗并提升修改可控性。
4. **P2 — 独立子域名发布与访问分析**：支持将任意版本一键“发布上线”为只读生产快照，区分开发态与生产态数据。

---

## 本地运行与测试

需要 Node.js >= 18：

```bash
cp .env.example .env
# 在 .env 中填入你的 LLM_API_KEY（推荐 DeepSeek）
npm install
npm start
```

运行自动化端到端测试：

```bash
npm test
```

## Zeabur 一键部署指南（国内直连）

1. 将本仓库推送到你的公开 GitHub 仓库（注意 `.env` 和笔试原文档已在 `.gitignore` 中排除，切勿提交密钥）。
2. 登录 [Zeabur](https://zeabur.com)，新建 Project。
3. 点击 **Add Service → Marketplace → PostgreSQL**，创建免费数据库（Zeabur 会自动注入 `POSTGRES_CONNECTION_STRING`）。
4. 点击 **Add Service → Git** 选择本仓库，Zeabur 会自动识别 `Dockerfile` 并构建运行。
5. 在服务的 **Variables** 中配置：
   - `LLM_API_KEY`: 你的 DeepSeek API Key
   - `LLM_BASE_URL`: `https://api.deepseek.com/v1`
   - `LLM_MODEL`: `deepseek-chat`
6. 在 **Networking** 生成公开域名（`*.zeabur.app`）即可在线打开体验。
