# TOML 可视化表单编辑器 - 可行性分析报告

> **文档版本**: v1.0
> **项目名称**: AI TOML Form
> **分析基础**: 基于 [JSON Schema Editor](../kimi/ai-json-editor-form) 项目的开发经验与代码审查

---

## 1. 项目背景

### 1.1 前身项目回顾

JSON Schema Editor（v0.1.0）实现了 JSON 数据的可视化表单编辑：

```
JSON Data → 推断 JSON Schema → 基于 Schema 渲染表单 → 编辑 → 写回 JSON
```

该项目验证了"配置数据 + 可视化表单"这一产品方向的可行性，但在代码审查中发现了多项架构和安全问题（详见第 5 节）。本项目在延续核心思路的同时，需要从架构层面重新设计。

### 1.2 TOML 的市场定位

TOML（Tom's Obvious, Minimal Language）已成为主流配置文件格式：

| 生态 | 典型文件 | 月活跃开发者（估算） |
|------|---------|-------------------|
| Rust | `Cargo.toml` | 300 万+ |
| Python | `pyproject.toml`（PEP 518/621 标准） | 1000 万+ |
| Hugo | `hugo.toml` / `config.toml` | 50 万+ |
| Deno | `deno.toml` | 30 万+ |
| 各类工具 | `taplo.toml`, `starship.toml`, `wrangler.toml` 等 | 广泛 |

**现状**：VSCode 插件市场有大量 JSON 编辑器插件，但 TOML 的可视化编辑器几乎为零。现有的 TOML 插件（如 Even Better TOML / Taplo）只提供语法高亮、格式化和校验，没有表单化编辑能力。

---

## 2. TOML 与 JSON 的关键差异

### 2.1 类型系统对比

| 特性 | JSON | TOML | 对本项目的影响 |
|------|------|------|--------------|
| 类型系统 | 弱（string/number/boolean/null/array/object） | **强**（string/integer/float/boolean/date/time/datetime/array/table） | TOML 类型推断比 JSON 更准确，无需正则猜测 |
| Schema 标准 | 有成熟的 JSON Schema 规范 | **无官方 Schema 规范** | 不需要依赖外部 Schema，直接从 TOML 原生类型推断 |
| 注释 | 不支持 | 支持 `#` 行注释 | **最大技术挑战**：写回必须保留注释 |
| 日期/时间 | 无原生类型（只是字符串） | 原生支持 date, time, datetime | 可直接映射 date/time picker 控件 |
| 整数格式 | 仅十进制 | 十进制 / 十六进制 `0xFF` / 八进制 `0o77` / 二进制 `0b1010` | 需要保留原始进制格式 |
| 多行字符串 | 不支持 | 基础多行 `"""` / 字面量多行 `'''` | textarea 控件，写回保持引号风格 |
| 数组 | 异质允许 | 同质（标准要求类型一致） | 数组控件可简化，类型更确定 |
| 嵌套结构 | 无限自由嵌套 | Table `[x]` / Array of Tables `[[x]]` | 天然适合按 Section 分组的表单 |

### 2.2 核心流程对比

**JSON 项目的流程**：

```
JSON Data → 推断 JSON Schema → 基于 Schema 渲染表单 → 编辑 → JSON.stringify() 全量写回
```

**TOML 项目的等价流程**：

```
TOML File → CST 解析（保留注释） → 读取原生类型 → 渲染表单 → 编辑 → 增量修改 CST → 写回
```

关键区别：
1. TOML 不经过 Schema 中间层，直接从原生类型映射控件
2. 写回不是全量序列化，而是增量修改（保留注释和格式）

### 2.3 TOML 做可视化编辑器的天然优势

**a) 配置文件天然是"分组表单"**

TOML 的 `[table]` 头天然对应表单的 Section 分组：

```toml
[package]               # → Section: 包信息
name = "my-app"         # → text input
version = "0.1.0"       # → text input

[dependencies]           # → Section: 依赖
serde = "1.0"           # → text input (可扩展为版本选择器)
```

这比 JSON 的自由树形结构更规整，映射关系更直观。

**b) 类型信息零猜测**

```toml
name = "test"           # 解析器返回 → string   → text input
port = 8080             # 解析器返回 → integer  → number input (step=1)
rate = 3.14             # 解析器返回 → float    → number input (step=any)
enabled = true          # 解析器返回 → boolean  → checkbox
created = 2024-01-15    # 解析器返回 → date     → date picker
updated = 14:30:00      # 解析器返回 → time     → time picker
```

