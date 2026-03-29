# AI TOML Form - TOML 可视化表单编辑器

> VSCode 扩展：自动解析 TOML 配置文件，生成可视化表单界面，所见即所得地编辑，写回时保留注释和格式风格。

---

## 1. 设计目标

### 1.1 核心目标

实现 **TOML 配置文件 -> 可视化表单 -> 编辑 -> 无损写回** 的完整闭环。

**解决的问题：**

- TOML 配置文件结构复杂时（嵌套 table、array of tables），手动编辑容易出错
- 修改配置值时需要记住字段类型和合法范围，缺少即时反馈
- 现有编辑器只提供语法高亮，没有结构化的表单视图
- 编辑后注释丢失是配置文件编辑的常见痛点，现有方案均未解决

### 1.2 核心原则

| 原则 | 说明 |
|------|------|
| **注释不丢失** | 编辑后写回必须保留原始注释、空行、格式风格，这是底线 |
| **类型原生** | TOML 有明确的类型系统（integer/float/date/time/datetime/boolean），直接映射为表单控件，不做猜测 |
| **增量修改** | 只修改变动的值，不全量重写文件，最大限度保持用户的书写风格 |
| **多实例** | 支持同时打开多个 TOML 文件的编辑器，支持对比编辑 |
| **安全优先** | Webview 设置 CSP、输入转义、异步 I/O，从第一行代码就做对 |

### 1.3 目标场景

| 场景 | 典型文件 | 用户群体 |
|------|---------|---------|
| Rust 项目配置 | `Cargo.toml` | Rust 开发者 |
| Python 项目配置 | `pyproject.toml` | Python 开发者 |
| 静态站点配置 | `hugo.toml`, `config.toml` | 前端/内容创作者 |
| 通用应用配置 | `config.toml`, `settings.toml` | 后端开发者 |
| CI/CD 配置 | `.taplo.toml`, 各类工具配置 | DevOps 工程师 |

---

## 2. 可行性分析

### 2.1 TOML 与 JSON 的关键差异

本项目的前身是 [JSON Schema Editor](../kimi/ai-json-editor-form)，一个 JSON 可视化表单编辑器。TOML 版本并非简单复制，以下是核心差异分析：

| 特性 | JSON | TOML | 对本项目的影响 |
|------|------|------|--------------|
| Schema 标准 | 有成熟的 JSON Schema 规范 | **无官方 Schema 规范** | 不依赖 Schema，直接从 TOML 原生类型推断 |
| 注释 | 不支持 | 支持，用户强依赖 | **最大技术挑战**：必须使用 CST 级解析器 |
| 类型系统 | 弱（string/number/boolean/null） | **强**（string/integer/float/boolean/date/time/datetime） | 类型推断反而比 JSON 更准确，无需正则猜测 |
| 日期/时间 | 无原生类型 | 原生支持 | 可直接映射 date/time picker 控件 |
| 整数格式 | 仅十进制 | 十进制/十六进制/八进制/二进制 | 需要保留原始进制格式 |
| 多行字符串 | 不支持 | `"""` 基础多行 / `'''` 字面量多行 | textarea 控件，写回时保持引号风格 |
| 数组 | 异质允许 | 同质（标准要求类型一致） | 可简化数组控件，类型更确定 |
| 嵌套结构 | 无限嵌套 | Table / Array of Tables | 天然适合分组表单（Section 形式） |
| 使用场景 | 数据交换、API 响应 | **配置文件** | 配置文件天然适合 key-value 表单形态 |

### 2.2 三个核心技术挑战

#### 挑战一：注释保留（最大难点）

常规的 parse -> modify -> serialize 流程会丢失注释：

```
原始 TOML          parse()         modify          serialize()
─────────── ──────────────▶ JS Object ──────▶ JS Object ──────────────▶ 新 TOML
含注释                      无注释                                      注释丢失!
```

**解决方案**：采用 CST（具体语法树）级别的解析器，保留注释、空行、格式信息：

```
原始 TOML          parse()          modify           serialize()
─────────── ──────────────▶ CST 树 ──────────▶ CST 树 ──────────────▶ 新 TOML
含注释               含注释节点          只改值节点            注释完整保留
```

JavaScript/WASM 生态可选方案：

| 库 | 注释保留 | 原理 | 成熟度 | 评估 |
|----|---------|------|--------|------|
| `@iarna/toml` | 部分 | AST + 注释附加 | 高 | 注释保留不完整，不推荐 |
| `smol-toml` | 否 | 纯 AST | 中 | 轻量但不满足核心需求 |
| `toml-edit` (WASM) | **完整** | CST | 高（Rust 生态主流） | **首选方案**，Rust `toml_edit` 的 WASM 绑定 |
| 自研 CST 解析器 | **完整** | CST | - | 工作量大，作为备选 |

**结论**：首选调研 `toml_edit` 的 WASM 绑定可用性。如果无法直接使用，考虑为 `toml_edit` crate 编写 WASM 绑定层，或退而求其次自研轻量 CST 解析器。

#### 挑战二：格式风格保持

