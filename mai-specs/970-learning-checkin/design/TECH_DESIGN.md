# 学习打卡工具 技术方案

> Feature：970 | 有效需求来源：[PRD](../spec/PRD.md)（已评审确认，2026-11-25） | Profile：standard | 模板：`mai-specs/_templates/TECH_DESIGN.tmpl.md` | 代码基线：`feat/learning-checkin` @ `588ee4f` | 状态：草案，已按[方案评审](../review/design_review.md)修订（2026-11-26）

[返回需求简报](../BRIEF.md)

> Compass 项目规则：[数据所有权与 SQL 迁移管理规范](../../../docs/database-migrations.md)。本 Feature 不新增或修改任何数据库、迁移与服务端接口，该规范不涉及。

## 需求依据与验收

需求与 AC 唯一维护源为 [PRD](../spec/PRD.md)：FR-01~08、CR-01、BR-01~12、NFR-01~07、AC-01~14。本方案只引用编号，不复制规则；与 PRD 的验证方式差异见 [1.3 决策 D5](#13-关键决策与-review-索引)。

## 1. 方案概述

### 1.1 设计目标和设计原则

- **用户路径**：学员在 Home `/learning#checkin` 选课次、日期、写一句收获 → 打卡 → 在历史中查看 / 删除；需要时导出备份文件，清缓存或换浏览器后导入恢复。
- **成功标准**：PRD AC-01~14 全部通过；`pnpm lint / typecheck / test / build -F home` 与 `pnpm test:e2e -F home` 通过；E2E 运行在静态导出（`build:static`）产物上，同时覆盖 NFR-07。
- **硬约束**：
  - Home 线上是 GitHub Pages 静态站点（`apps/home/next.config.ts` 的 `HOME_STATIC_EXPORT`），只能用浏览器能力，不新增服务端、接口、数据库或运行时依赖（NFR-01）。
  - 遵循 `docs/ui-style-guide.md`：可见标签、字段错误程序关联、主操作唯一、44 px 触控区、390 px 窄屏（NFR-03、NFR-04）。
  - 不读写「课前任务清单」的 `compass-home-readiness-v1`（NFR-01）。
- **复用**：
  - 本地保存与跨标签页订阅沿用 `ReadinessChecklist`（`src/components/learning-tools.tsx`）的 `useSyncExternalStore` + `storage` 事件 + 自定义事件模式。
  - 课次枚举直接使用 `src/lib/course-map.ts` 的 `courseChapters[].lessons`（ENUM-01 唯一源）。
  - UI 基础件：`components/ui/input.tsx`、`button.tsx`；删除确认用已安装的 `radix-ui` 的 `AlertDialog`（与 `sheet.tsx` 同包，无新依赖）。
  - 章节导航：`/learning` 的圆点导航与翻屏按 `[data-chapter]` 自动收集（`story-page.tsx:23`、`page-scroll.tsx:12`）；表单控件与 `role=dialog` 已被 `page-scroll.tsx:14` 排除在翻屏之外；删除确认弹窗是 `role=alertdialog`，**不在排除名单内**，按 D7 由 E2E 验证后再决定是否修改翻屏逻辑。

### 1.2 整体架构

纯前端，三层：纯函数规则模块（可单测）→ 客户端组件（状态与交互）→ 页面挂载。

```mermaid
flowchart LR
    subgraph page["app/learning/page.tsx（修改）"]
        S["section#checkin data-chapter"]
        P["课前练习卡片 + 前往学习打卡链接（CR-01）"]
    end
    S --> C["components/learning-checkin.tsx（新增）<br/>LearningCheckin 客户端组件"]
    C --> L["lib/checkin.ts（新增）<br/>校验 / 解析 / 合并 / 排序 / 备份格式"]
    L --> M["lib/course-map.ts（复用）<br/>课次枚举"]
    C <--> LS[("localStorage<br/>compass-home-checkin-v1")]
    C -->|storage 事件 / compass-checkin 事件| C
    C -->|Blob 下载 / File 读取| F[["备份 JSON 文件"]]
    T["tests/checkin.test.mjs（新增）<br/>node --test 规则单测"] --> L
    E["tests/e2e/checkin.spec.ts（新增）<br/>Playwright E2E"] -->|浏览器访问 out/ 静态站点| S
```

| 部分 | 类型 | 职责 |
|---|---|---|
| `src/lib/checkin.ts` | 新增 | 记录类型、字段校验（BR-01~03）、唯一键与去重（BR-04、BR-12）、存储 / 备份解析（BR-08、BR-11）、序列化（BR-10）、排序（FR-03）。无 React、无浏览器全局依赖，**不导入任何模块**（课次集合由调用方传入，D9），便于 `node --test` 直接测试 |
| `src/components/learning-checkin.tsx` | 新增 | 由 `course-map.ts` 计算课次选项与课次集合；读写 localStorage、跨标签页订阅、表单状态、提交防重、删除确认、导出 / 导入、持久存储申请 |
| `src/components/learning-checkin.module.css` | 新增 | 打卡区布局与窄屏样式，颜色与圆角沿用 `globals.css` 变量 |
| `src/app/learning/page.tsx` | 修改 | 新增 `#checkin` 章节；课前练习卡片增加链接 |
| `tests/checkin.test.mjs` | 新增 | 规则模块单测（`node --test`，现有 `test` 脚本的 `tests/*.test.mjs` 自动收集） |
| `playwright.config.ts` | 新增 | Home E2E 配置：端口 `HOME_TEST_PORT`（默认 8111）、先 `build:static` 再启动静态服务器、产物写入 `work/970-playwright` |
| `tests/e2e/static-server.mjs` | 新增 | 仅测试用的 Node 静态文件服务器，提供 `out/`，模拟 GitHub Pages（`trailingSlash` 目录索引） |
| `tests/e2e/checkin.spec.ts` | 新增 | 打卡区 E2E，按 PRD AC 组织用例 |
| `package.json` | 修改 | `devDependencies` 增加 `@playwright/test: 1.64.1`（与 `apps/web` 同版本，锁文件已有）；新增脚本 `"test:e2e": "playwright test"` |
| `src/components/page-scroll.tsx` | 条件修改 | 仅当 AC-07 的 E2E 证明删除确认弹窗打开时页面会翻屏：在 `nativeSelector` 与键盘判断的弹窗选择器中补 `[role='alertdialog']`（D7） |
| `apps/home/README.md` | 修改 | `/learning` 行补充打卡与本地保存说明；测试段补充 `pnpm test:e2e -F home` |

### 1.3 关键决策与 Review 索引

| 决策 | 推荐及理由 | 代价与备选 | 待判断事项/确认状态 | 详情 |
|---|---|---|---|---|
| D1 存储格式：localStorage 与备份文件共用同一「信封」结构 | `{ format, version, records }` 一份解析器同时服务读取（FR-06）与导入（FR-08），校验规则只维护一处 | 备选：存储只放数组、备份另加信封——要维护两套解析。代价：存储多几十字节 | 评审通过（2026-11-26） | [2.1.1](#211-数据结构设计) |
| D2 记录主键 = 「课次 + 日期」，不设 `id` | BR-04 已规定该组合唯一，删除、去重、合并（BR-12）、React key 都用它；省去 ID 生成与冲突处理 | 若将来允许同日多条（PRD 不包含）需加 `id` 与数据迁移；触发条件为需求改变 BR-04 | 评审通过（2026-11-26） | [2.4 片段 A](#24-供评审的代码设计for-review-check) |
| D3 每次写入前重新读取存储（读-改-写） | 两个标签页各持旧状态时，直接写本地 state 会覆盖对方新增（NFR-02 场景下真实发生）；写前重读 + 基于最新数据判重 | localStorage 无事务，两页在同一毫秒写入仍可能后写覆盖；同一用户手动操作下概率可忽略，不引入锁 | 评审通过（2026-11-26） | [片段 C](#24-供评审的代码设计for-review-check) |
| D4 写入失败不做页面内降级 | PRD BR-07 已确认；与课前任务清单的 `fallback` 行为不同，这里不复用该分支 | — | PRD 已确认 | [片段 C](#24-供评审的代码设计for-review-check) |
| D5 两层自动测试：规则层 `node --test`，页面层 Playwright E2E | Home 现有测试是 `node --test` + 直接导入 `.ts`（`tests/course-map.test.mjs`），适合规则模块。页面行为（焦点、存储失败、多标签页、下载、文件上传、窄屏）用 Playwright 在真实浏览器中验证。workspace 已有 `@playwright/test` 1.64.1（`apps/web/package.json:42`）、根 `test:e2e` 任务（`turbo.json:134`）与本机 Chromium，Home 声明同版本即可，不引入新外部依赖 | 备选 jsdom + Testing Library：不覆盖下载、多标签页与真实存储，且为新依赖。代价：E2E 先做静态构建，单次运行较慢；不接入 CI，只在本地运行 | 用户已确认（2026-11-25）：采用 Playwright，**不加入 CI** | [2.5](#25-测试设计) |
| D8 E2E 运行在静态导出产物上 | 线上 Home 是 GitHub Pages 静态站点；在 `out/` 上测试同时覆盖 NFR-07 与 D6 的水合问题 | 备选 `next dev`：启动快，但与线上形态不同。代价：需要一个约 30 行的测试专用静态服务器 | 评审通过（2026-11-26） | [2.5](#25-测试设计) |
| D6 「今天」在客户端计算 | 静态导出时服务端渲染的日期是构建日；默认日期与「不晚于今天」上限必须在浏览器按本机时区计算，挂载前不渲染日期默认值，避免水合不一致 | — | 评审通过（2026-11-26） | [片段 B](#24-供评审的代码设计for-review-check) |
| D9 规则模块不导入课次目录，课次集合作为参数传入 | Home 单测由 Node 直接加载 `.ts`，相对导入必须写 `.ts` 扩展名，而 Home `tsconfig.json` 未开启 `allowImportingTsExtensions`（会报 TS5097）；参数注入后网站、单测、类型检查都无需改配置，测试可自定课次集合 | 备选：Home 开启 `allowImportingTsExtensions` 并写 `./course-map.ts`（`apps/web` 有先例）。代价：改 Home 配置、导入写法不统一、测试随课程目录变化。本方案代价：多一个参数，集合在组件内计算一次 | 评审 P1-1，用户已确认（2026-11-26） | [2.1.3](#213-接口设计) |
| D10 存储中的单条非法记录原样保留 | BR-08 只要求「跳过该条展示」；若写回时只写合法记录，非法条目会在下一次写入时被静默删除 | 代价：约 5 行；导出文件只含合法记录 | 评审 P2-1，用户已确认（2026-11-26） | [片段 C](#24-供评审的代码设计for-review-check) |
| D7 删除确认用 `radix-ui` 的 `AlertDialog` | 已安装依赖，自带 Esc 关闭、焦点限制与关闭后焦点返回（AC-07、NFR-03） | 备选 `window.confirm`：样式不一致、不符合 UI 规范的弹层要求。代价：`role=alertdialog` 不在 `page-scroll.tsx` 的排除名单内，弹窗打开时滚轮 / 方向键可能翻动背后页面 | 评审 P1-2，用户选 b（2026-11-26）：先由 AC-07 的 E2E 断言「弹窗打开时 `scrollY` 不变」；失败则在 `page-scroll.tsx` 两处选择器补 `[role='alertdialog']` | [2.3.2](#232-learning-checkintsx) |

减法检查：已删除「编辑记录」「一键清空」「CSV 导出」「导入覆盖模式」「自定义 hooks 抽象层」，均不影响 AC；`navigator.storage.persist()`（NFR-06）保留，因为 PRD 已确认且实现为一次 best-effort 调用。

## 2. 详细设计方案

### 2.1 核心结构设计

#### 2.1.1 数据结构设计

不涉及数据库。浏览器存储一个键：

| 项 | 值 |
|---|---|
| 存储位置 | `window.localStorage` |
| 键 | `compass-home-checkin-v1`（与清单键 `compass-home-readiness-v1` 区分，NFR-01） |
| 值 / 备份文件内容 | 同一 JSON 信封（D1） |

```json
{
  "format": "compass-checkin",
  "version": 1,
  "exportedAt": "2026-11-25T16:30:00.000Z",
  "records": [
    {
      "lesson": 15,
      "date": "2026-11-25",
      "note": "理解了 ReAct 循环为什么需要步数上限",
      "createdAt": "2026-11-25T16:20:11.000Z"
    }
  ]
}
```

| 字段 | 约束 | 依据 |
|---|---|---|
| `format` | 固定 `"compass-checkin"` | BR-11 格式标识 |
| `version` | 固定 `1`；未知版本整份拒绝 | BR-11 |
| `exportedAt` | 仅导出文件写入；存储中可缺省 | BR-10 |
| `records[].lesson` | 整数，且属于课程目录课次 | BR-01；历史展示允许目录外课次（ENUM-01） |
| `records[].date` | `YYYY-MM-DD` 合法日历日，≤ 本机今天 | BR-02 |
| `records[].note` | 去首尾空白后 1–120 个字符（按 Unicode 码点计） | BR-03 |
| `records[].createdAt` | ISO 时间字符串，用于同日排序 | FR-03 |
| 唯一键 | `${lesson}@${date}` | BR-04、BR-12、D2 |

存储为空（`getItem` 返回 `null`）视为零条记录。课次校验分两种：新增与导入要求课次在当前目录中；读取已存数据时只校验结构，不因目录变化丢弃历史记录。结构不合法的单条记录不展示，但写回存储时原样保留（D10）；导出文件只含合法记录。

#### 2.1.2 数据流设计

```mermaid
sequenceDiagram
    actor U as 学员
    participant C as LearningCheckin
    participant L as lib/checkin
    participant S as localStorage
    U->>C: 点击「打卡」
    C->>C: 提交锁 submitting.current（BR-05）
    C->>L: validateDraft(draft, today, lessons)
    alt 字段错误
        L-->>C: errors
        C-->>U: 字段下方错误，焦点到首个出错字段（AC-03）
    else 校验通过
        C->>S: getItem（写前重读，D3）
        C->>L: parseStore(raw)
        alt 数据损坏
            C-->>U: COPY-13，禁止写入（AC-08）
        else 已有同键
            C-->>U: COPY-10，保留输入（AC-04）
        else 新记录
            C->>S: setItem(serialize(records + 新记录))
            alt 写入抛错
                C-->>U: COPY-12，保留输入（AC-06）
            else 成功
                C->>C: dispatch compass-checkin 事件 → 重新读取
                C-->>U: COPY-08，清空收获（AC-01）
                C->>C: 首次成功后 navigator.storage.persist()（NFR-06）
            end
        end
    end
```

删除与导入走同一个 `mutate()`（[片段 C](#24-供评审的代码设计for-review-check)）：重读 → 损坏则拒绝 → 计算新列表 → 写入 → 失败报错、成功广播。导出只读当前快照，不写存储。

其他标签页通过浏览器原生 `storage` 事件得知变化；本页通过自定义 `compass-checkin` 事件触发 `useSyncExternalStore` 重新取快照（同清单实现）。

#### 2.1.3 接口设计

无 HTTP 接口。新增模块对外导出（均为设计签名）：

```ts
// src/lib/checkin.ts（拟新增）
export const CHECKIN_STORAGE_KEY = "compass-home-checkin-v1";
export const CHECKIN_FORMAT = "compass-checkin";
export const CHECKIN_VERSION = 1;
export const NOTE_MAX = 120;
export const IMPORT_MAX_BYTES = 1024 * 1024;

export type CheckinRecord = { lesson: number; date: string; note: string; createdAt: string };
export type Draft = { lesson: string; date: string; note: string }; // 表单原始值
export type DraftErrors = Partial<Record<"lesson" | "date" | "note", string>>; // 值为 COPY 文案
export type Lessons = ReadonlySet<number>;               // 合法课次集合，由调用方从 course-map.ts 计算后传入（D9）

export function recordKey(r: Pick<CheckinRecord, "lesson" | "date">): string;
export function localToday(now?: Date): string;          // 本机时区 YYYY-MM-DD
export function clampNote(input: string): string;         // 截断到 NOTE_MAX 个码点
export function validateDraft(d: Draft, today: string, lessons: Lessons): { errors: DraftErrors } | { record: Omit<CheckinRecord, "createdAt"> };
export function parseStore(raw: string | null): { ok: true; records: CheckinRecord[]; kept: unknown[] } | { ok: false }; // kept：原样保留的非法条目（D10）
export function parseBackup(text: string, today: string, lessons: Lessons): { ok: true; records: CheckinRecord[]; invalid: number } | { ok: false };
export function mergeRecords(current: CheckinRecord[], incoming: CheckinRecord[]): { records: CheckinRecord[]; added: number; skipped: number };
export function sortRecords(records: CheckinRecord[]): CheckinRecord[];
export function serialize(records: CheckinRecord[], opts?: { exportedAt?: string; kept?: unknown[] }): string; // 写存储时带 kept，导出时带 exportedAt
export function backupFileName(today: string): string;    // compass-checkin-YYYY-MM-DD.json
```

```tsx
// src/components/learning-checkin.tsx（拟新增）
export function LearningCheckin(): JSX.Element; // 无 props，"use client"
// 组件内：const lessonOptions = courseChapters.flatMap((c) => c.lessons)；const lessons = new Set(lessonOptions.map((l) => l.number))
```

### 2.2 配置变更

无。常量写在 `lib/checkin.ts`，不新增环境变量。

### 2.3 分模块详细设计

#### 2.3.1 `lib/checkin.ts`

- `validateDraft`：按 BR-01~03 返回字段级错误，文案直接使用 PRD COPY-04/05/06/15。全部通过才返回规范化记录（`note` 去首尾空白、`lesson` 转数字）。
- `parseStore`：`null` → 空列表；非 JSON / 信封不符 / 版本未知 → `ok: false`（BR-08）；信封合法时逐条做结构校验，不合法条目不进入 `records`，原样放入 `kept`，写回时附回（BR-08 后半句、D10）。
- `parseBackup`：先由组件检查 `file.size ≤ IMPORT_MAX_BYTES`；本函数处理 JSON 与信封校验（不合格整份 `ok: false`），再逐条按新增规则（含课次在传入的 `lessons` 内、日期 ≤ 今天）校验，不合格计入 `invalid`（BR-11）。
- `mergeRecords`：已有键优先，文件内同键只取第一条，只增不删（BR-12）。
- `sortRecords`：`date` 降序，同日 `createdAt` 降序（FR-03）。

#### 2.3.2 `learning-checkin.tsx`

| 区域 | 实现要点 | 关联 |
|---|---|---|
| 课次来源 | 组件模块顶层从 `@/lib/course-map` 计算 `lessonOptions`（下拉与历史标题）和 `lessons` 集合，传给 `validateDraft` / `parseBackup`（D9） | ENUM-01 |
| 存储订阅 | `useSyncExternalStore(subscribe, readRaw, () => null)`；`readRaw` 包 try/catch，读取抛错视为 `null`。快照是字符串，`useMemo` 解析，避免每次渲染新对象 | FR-03、NFR-02 |
| 挂载前状态 | 服务端快照为 `null` 且 `today` 未就绪时，表单禁用并不渲染日期默认值（D6） | D6 |
| 表单 | 原生 `<select>`（同 `course-explorer.tsx` 用法）、`<input type="date" max={today}>`、`Input` 文本框；三者有 `<label htmlFor>`，错误 `<p id>` 经 `aria-describedby` 关联，出错字段 `aria-invalid`；控件高度覆盖为 44 px | FR-01、NFR-03 |
| 收获字数 | `onChange` 用 `clampNote` 截断，计数显示 `n / 120` | BR-03 |
| 提交 | `<form onSubmit>`，回车即提交；`submitting` ref 防重入，按钮显示「保存中…」并禁用。localStorage 同步写入，「保存中…」实际只会一闪而过；防重复依靠 ref 锁 + BR-04，E2E 不断言可见「保存中…」（评审 P2-2） | FR-02、BR-05 |
| 状态区 | 单个 `role="status" aria-live="polite"` 区域显示成功 / 重复 / 导入结果；保存失败、文件无效用 `role="alert"` | UI-01 |
| 历史 | `<ol>` 渲染 `sortRecords` 结果；课次标题从 `lessonOptions` 查找，找不到只显示「第 n 课」；收获以文本节点渲染（React 默认转义，NFR-05） | FR-03 |
| 删除 | 每条一个「删除」按钮，`aria-label="删除 第 n 课 · date 的打卡"`；`AlertDialog` 确认 / 取消，关闭后焦点由 Radix 返回触发按钮 | FR-04、D7 |
| 导出 | `Blob` + `URL.createObjectURL` + 临时 `<a download>`，完成后 `revokeObjectURL`；0 条时禁用 | FR-07 |
| 导入 | 隐藏的 `<input type="file" accept="application/json,.json">`，由「导入备份」按钮触发；处理后清空 `value`，以便再次选择同名文件；未选择文件（取消）不触发 `change`，无提示 | FR-08、AC-14 |
| 数据异常 | `parseStore` 返回 `ok: false` 时显示 COPY-13，打卡、删除、导入禁用；导出也禁用（无可信数据） | FR-06 |
| 持久存储 | 首次写入成功后调用一次 `navigator.storage?.persist?.()`，`catch` 忽略 | NFR-06 |

#### 2.3.3 `app/learning/page.tsx`

- 在 `section#ready` 之后、`section#materials` 之前新增 `section#checkin`，沿用相邻章节结构：`data-chapter`、`className={`${s.screen} ${s.white}`}`、`aria-labelledby`、`header` 内 kicker + `h2` + lead（lead 为 COPY-01 之外的简介；COPY-01 放组件内常驻）。圆点导航随 `data-chapter` 自动增加一项。
- 课前练习卡片（`article#practice`）的 `Disclosure` 之后加 `<Link className={l.textLink} href="#checkin">前往学习打卡</Link>`（COPY-14）。

### 2.4 供评审的代码设计（for review check）

以下为设计示意，**未实现、未运行**；用于评审正确性关键分支。

**片段 A：唯一键、校验与合并（`lib/checkin.ts`）**

```ts
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const codePoints = (s: string) => [...s].length;

export const recordKey = ({ lesson, date }: Pick<CheckinRecord, "lesson" | "date">) => `${lesson}@${date}`;

function isCalendarDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d; // 排除 02-30
}

export function validateDraft(d: Draft, today: string, lessons: Lessons) { // lessons 由调用方传入（D9）
  const errors: DraftErrors = {};
  const lesson = Number(d.lesson);
  if (!d.lesson || !lessons.has(lesson)) errors.lesson = "请选择课次。";
  if (!isCalendarDate(d.date)) errors.date = "请选择学习日期。";
  else if (d.date > today) errors.date = "学习日期不能晚于今天。"; // 同格式字符串比较即日期比较
  const note = d.note.trim();
  if (!note) errors.note = "请填写一句学习收获。";
  else if (codePoints(note) > NOTE_MAX) errors.note = "请填写一句学习收获。"; // 输入端已截断，兜底
  return Object.keys(errors).length ? { errors } : { record: { lesson, date: d.date, note } };
}

export function mergeRecords(current: CheckinRecord[], incoming: CheckinRecord[]) {
  const seen = new Set(current.map(recordKey));
  const records = [...current];
  let added = 0, skipped = 0;
  for (const r of incoming) {
    const key = recordKey(r);
    if (seen.has(key)) { skipped += 1; continue; } // 已有记录优先；文件内重复也在此计为跳过
    seen.add(key); records.push(r); added += 1;
  }
  return { records, added, skipped };
}
```

审查问题：
1. 超长收获的兜底文案复用 COPY-15 是否可接受？输入端已截断，正常路径不可达；PRD 未定义专门文案。
2. 文件内与已有记录同键、文件内自身同键都计入「跳过重复」，与 COPY-19 的口径一致（AC-13 期望跳过 2 条）。

**片段 B：今天与水合（`learning-checkin.tsx`）**

```tsx
const [today, setToday] = useState<string | null>(null); // 服务端 / 静态 HTML 中为 null
useEffect(() => {
  const value = localToday();
  setToday(value);
  setDraft((d) => (d.date ? d : { ...d, date: value })); // 只在用户未填时给默认值
}, []);
// today === null 时：表单 disabled，避免以构建日期作为默认值或上限
```

审查问题：跨午夜不刷新页面时 `today` 停留在旧日期，「不晚于今天」上限偏严一天，不会放行未来日期；可接受，未做定时刷新。

**片段 C：写前重读的统一写入（`learning-checkin.tsx`）**

```ts
type MutateResult<T> = { ok: true; value: T } | { ok: false; reason: "corrupt" | "write-failed" | "duplicate" };

function mutate<T>(change: (current: CheckinRecord[]) => { next: CheckinRecord[]; value: T } | "duplicate"): MutateResult<T> {
  let raw: string | null;
  try { raw = localStorage.getItem(CHECKIN_STORAGE_KEY); } catch { return { ok: false, reason: "write-failed" }; }
  const parsed = parseStore(raw);
  if (!parsed.ok) return { ok: false, reason: "corrupt" };           // BR-08：绝不覆盖损坏数据
  const result = change(parsed.records);
  if (result === "duplicate") return { ok: false, reason: "duplicate" };
  try {
    localStorage.setItem(CHECKIN_STORAGE_KEY, serialize(result.next, { kept: parsed.kept })); // D10：非法条目原样写回
  } catch {
    return { ok: false, reason: "write-failed" };                    // BR-07：不更新页面列表
  }
  window.dispatchEvent(new Event("compass-checkin"));
  return { ok: true, value: result.value };
}

// 打卡
function submit(event: FormEvent) {
  event.preventDefault();
  if (submitting.current || !today) return;                         // BR-05
  submitting.current = true;
  try {
    const checked = validateDraft(draft, today, lessons);
    if ("errors" in checked) { setErrors(checked.errors); focusFirstError(checked.errors); return; }
    const record = { ...checked.record, createdAt: new Date().toISOString() };
    const res = mutate((current) =>
      current.some((r) => recordKey(r) === recordKey(record)) ? "duplicate" : { next: [...current, record], value: record },
    );
    // 成功：清空 note、COPY-08、首次成功 persist()；duplicate：COPY-10；write-failed：COPY-12；corrupt：COPY-13
  } finally {
    submitting.current = false;
  }
}
```

审查问题：
1. localStorage 是同步 API，`submitting` 锁在同一事件循环内释放；连续第二次点击若在成功之后到达，因收获已清空会命中「请填写」校验，不会产生第二条记录（AC-05）。是否还需要按钮级 `disabled` 状态以满足「保存中…」文案（COPY-07）？方案保留 `saving` state 只为显示，写入耗时极短，文案可能一闪而过。
2. 读取抛错归为 `write-failed`（显示 COPY-12）：存储整体不可用时读写都会失败，对用户提示一致。

### 2.5 测试设计

**两层分工**

| 层 | 工具与入口 | 覆盖 |
|---|---|---|
| 规则层 | `node --test`，`pnpm test -F home` | `lib/checkin.ts` 全部分支：BR-01~04、BR-08、BR-10~12、FR-03 排序、目录外课次读取保留 |
| 页面层 | Playwright（Chromium），`pnpm test:e2e -F home` | PRD AC-01~14 的用户可见行为 |

**E2E 运行方式**

```ts
// apps/home/playwright.config.ts（拟新增，设计示意）
import { defineConfig } from "@playwright/test";
const port = Number(process.env.HOME_TEST_PORT ?? 8111); // 8105–8109 预留，8110 为 Web 测试，8112 为沙箱
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,                                    // 用例共享同一静态站点，串行即可
  outputDir: "../../work/970-playwright",         // work/ 不入库
  use: { baseURL: `http://127.0.0.1:${port}`, viewport: { width: 1440, height: 1000 }, trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: {
    command: `pnpm run build:static && node tests/e2e/static-server.mjs ${port}`,
    url: `http://127.0.0.1:${port}/learning/`,
    reuseExistingServer: false,
    timeout: 300_000,                             // 含静态构建
    env: { NEXT_PUBLIC_HOME_BASE_PATH: "" },      // 评审 P2-3：固定无路径前缀，避免终端变量导致 /learning/ 404
  },
});
```

每个用例使用 Playwright 默认的独立浏览器上下文，localStorage 天然隔离；需要预置数据时用 `page.addInitScript` 在页面脚本之前写入。另在每个用例监听 `console` 错误，断言没有 hydration 报错（D6）。

**AC 与 E2E 用例映射**

| AC | E2E 做法 |
|---|---|
| AC-01 | 选课次、填收获、点「打卡」；断言状态区 COPY-08、历史 1 条、收获已清空 |
| AC-02 | 预置 11-23 / 11-25 / 11-24 三条 → `page.reload()`；断言顺序与「共 3 条」 |
| AC-03 | 四种非法输入分别提交；断言字段错误文案、`aria-invalid`、焦点所在元素、无新增记录 |
| AC-04 | 预置同键记录后提交；断言 COPY-10 与条数不变；改日期后成功 |
| AC-05 | 连续 `click` 三次与连按 Enter；断言只新增 1 条（不断言可见「保存中…」，见 2.3.2） |
| AC-06 | `addInitScript` 把 `Storage.prototype.setItem` 替换为抛错；断言 `role=alert` 显示 COPY-12、三个字段值保留；移除替换后重试成功 |
| AC-07 | 键盘打开删除确认 → Esc；断言焦点回到该「删除」按钮；弹窗打开时分别滚动滚轮、按 PageDown / 空格，断言 `window.scrollY` 不变（D7）；再确认；断言条数与 `reload` 后条数 |
| AC-08 | 预置非法 JSON；断言 COPY-13、「打卡」与「导入备份」禁用、`localStorage` 原值不变；另测单条非法被跳过，且新打卡一次后该非法条目仍在存储中（D10） |
| AC-09 | 同一上下文 `context.newPage()` 开两页，A 页打卡；断言 B 页出现该记录，两页均显示 COPY-01 |
| AC-10 | `setViewportSize({ width: 390 })`：断言 `scrollWidth ≤ clientWidth`、主要控件高度 ≥ 44 px；点击 COPY-14 链接后 URL 含 `#checkin`；输入 `<b>x</b>` 后断言文本原样显示；断言 `compass-home-readiness-v1` 未被写入；保存截图到 `work/970-playwright` 供人工查看 |
| AC-11 | `page.waitForEvent("download")`；断言文件名 `compass-checkin-{今天}.json` 与 JSON 内容；0 条时按钮禁用 |
| AC-12 | 导出文件 → 新建一个干净的浏览器上下文（等同清除站点数据）→ `setInputFiles` 导入；断言 COPY-19 与记录恢复 |
| AC-13 | 构造备份文件导入；断言「新增 1，跳过 2，无效 1」与原记录未被覆盖 |
| AC-14 | 分别上传非 JSON、错误结构、超过 1 MB 的文件；断言 COPY-20 与存储不变。「取消选择文件」不会触发任何事件，E2E 断言为「未上传时无提示、无变化」 |
| NFR-06 | `addInitScript` 包装 `navigator.storage.persist` 计数；断言首次成功保存后调用 1 次 |

**仍需人工确认（不自动化）**：文字对比度 ≥ 4.5:1（引入 `@axe-core/playwright` 是新依赖，改为代码评审确认只使用既有颜色变量）；整体视觉观感（查看 E2E 截图）；`persist()` 是否被浏览器真正批准；本人演示。

## 3. 风险评估

| 风险与触发条件 | 影响 | 缓解措施 | 验证方式 |
|---|---|---|---|
| 用户清除站点数据且未导出 | 记录丢失 | PRD 已接受；COPY-01 / COPY-17 常驻提示定期导出 | AC-09、AC-11 人工核对文案 |
| 两个标签页同时写入 | 后写覆盖先写的新增 | D3 写前重读；残余窗口为同一毫秒并发，手工操作下可忽略 | E2E AC-09（双页面） |
| 课程目录将来删除某课次 | 历史中该记录标题缺失 | 读取不按目录过滤，只显示「第 n 课」；新增与导入仍按当前目录校验 | 单测：目录外课次的存储记录仍被解析 |
| 静态导出水合不一致（日期） | 控制台告警、默认日期为构建日 | D6 客户端计算 | E2E 运行于 `out/`：断言默认日期为本机今天、控制台无 hydration 报错 |
| 删除确认弹窗（`role=alertdialog`）打开时滚轮 / 键盘翻动背后页面 | 取消后「删除」按钮可能不在视口内（AC-07、NFR-03） | D7：E2E 先验证，失败则修改 `page-scroll.tsx` 两处选择器 | E2E AC-07 |
| 存储中出现单条非法记录 | 若写回时丢弃会静默删除 | D10 原样保留 | 单测 + E2E AC-08 |
| 导入大文件卡顿 | 页面短暂无响应 | 1 MB 上限，读取前检查 `file.size` | AC-14 ③ |
| E2E 的 `build:static` 刷新 `apps/home/.next/` 构建状态（`apps/home/README.md` 静态预览分发段已说明） | 正在运行的 `pnpm start` / `pnpm dev` 中 Home 开发服务器可能需要重启 | 实施时先验证 Next.js 16 开发服务器是否使用独立目录；若受影响，在验收记录与 README 中注明「运行 E2E 前停止 Home 开发服务器」 | T6 实测 |
| E2E 只在本地运行（用户决定不加入 CI） | 后续修改打卡组件若未手动运行 E2E，回归问题可能漏检 | README 写明运行命令；需要时再按 AGENTS.md 的 CI 变更要求接入 | — |

## 4. 兼容性考量

- 新增存储键，不读取、不迁移任何已有数据；「课前任务清单」键与行为不变。
- 存储与备份格式带 `version: 1`；将来变更格式时按版本做读取兼容，本次不预建迁移逻辑。
- 依赖的浏览器能力：`localStorage`、`Blob` / `URL.createObjectURL`、`File.text()`、`<input type="date">`，现代浏览器均支持；`navigator.storage.persist` 可选（NFR-06）。

## 5. 任务分解

| 任务 | 关联模块/决策 | 变更文件（新增/修改/删除） | 前置依赖 | 交付物与验收条件 |
|---|---|---|---|---|
| T1 规则模块 | 2.3.1、D1、D2 | 新增 `apps/home/src/lib/checkin.ts` | 无 | 导出 2.1.3 中的签名，文件内无任何 `import`（D9）；`pnpm typecheck -F home` 通过 |
| T2 规则单测 | T1、D5 | 新增 `apps/home/tests/checkin.test.mjs` | T1 | 覆盖：BR-01~03 各分支与 02-30 非法日期；BR-04 同键判定；BR-08 损坏 / 单条非法；BR-10 序列化往返；BR-11 非 JSON / 错误信封 / 未知版本 / 单条无效；BR-12 合并计数（AC-13 数据）；FR-03 排序；目录外课次读取保留；D10 非法条目经 `serialize` 后仍在；课次集合用测试内自定义集合。`pnpm test -F home` 通过 |
| T3 打卡组件 | 2.3.2、D3、D4、D6、D7 | 新增 `apps/home/src/components/learning-checkin.tsx`、`learning-checkin.module.css` | T1 | 实现 FR-01~08；课次集合由组件计算并传入（D9）；`pnpm lint -F home` 零 warning |
| T4 页面接入 | 2.3.3、CR-01 | 修改 `apps/home/src/app/learning/page.tsx` | T3 | `#checkin` 章节出现在圆点导航；练习卡片链接可跳转 |
| T5 E2E 基础设施 | D5、D8、2.5 | 修改 `apps/home/package.json`（`@playwright/test` 1.64.1、`test:e2e` 脚本）、`pnpm-lock.yaml`（由 `pnpm install` 更新 importer）；新增 `apps/home/playwright.config.ts`、`apps/home/tests/e2e/static-server.mjs` | 无 | `pnpm install --frozen-lockfile` 在更新后可通过；`pnpm test:e2e -F home` 能完成静态构建并访问 `/learning/` |
| T6 E2E 用例 | 2.5 映射表、D7 | 新增 `apps/home/tests/e2e/checkin.spec.ts`；条件修改 `apps/home/src/components/page-scroll.tsx` | T4、T5 | AC-01~14 与 NFR-06 用例全部通过；AC-07 不翻屏断言若首次失败，补 `[role='alertdialog']` 后通过，并在验收记录写明 |
| T7 文档同步 | AGENTS.md 维护约定 | 修改 `apps/home/README.md` | T4、T5 | 说明打卡功能、存储键、备份方式与 `pnpm test:e2e -F home` |
| T8 验收记录 | PRD AC-01~14、NFR | 新增 `mai-specs/970-learning-checkin/` 下的验收记录 | T1~T7 | 记录 `pnpm lint / typecheck / test / build / test:e2e -F home` 的实际结果与 E2E 截图位置；人工确认项（对比度、视觉、演示）单独列出；未执行项如实标注 |

不修改 `.github/workflows/compass.yml` 与 `turbo.json`：用户决定 Home E2E 暂不接入 CI；`HOME_TEST_PORT` 使用默认值时无需加入 turbo `passThroughEnv`。