JSON 项目中需要用正则检测 `"2024-01-15"` 是日期还是普通字符串（存在误判），TOML 解析器直接告诉你类型。

**c) Array of Tables 天然适合表格视图**

```toml
[[students]]
name = "Alice"
score = 95

[[students]]
name = "Bob"
score = 87
```

这天然映射为一个两行三列的可编辑表格，与 JSON 项目中 `format: "table"` 的概念完全一致。

---

## 3. 核心技术挑战

### 3.1 挑战一：注释保留（最大难点）

**问题描述**：

TOML 配置文件中的注释对用户来说与数据同等重要：

```toml
# 数据库主连接配置
[database]
host = "localhost"       # 生产环境改为内网 IP
port = 5432
# max_connections = 200  # 暂时注释掉，等压测结果
```

如果编辑后注释丢失，插件基本不可用。这是用户能否接受的底线问题。

**问题根源**：

常规的 parse → modify → serialize 流程天然会丢失注释：

```
原始 TOML           parse()          modify           serialize()
─────────────  ───────────▶  JS Object  ────────▶  JS Object  ───────────▶  新 TOML
含注释/空行                   无注释                                          注释丢失!
```

**解决方案**：

采用 CST（Concrete Syntax Tree，具体语法树）级别的解析器：

```
原始 TOML           parse()          modify            serialize()
─────────────  ───────────▶  CST 树  ────────────▶  CST 树  ───────────▶  新 TOML
含注释/空行        含注释节点         只改值节点                            注释完整保留
```

CST 与 AST 的区别：

| 特性 | AST（抽象语法树） | CST（具体语法树） |
|------|-------------------|-------------------|
| 注释 | 丢弃 | **保留为节点** |
| 空行 | 丢弃 | **保留** |
| 引号风格 | 丢弃 | **保留**（`"` vs `"""` vs `'` vs `'''`） |
| key 风格 | 丢弃 | **保留**（`server.host` vs `[server]` + `host`） |
| 修改方式 | 重建整棵树 | **只替换目标值节点** |

**可选技术方案**：

| 库 | 语言 | 注释保留 | 原理 | 成熟度 | 评估 |
|----|------|---------|------|--------|------|
| `toml_edit` | Rust (WASM) | **完整** | CST | 高（被 Cargo 使用） | **首选**：Rust 生态验证过的方案 |
| `@iarna/toml` | JS | 部分 | AST + 注释附加 | 高 | 注释保留不完整，行尾注释可能丢失 |
| `smol-toml` | JS | 否 | 纯 AST | 中 | 轻量但不满足核心需求 |
| `taplo` | Rust (WASM) | **完整** | CST | 高（VSCode Even Better TOML 底层） | **备选**：功能全面但体积较大 |
| 自研 CST 解析器 | TS | **完整** | CST | - | 工作量大，仅作最终兜底 |

**推荐路径**：

1. 优先调研 `toml_edit` 的 WASM 绑定可用性（npm 包 `toml-edit-js` 或自行编译）
2. 备选调研 `taplo` 的 WASM 核心（已有 `@taplo/lib` npm 包）
3. 如果以上都不可用，考虑基于 `smol-toml` 做 AST 解析 + 自行维护 source map 实现注释保留
4. 最终兜底：自研轻量 CST 解析器（TOML 语法相对简单，约 1000-1500 行代码）

### 3.2 挑战二：格式风格保持

**问题描述**：

TOML 同一份数据有多种合法写法，用户对自己的风格有强偏好：

```toml
# ===== 风格 A：标准 table =====
[server]
host = "0.0.0.0"
port = 8080

# ===== 风格 B：dotted key =====
server.host = "0.0.0.0"
server.port = 8080

# ===== 风格 C：inline table =====
server = { host = "0.0.0.0", port = 8080 }
```

字符串也有多种写法：

```toml
# 基础字符串
path = "C:\\Users\\test"

# 字面量字符串（不转义）
path = 'C:\Users\test'

# 多行基础字符串
desc = """
这是一段
多行描述
"""

# 多行字面量字符串
regex = '''
\d+\.\d+
'''
```

**解决方案**：

- **修改已有值**：只替换 CST 中该值的 token，key 和格式保持不变
- **新增字段**：分析所在 table 的已有字段风格，跟随主流风格
- **删除字段**：从 CST 中移除对应节点（包括其关联的行注释）
- **字符串风格**：记录并保持原始引号类型（基础 `"` / 字面量 `'` / 多行 `"""` / `'''`）

