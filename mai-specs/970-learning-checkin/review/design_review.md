# 学习打卡工具 方案评审

> Feature：970 | 评审对象：[技术方案](../design/TECH_DESIGN.md)（草案，2026-11-25 版） | 需求来源：[PRD](../spec/PRD.md)（已确认） | 代码基线：`feat/learning-checkin` @ `588ee4f` | 评审日期：2026-11-26

[返回需求简报](../BRIEF.md)

## 总体结论：有条件通过 → 复核后通过（2026-11-26）

方案范围与 PRD 一致，规模符合 MVP：纯前端、无新服务、复用了现有订阅模式、课程目录和 UI 组件，减法检查也做过。AC 到任务、再到测试的对应关系完整。

有两项 P1 需要先修订方案或在实现中按指定方式处理，否则会在 T1/T2 或 T3 阶段直接返工：

1. 规则模块引用 `course-map.ts` 的方式，与 Home 现有的 `node --test` 直接导入 `.ts` 的方式不兼容（P1-1）。
2. 方案称删除确认弹窗「不触发翻屏」，与 `page-scroll.tsx` 的实际选择器不符（P1-2）。

两项修正都很小，不改变架构，也不影响已确认的需求。

## 关键发现

### P1-1：`lib/checkin.ts` 导入课程目录，规则单测无法运行或类型检查失败

- **证据**：
  - Home 单测用 Node 直接导入 TS 源码，例如 `tests/course-map.test.mjs:8` 的 `import … from "../src/lib/course-map.ts"`。
  - 现有被单测的模块（`course-map.ts`、`screen-scroll.ts`、`business-schema.ts`、`content.ts`）都没有相对导入。
  - 方案片段 A 在 `checkin.ts` 内用 `lessonOptions` 构造 `lessonNumbers`，2.1.3 的 `lessonOptions` 也「来自 courseChapters」，即 `checkin.ts` 需要导入 `./course-map`。
- **触发与影响**：
  - 写成 `from "./course-map"`：Node ESM 不补扩展名，`pnpm test -F home` 报 `ERR_MODULE_NOT_FOUND`。
  - 写成 `from "./course-map.ts"`：`apps/home/tsconfig.json` 没有 `allowImportingTsExtensions`，`pnpm typecheck -F home` 报 TS5097。
  - 开启该编译选项需修改 Home 的 `tsconfig.json`。`apps/web` 已开启并使用 `./x.ts` 写法，属于本仓库可行的先例（复评更正）。
- **方案内还有一处不一致**：2.1.2 时序图写的是 `validateDraft(draft, today, lessons)`，2.1.3 签名却是 `validateDraft(d, today)`。
- **最小修正**：`checkin.ts` 不导入任何模块。
  - 课次集合作为参数传入：`validateDraft(d, today, lessons: ReadonlySet<number>)`、`parseBackup(text, today, lessons)`。
  - `lessonOptions` 改由组件从 `course-map.ts` 计算。组件走 Next 打包，不受此限制。
  - 单测传入固定集合，也能更直接地测「目录外课次」。

### P1-2：删除确认弹窗（`role="alertdialog"`）没有被翻屏逻辑排除

- **证据**：
  - `apps/home/src/components/page-scroll.tsx:14` 的 `nativeSelector` 只包含 `[role='dialog']`。
  - 同文件约第 172 行，键盘翻屏只检查 `[role='dialog'][data-state='open']`。
  - Radix `AlertDialog.Content` 的角色是 `alertdialog`。方案 1.1 和 D7 中「`role=alertdialog` 不触发翻屏、无需改动翻屏逻辑」的说法与代码不符。
- **触发与影响**：
  - 弹窗打开时，在遮罩或弹窗正文上滚动滚轮，或焦点位于非按钮元素时按方向键、空格，背后的页面可能翻到下一屏。
  - 「取消」后焦点虽然回到删除按钮，但这时删除按钮可能已经不在视口中。这会影响 AC-07 与 NFR-03。
  - 未实测：Radix 自带的滚动锁可能挡住部分滚轮事件，但无法覆盖键盘路径。
- **最小修正（二选一，推荐 a）**：
  - a. 在 `page-scroll.tsx` 的两个选择器中补上 `[role='alertdialog']`。这是两处一行改动，并在 1.2 文件表中登记为「修改」。
  - b. 不改翻屏逻辑，在 E2E 的 AC-07 中加入「弹窗打开时按 PageDown 或滚动，`scrollY` 不变」；如果失败，再按 a 处理。
  - 两种做法都需要在 AC-07 的 E2E 中加上这条断言。

### P2-1：已存储的单条非法记录会在下次写入时被静默删除

- **证据**：
  - 2.3.1 中 `parseStore` 跳过非法条目，只返回合法记录。
  - 片段 C 中 `mutate` 以 `serialize(result.next)` 整体覆盖写回。
  - PRD BR-08 规定的是「跳过该条**展示**」。
- **触发**：存储里出现单条字段不合法的记录，例如手工改过，或将来格式变化。之后任意一次打卡、删除或导入，都会把这条记录从存储中抹掉。
- **影响**：触发概率低，但属于无提示的数据丢失，也和 BR-08「不覆盖原数据」的意图相反。
- **建议**：`parseStore` 同时返回原样保留的非法条目（`skipped: unknown[]`），写入时原样附回；单测加一条「写入后非法条目仍在」的断言。成本约 5 行。如果判定可以接受，请在方案风险表中写明。

### P2-2：「保存中…」状态实际不可见