TOML 同一份数据可以有多种写法：

```toml
# 风格 A：标准 table
[server]
host = "0.0.0.0"
port = 8080

# 风格 B：dotted key
server.host = "0.0.0.0"
server.port = 8080

# 风格 C：inline table
server = { host = "0.0.0.0", port = 8080 }
```

**解决方案**：
- 读取时记录每个节点的原始书写风格
- 修改已有值时，只替换值部分，保持 key 和格式不变
- 新增字段时，跟随所在 table 的主流风格

#### 挑战三：复杂结构的表单映射

TOML 的 Array of Tables 需要特殊处理：

```toml
[[products]]
name = "Hammer"
sku = 738594937

[[products]]
name = "Nail"
sku = 284758393
color = "gray"
```

**解决方案**：Array of Tables 直接映射为 Excel 风格的表格视图（与 JSON 项目中的 table 布局类似），每个 `[[section]]` 是一行。

### 2.3 TOML 做可视化编辑器的独特优势

**a) 配置文件天然适合表单**

TOML 主要用于配置文件，配置项本来就是"分组 key-value 表单"的形态。`[table]` 头天然对应表单的 Section 分组，比 JSON 的自由树形结构更规整。

**b) 类型信息更丰富、更准确**

```toml
name = "test"           # 解析器直接返回 string 类型
port = 8080             # 解析器直接返回 integer 类型
rate = 3.14             # 解析器直接返回 float 类型
enabled = true          # 解析器直接返回 boolean 类型
created = 2024-01-15    # 解析器直接返回 date 类型（JSON 里只是 string，需要猜）
```

不需要像 JSON 项目那样用正则检测 `"2024-01-15"` 是日期还是普通字符串——TOML 解析器直接告诉你类型。

**c) 市场空白**

VSCode 插件市场有大量 JSON 编辑器，但 TOML 的可视化编辑器几乎为零。`Cargo.toml`、`pyproject.toml`、`hugo.toml` 的用户群体庞大，需求真实存在但未被满足。

### 2.4 可复用与需重建的部分

**可复用（来自 JSON Schema Editor 项目经验）：**

| 模块 | 复用方式 |
|------|---------|
| Webview CSS 样式体系 | 直接复用 VSCode 主题变量、表单控件样式 |
| 基础表单控件 | text, number, checkbox, color picker, date picker |
| 消息通信协议 | postMessage 的 update/save/copy 机制 |
| Table 布局 | Array of Tables 天然适合表格布局 |

**需重建：**

| 模块 | 原因 |
|------|------|
| 解析器层 | TOML 解析与 JSON 完全不同，需 CST 级解析器 |
| 写回逻辑 | 从全量序列化改为增量修改，保留注释和格式 |
| 类型推断 | 不再需要 JSON Schema，改为直接读 TOML 原生类型 |
| 面板管理 | 从单例模式改为多实例（CustomEditorProvider） |

### 2.5 从 JSON 项目吸取的教训

JSON Schema Editor 项目（v0.1.0）中存在的问题，本项目从一开始就要避免：

| JSON 项目的问题 | 本项目的对策 |
|----------------|------------|
| Webview 没有 CSP | 第一行 HTML 就设置 Content-Security-Policy |
| onclick 拼接导致 XSS | 使用 data-* 属性 + 事件委托，杜绝字符串拼接 |
| `location.reload()` 丢失状态 | 增量 DOM 更新，保持滚动位置和 UI 状态 |
| `fs.readFileSync` 阻塞进程 | 全部使用 `vscode.workspace.fs` 异步 API |
| 单例面板只能开一个 | 使用 CustomEditorProvider 支持多实例 |
| 两个编辑器大量重复代码 | 单一渲染核心 + 布局策略模式 |
| prompt()/confirm() 浏览器弹窗 | 通过 postMessage 调用 VSCode 原生对话框 |
| 验证只是 JSON.stringify | 基于 TOML 类型约束做真正的验证 |
| 防抖配置存在但未使用 | 实现真正的防抖保存 |

---

## 3. 架构概览（初步设计）