### 3.3 挑战三：复杂结构的表单映射

**3.3.1 Array of Tables → 表格视图**

```toml
[[products]]
name = "Hammer"
sku = 738594937

[[products]]
name = "Nail"
sku = 284758393
color = "gray"
```

映射策略：

| name | sku | color |
|------|-----|-------|
| Hammer | 738594937 | *(空)* |
| Nail | 284758393 | gray |

注意：不同元素可能有不同的字段（如第一个 product 没有 `color`），表格需要取所有元素的字段并集。

**3.3.2 Inline Table → 紧凑行内编辑**

```toml
[dependencies]
serde = { version = "1.0", features = ["derive"] }
```

映射为一个可展开的行内编辑区域，折叠时显示摘要，展开时显示子字段。

**3.3.3 嵌套 Table → 层级缩进/折叠**

```toml
[tool.poetry]
name = "my-project"

[tool.poetry.dependencies]
python = "^3.8"

[tool.poetry.scripts]
main = "app:main"
```

映射为层级分组：`tool` > `poetry` > `dependencies` / `scripts`，支持折叠/展开。

---

## 4. 类型到控件的映射表

| TOML 类型 | 示例值 | 表单控件 | 备注 |
|-----------|--------|---------|------|
| string（短） | `"hello"` | `<input type="text">` | 长度 ≤ 80 字符 |
| string（长） | `"""多行..."""` | `<textarea>` | 长度 > 80 或包含换行 |
| string（路径） | `"/usr/bin"` | text + 文件选择按钮 | 可选增强 |
| integer | `8080` | `<input type="number" step="1">` | |
| integer（hex） | `0xFF` | number + 进制标签 | 显示原始进制 |
| float | `3.14` | `<input type="number" step="any">` | |
| float（inf/nan） | `inf`, `nan` | 只读标签 | 特殊值不可编辑或下拉选择 |
| boolean | `true` | `<input type="checkbox">` 或 toggle | |
| date | `2024-01-15` | `<input type="date">` | TOML 原生类型，零猜测 |
| time | `14:30:00` | `<input type="time">` | TOML 原生类型，零猜测 |
| datetime | `2024-01-15T14:30:00` | `<input type="datetime-local">` | |
| datetime（带时区） | `2024-01-15T14:30:00+08:00` | datetime-local + 时区选择 | |
| array | `[1, 2, 3]` | 可增删的列表控件 | 同质类型约束 |
| table | `[section]` | Section 分组 | 折叠/展开 |
| inline table | `{ k = "v" }` | 可展开的行内区域 | |
| array of tables | `[[items]]` | 表格视图 | 类似 Excel |

---

## 5. 从 JSON 项目吸取的教训

JSON Schema Editor（v0.1.0）经过完整代码审查后，发现了以下问题。本项目从一开始就要避免：

### 5.1 安全类

| JSON 项目的问题 | 严重度 | 本项目的对策 |
|----------------|--------|------------|
| Webview 没有设置 CSP | P0 | 第一行 HTML 就设置 `Content-Security-Policy`，限制脚本来源 |
| JSON key 直接拼入 `onclick` 字符串导致 XSS | P0 | 使用 `data-*` 属性 + 事件委托，杜绝在 HTML 属性中拼接 JS 代码 |
| `escapeHtml` 只防 HTML 上下文不防 JS 上下文 | P0 | 不在 HTML 中内联 JS，从根本上消除 JS 注入面 |

### 5.2 架构类

| JSON 项目的问题 | 严重度 | 本项目的对策 |
|----------------|--------|------------|
| 单例面板（`static currentPanel`）只能同时开一个编辑器 | P1 | 使用 `CustomEditorProvider`，天然支持多实例 |
| `formGenerator.ts` 和 `schemaEditorPanel.ts` 大量重复代码（~500 行） | P2 | 单一渲染核心 + 布局策略模式，不做两套 |
| `location.reload()` 刷新整页，丢失滚动/折叠/Tab 状态 | P1 | 增量 DOM 更新，保持 UI 状态 |
| `fs.readFileSync` / `fs.writeFileSync` 同步 I/O 阻塞扩展宿主 | P1 | 全部使用 `vscode.workspace.fs` 异步 API |
| 默认数据生成逻辑在两个文件中重复且有不可达代码 Bug | P3 | 提取为独立工具函数，写单元测试 |