- **证据**：片段 C 的审查问题 1 已自述这一点：localStorage 是同步写入，`submitting` 锁在同一个事件循环内释放。
- **结论**：防重复依靠同步写入加上 BR-04，AC-05 可以满足。COPY-07 的「保存中显示并禁用」在这里只是为了遵循文案规定，用户几乎看不到。
- **建议**：保留 ref 锁；`saving` 显示状态可以保留，以符合 PRD UI 规定，但 E2E 不要断言能看到「保存中…」。在方案中写明这一点即可，无需改动 PRD。

### P2-3：E2E 的静态构建应显式固定 `basePath`

- **证据**：`apps/home/next.config.ts` 中 `basePath` 读取 `NEXT_PUBLIC_HOME_BASE_PATH`，线上 Pages 工作流会设置它。目前根目录的 `.env` 和 `.env.example` 都没有这个变量。
- **触发**：如果终端里设置了这个变量，或者绕过 turbo 直接运行 `pnpm -F home test:e2e`，`out/` 会带上路径前缀，`/learning/` 返回 404，`webServer` 会一直等到超时。
- **建议**：在 `webServer.env` 中把 `NEXT_PUBLIC_HOME_BASE_PATH` 显式设为空，或者在 `command` 中清除它。

### P2-4：风险表的验证方式与 2.5 不一致

- **证据**：第 3 节「两个标签页同时写入」的验证方式写的是「AC-09 人工双标签页」，「静态导出水合不一致」写的是「人工打开检查」。但 2.5 已经安排了对应的 E2E（AC-09 双页面，D8 在 `out/` 上运行）。
- **建议**：改为对应的 E2E 用例；对水合问题，可以在 E2E 中监听 `console` 的 hydration 报错并断言没有出现。

## 已核实、保持现状

| 事项 | 核实结果 |
|---|---|
| 复用 `ReadinessChecklist` 的订阅模式 | `learning-tools.tsx:101-140` 使用 `storage` 事件订阅，写入只发生在用户点击时；AC-10 中「清单键未被写入」的断言可以成立 |
| Playwright 版本与入口 | `apps/web/package.json:42` 中为 `@playwright/test` 1.64.1；`turbo.json:134` 的 `test:e2e` 为 `cache: false`，无依赖链；根入口 `scripts/tasks.mjs` 会为它加载 `.env`，与 Home 无冲突 |
| `HOME_TEST_PORT` 不加入 `passThroughEnv` | 使用默认端口 8111 可以正常工作；只有自定义端口时才需要登记，方案已写明 |
| `tsconfig` / ESLint 覆盖 E2E 文件 | `tsconfig.json` 的 include 包含 `**/*.ts`，`playwright.config.ts` 和 `tests/e2e/*.ts` 会参与 typecheck 与 lint；声明 `@playwright/test` 后类型可以解析，`node --test tests/*.test.mjs` 不会误收 `.spec.ts` |
| `.next` 刷新风险 | `apps/home/README.md:97` 已说明这一点；`apps/home/turbo.json` 的输出排除了 `.next/dev/**`，说明开发服务器使用独立子目录，实际影响可能很小。保留 T6 实测即可 |
| D1–D4、D6、D8 | 都由 PRD 的规则或静态部署形态直接支撑，没有过度设计 |
| 不接入 CI | 用户决定；风险已登记 |

## 必须补齐 / 可延后

| 类别 | 事项 |
|---|---|
| 实施前或实施中必须落实 | P1-1：`checkin.ts` 不导入其他模块，改为参数注入课次集合，并同步修改签名与时序图。P1-2：在 `page-scroll.tsx` 中补上 `alertdialog`（或先由 E2E 验证），并在 AC-07 用例中加入不翻屏断言 |
| 建议随本次完成（成本低） | P2-1：保留非法条目；P2-3：`basePath` 置空；P2-4：修正风险表 |
| 写明即可 | P2-2：「保存中…」不可见的取舍 |
| 无需删减 | 方案中未发现可删的部分 |

## 结论条件与负责人

- **条件**：P1-1 与 P1-2 写入技术方案，或由负责人确认在实现中按上述方式处理。
- **验证**：`pnpm typecheck -F home`、`pnpm test -F home` 通过，并且 AC-07 的 E2E 包含不翻屏断言。
- **待决负责人**：austin。负责人需要确认三件事：
  - P1-2 选择 a 还是 b；
  - P2-1 采用还是接受风险；
  - 是否先修订方案再实现。

## 负责人决定与复核（2026-11-26）

| 事项 | 决定 | 方案落点 |
|---|---|---|
| P1-1 | 参数传入课次集合（不改 tsconfig） | D9；2.1.3 签名；片段 A；T1、T2、T3 |
| P1-2 | 选 b：先由 E2E 验证，失败再改 `page-scroll.tsx` | D7；1.1；文件表「条件修改」；AC-07 映射；风险表；T6 |
| P2-1 | 采纳：非法条目原样写回 | D10；`parseStore` 返回 `kept`；片段 C；AC-08 映射；T2 |
| P2-2 | 采纳：写明「保存中…」一闪而过，E2E 不断言 | 2.3.2 提交行；AC-05 映射 |
| P2-3 | 采纳：`webServer.env` 置空 `NEXT_PUBLIC_HOME_BASE_PATH` | 2.5 配置 |
| P2-4 | 采纳：风险表改为 E2E 验证，增加 hydration 报错断言 | 第 3 节；2.5 |

复核结论：上述修订已写入技术方案，结论条件已落实，评审结论更新为**通过**。P1-2 的实际行为待 T6 的 E2E 结果确认。