```
┌──────────────────────────────────────────────────────────────────┐
│                    VSCode Extension Host                        │
├──────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌────────────────────────────────────────────────────────────┐  │
│  │                CustomEditorProvider                         │  │
│  │  • 注册 .toml 文件类型                                     │  │
│  │  • 管理多个编辑器实例                                       │  │
│  │  • 原生脏状态 & 保存集成                                   │  │
│  └──────────────────────────┬─────────────────────────────────┘  │
│                             │                                    │
│            ┌────────────────┼────────────────┐                   │
│            ▼                ▼                ▼                   │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────┐    │
│  │ TOML Parser  │  │ Type Mapper  │  │  Change Tracker    │    │
│  │ (CST 级别)   │  │              │  │                    │    │
│  │ • 解析 TOML  │  │ • integer    │  │ • 记录修改差异     │    │
│  │ • 保留注释   │  │   -> number  │  │ • 增量写回         │    │
│  │ • 保留格式   │  │ • float      │  │ • 撤销/重做栈     │    │
│  │              │  │   -> number  │  │                    │    │
│  │              │  │ • date/time  │  │                    │    │
│  │              │  │   -> picker  │  │                    │    │
│  │              │  │ • boolean    │  │                    │    │
│  │              │  │   -> toggle  │  │                    │    │
│  └──────────────┘  └──────────────┘  └────────────────────┘    │
│                             │                                    │
│                             ▼                                    │
│  ┌────────────────────────────────────────────────────────────┐  │
│  │                   Webview Layer                             │  │
│  │                                                            │  │
│  │  ┌─────────────────────────────────────────────────────┐  │  │
│  │  │  Form Renderer                                       │  │  │
│  │  │  • Section 分组（按 [table] 头）                     │  │  │
│  │  │  • 基础控件（text/number/bool/date/color/select）    │  │  │
│  │  │  • Table 视图（Array of Tables）                     │  │  │
│  │  │  • 增量 DOM 更新（非 reload）                        │  │  │
│  │  │  • CSP 安全策略                                      │  │  │
│  │  │  • data-* 事件委托（无 onclick 拼接）               │  │  │
│  │  └─────────────────────────────────────────────────────┘  │  │
│  │                                                            │  │
│  └────────────────────────────────────────────────────────────┘  │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

---

## 4. 技术选型（已确定）

| 组件 | 方案 | 说明 |
|------|------|------|
| TOML 解析器 | `smol-toml` | 277 万周下载量，零依赖，TOML v1.1.0 |
| 注释保留 | 自研行级文本补丁器 | 只替换值部分，注释和格式原封不动 |
| 类型检测 | 原始文本交叉检验 | 解决 integer/float、date/time/datetime 歧义 |
| Webview 框架 | 纯 JS（无依赖） | CSP + escapeHtml + data-* 事件委托 |
| 开发语言 | TypeScript（strict） | 全量类型覆盖 |
| VSCode API | WebviewPanel（非单例） | 支持多实例同时打开 |
| 构建工具 | esbuild | 打包为 CJS 单文件，71KB |
| 包管理 | npm | 仅 1 个运行时依赖 |

---

## 5. 当前进度

### Phase 0: 技术验证 &#10003;
- [x] 调研 TOML 解析库生态（5 个候选）
- [x] 确定行级文本补丁方案（替代 CST）
- [x] 项目脚手架搭建

### Phase 1: 核心 MVP &#10003;
- [x] TOML 解析 -> 表单渲染
- [x] 基础类型控件（string, integer, float, boolean, date, time, datetime, array）
- [x] 编辑后写回（保留注释）
- [x] WebviewPanel 多实例集成
- [x] ESM -> CJS 打包问题解决
- [x] VSIX 打包安装

### Phase 1.5: UI 美化 &#10003;
- [x] 8 种类型语法高亮色彩标签
- [x] 16 色面板区分系统（亮/暗双主题）
- [x] 3D 立体感（投影、渐变、内凹输入框）
- [x] Toggle 开关替代 checkbox
- [x] 输入值颜色与类型一致

### Phase 2: 扩展功能（规划中）
- [ ] Diff 对比视图（类似 git diff）
- [ ] 撤销/重做
- [ ] Array of Tables 表格视图
- [ ] 多行字符串 / inline table 支持
- [ ] CustomEditorProvider 迁移

### Phase 3: 交互增强（规划中）
- [ ] 搜索/过滤字段
- [ ] 防抖自动保存
- [ ] 字段验证提示

### Phase 4: 生态适配（规划中）
- [ ] Cargo.toml 语义增强
- [ ] pyproject.toml 语义增强
- [ ] 常用配置文件模板

---

## 6. 项目结构

```
ai-toml-form/
├── src/
│   ├── extension.ts                 # 扩展入口，命令注册
│   ├── types/index.ts               # 全部 TypeScript 类型定义
│   ├── core/
│   │   ├── tomlParser.ts            # TOML 解析器（smol-toml + 类型检测 + 注释提取）
│   │   └── tomlPatcher.ts           # 行级文本补丁器（核心创新）
│   └── webview/
│       ├── formRenderer.ts          # HTML 表单生成器（CSP + 色彩体系 + 3D UI）
│       └── tomlEditorPanel.ts       # 非单例 Webview 面板生命周期
├── test/fixtures/                   # 测试 TOML 文件
├── dist/extension.js                # esbuild 打包输出
├── package.json                     # 扩展清单
├── tsconfig.json                    # TypeScript 配置
├── FEASIBILITY_ANALYSIS.md          # 可行性分析文档
├── qoder-ep4-md.md                  # 开发历险记第四集（Markdown）
└── qoder-ep4-html.html              # 开发历险记第四集（HTML）
```

---

## 7. 开发历险记

本项目的完整开发过程记录在 **Qoder 开发历险记 · 第四集** 中：

- **Markdown 版**：[qoder-ep4-md.md](qoder-ep4-md.md)
- **HTML 版**：[qoder-ep4-html.html](qoder-ep4-html.html)（浏览器打开可看到完整排版）

---

## 8. 许可证

待定