### 5.3 交互类

| JSON 项目的问题 | 严重度 | 本项目的对策 |
|----------------|--------|------------|
| Webview 内使用 `prompt()` / `confirm()` 浏览器弹窗 | P2 | 通过 `postMessage` 调用 VSCode 原生 `showInputBox` / `showQuickPick` |
| 配置了 `debounceDelay` 但代码中从未使用 | P2 | 实现真正的防抖保存，读取用户配置 |
| 验证只是 `JSON.stringify()`（永远成功） | P2 | 基于 TOML 类型约束做真正的校验 |
| 没有撤销/重做功能 | P3 | 维护编辑操作栈，支持 Ctrl+Z / Ctrl+Y |
| 硬编码颜色不随 VSCode 主题变化 | P3 | 全部使用 CSS 变量 `var(--vscode-*)` |
| 状态栏按钮始终显示 | P3 | 用 `when` 上下文控制，仅在 `.toml` 文件激活时显示 |

### 5.4 类型安全

| JSON 项目的问题 | 严重度 | 本项目的对策 |
|----------------|--------|------------|
| 几乎所有变量都是 `any` 类型 | P3 | 定义完整的接口（`TomlDocument`, `TomlNode`, `WebviewMessage` 等） |
| `schemaEditorPanel` 中 `addArrayItem` 永远推入 `{}`，不区分类型 | P2 | 根据 TOML 的同质数组约束，推断并推入正确类型的默认值 |

---

## 6. 风险评估

### 6.1 技术风险

| 风险 | 概率 | 影响 | 缓解措施 |
|------|------|------|---------|
| TOML CST 解析库在 JS/WASM 生态不可用或不稳定 | 中 | 高 | 多个候选方案（toml_edit WASM / taplo WASM / 自研），提前做 PoC |
| WASM 包体积过大影响插件加载速度 | 中 | 中 | 懒加载 WASM 模块；评估纯 JS CST 解析器的可行性 |
| 注释保留在边界情况下出现丢失 | 中 | 高 | 建立完整的注释保留测试集，覆盖行注释、行尾注释、注释块、空行等 |
| 复杂嵌套结构（3+ 层 table）的表单映射不直观 | 低 | 中 | 参考实际配置文件（Cargo.toml, pyproject.toml）设计交互 |

### 6.2 产品风险

| 风险 | 概率 | 影响 | 缓解措施 |
|------|------|------|---------|
| 用户习惯直接编辑文本，不接受表单模式 | 中 | 高 | 定位为"辅助视图"而非"替代编辑器"；支持表单和文本同时查看 |
| 不同生态的 TOML 用法差异大（Cargo vs pyproject） | 中 | 中 | Phase 1 做通用表单，Phase 4 再做生态特定增强 |

---

## 7. 总结与结论

### 7.1 可行性结论

| 维度 | 评估 | 说明 |
|------|------|------|
| **技术可行性** | **可行** | 核心挑战（注释保留）有成熟的技术方案（CST 解析器），Rust 生态已验证 |
| **比 JSON 版简单的地方** | 类型推断 | TOML 类型明确，不需要 Schema，不需要正则猜测 |
| **比 JSON 版难的地方** | 写回逻辑 | 不能 serialize 全量重写，必须增量修改以保留注释和格式 |
| **市场价值** | **高** | 几乎无竞品，Rust/Python 生态用户群庞大 |
| **前身项目可复用度** | ~30% | CSS 体系、基础控件、通信协议可复用；解析器/写回/面板管理需重建 |

### 7.2 关键决策点

在进入开发之前，需要确定以下关键技术选型：

1. **TOML 解析库选择**：需要做技术 PoC，验证注释保留能力和 WASM 集成可行性
2. **Webview 渲染方案**：纯 JS DOM 操作 vs 轻量框架（Preact/Lit）用于增量更新
3. **构建工具**：esbuild（快速）vs webpack（生态成熟）

### 7.3 建议的下一步

1. **技术验证（Phase 0）**：用 2-3 天时间做解析库 PoC
   - 尝试将 `toml_edit` 编译为 WASM 并在 Node.js 中调用
   - 验证：解析 → 修改值 → 序列化后注释是否完整保留
   - 评估 WASM 包大小和加载性能
2. 根据 PoC 结果确定技术选型，然后进入 Phase 1 开发
