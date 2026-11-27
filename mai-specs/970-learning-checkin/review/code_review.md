# 学习打卡工具 代码评审

> Feature：970 | 依据：[PRD](../spec/PRD.md)（BR-01~12、NFR-01~07、AC-01~14）、[技术方案](../design/TECH_DESIGN.md)（D1–D10）、[方案评审](design_review.md)、[实施记录](../IMPLEMENTATION.md) | 评审日期：2026-11-27

[返回需求简报](../BRIEF.md)

## 1. 总体结论

**建议合并。** 没有 P0 和 P1，只有 3 条 P2 建议，修不修都不阻断合并。

> 复核（2026-11-27）：负责人要求修复 P2-1~3，已全部修复并复验通过，详见第 6 节。

核心规则都已正确实现，并有测试证据：

- 校验、唯一键和排序；
- 损坏数据不覆盖，写回时保留非法条目（D10）；
- 写入失败时页面不变；
- 导入校验与「只增不删」合并；
- 跨标签页同步；
- 用纯文本展示收获；
- 静态导出下没有 hydration 报错。

实现与已复核的方案一致，偏差都已在实施记录第 3 节说明，理由成立。

## 2. 范围与证据

| 项 | 内容 |
|---|---|
| 比较基线 | `feat/learning-checkin` @ `588ee4f`（HEAD），工作区未提交改动；没有 staged 改动 |
| 审查文件 | `apps/home/src/lib/checkin.ts`（sha1 `c7e92ff9e4ef`）、`src/components/learning-checkin.tsx`（`f9fc9df83d8d`）、`learning-checkin.module.css`（`7ce2d546b3ab`）、`src/app/learning/page.tsx`、`tests/checkin.test.mjs`、`tests/e2e/checkin.spec.ts`（`d9031fd507eb`）、`tests/e2e/static-server.mjs`、`playwright.config.ts`、`package.json`、`README.md`、`pnpm-lock.yaml` |
| 范围外 | `.gitignore`、`.my-ai-infra.json`（my-ai-infra 受管区块，属于前序清单项）、`AGENTS.md` / `CLAUDE.md`（指向 gitignored 副本，待负责人决定）；`mai-specs/ROADMAP.md` 只新增 970 一行 |
| 关联代码 | `src/components/page-scroll.tsx`（翻屏守卫，未修改）、`src/lib/course-map.ts`（课次来源，未修改） |

### 本次实际执行

| 命令 / 动作 | 结果 |
|---|---|
| `pnpm lint -F home` | 退出码 0 |
| `pnpm typecheck -F home` | 退出码 0 |
| `pnpm test -F home` | 48 / 48 通过 |
| 浏览器探针（临时脚本放在会话 scratchpad，不入库；用 `static-server.mjs` 在 8119 端口提供当前 `out/`。`out/` 晚于组件修改时间生成） | 见 P2-1、P2-2 |

E2E 14 / 14 的结果引用实施记录，本次没有重跑：受审源码在那之后没有改动，指纹见上表。

### AC 与实现对应

| AC | 实现位置 | 测试 | 评审判断 |
|---|---|---|---|
| AC-01、NFR-06 | `learning-checkin.tsx` `submit`、`requestPersist` | E2E AC-01 | 符合 |
| AC-02 | `sortRecords`；`useSyncExternalStore` 读取 | E2E AC-02、单测 | 符合 |
| AC-03 | `validateDraft`；`aria-invalid` / `aria-describedby`；首个错误字段获得焦点 | E2E AC-03、单测 | 符合 |
| AC-04 | `mutate` 内的重复检查（写前重读） | E2E AC-04 | 符合 |
| AC-05 | `submitting` ref，以及 600 ms 内收获为空时忽略 | E2E AC-05 | 真实用户路径符合；测试断言偏弱，见 P2-1 |
| AC-06 | `mutate` 捕获 `setItem` 异常 | E2E AC-06 | 符合 |
| AC-07 | `DeleteRecord`（Radix AlertDialog）；`onCloseAutoFocus` | E2E AC-07 | 符合。翻屏没有被触发，依据是 Radix RemoveScroll 会先对 wheel 事件 `preventDefault`，而 `page-scroll` 会跳过 `defaultPrevented` 的事件；PageDown 的焦点目标是按钮，同样被跳过 |
| AC-08 | `parseStore` 的 `ok:false`，加上 `locked`；`kept` 写回 | E2E AC-08、单测 | 符合；边界问题见 P2-2 |
| AC-09 | `storage` 与自定义事件订阅 | E2E AC-09 | 符合 |
| AC-10、NFR-03~05 | CSS 44 px 控件、≤720 px 单列；React 文本节点渲染 | E2E AC-10 | 符合；对比度没有测量（见第 4 节） |
| AC-11 | `exportBackup`、`serialize`、`backupFileName` | E2E AC-11、单测 | 符合 |
| AC-12~14 | `importBackup`、`parseBackup`、`mergeRecords`，先检查 1 MB 上限 | E2E AC-12~14、单测 | 符合 |
| NFR-01 | 没有新增运行时依赖；`@playwright/test` 只是 devDependency（方案 D5，已获负责人同意）；没有读写 `compass-home-readiness-v1` | E2E AC-10 | 符合 |
| NFR-07 | 全部本地完成；E2E 跑在静态导出上 | E2E 全部 | 符合 |

## 3. 关键发现

### P2-1 AC-05 的 E2E 断言弱于验收条件，同步三连击这一段测到的行为与 AC 不一致

- **位置**：`apps/home/tests/e2e/checkin.spec.ts:165-171`；行为来自 `apps/home/src/components/learning-checkin.tsx:156`、`:181-182`。
- **触发条件**：在同一个任务里用 `button.click()` 连续调用三次。React 在三次调用之间不会重新渲染，所以第 2、3 次提交读到的 `note` 仍是旧值「连点」。600 ms 守卫只在收获为空时生效，因此它们不会被拦下，而是走进重复检查，状态区显示 COPY-10「第 15 课在 … 已经打过卡」。
- **证据（已复现）**：探针 P1 的同步三连击结果是 `status: 第 15 课在 2026-11-27 已经打过卡…`；探针 P1b 用真实鼠标 `dblclick()`，结果是 `status: 已打卡：第 16 课 · 2026-11-27`，「请填写」出现 0 次。
- **影响**：真实用户的每次点击或回车都是独立事件，React 会在两次事件之间刷新状态，所以真实使用符合 AC-05「只保存一次、不出现其他提示」。问题在测试：
  - 这条 E2E 只断言没有出现「请填写」，没有断言状态区仍然显示成功文案；
  - 它测的同步三连击是真实用户不会产生的路径，而且这条路径上出现了 COPY-10，与 AC 不一致。
  - 测试通过，不能证明「不出现其他提示」。
- **是否阻断**：否。
- **最小修复**：
  - 把同步三连击改成 `dblclick()`，或者连续三次 `click()`（每次都是独立事件）；
  - 在点击段和回车段之后都补一条断言：`await expect(statusArea(page)).toHaveText(\`已打卡：第 15 课 · ${today}\`)`（回车段为第 16 课）。
  - 不需要改组件。
- **复验**：`pnpm test:e2e -F home`。

### P2-2 存储中同键重复的条目会在删除后「复活」

- **位置**：`apps/home/src/lib/checkin.ts:109-113`（同键的第二条放进 `kept`）；`learning-checkin.tsx:190-195`（`remove` 只过滤 `records`，`kept` 原样写回）。
- **触发条件**：存储里有两条「课次 + 日期」相同的合法记录。删除页面上显示的那条以后，`kept` 里的另一条在下次读取时变成合法记录，重新出现。
- **证据（已复现）**：探针 P2 预置两条 `15@2026-11-20`（「第一份」「第二份」）。删除前只显示「第一份」，确认删除后历史仍有 1 条，变成「第二份」。
- **影响**：本应用的写入路径（新增要做重复检查，导入要做 `mergeRecords` 去重）都不会产生同键重复。只有手动编辑存储，或者别的程序写入时才会出现，概率很低。后果是用户删除一次后看到「没删掉」，数据不会丢失。D10 规定原样保留非法条目，这是它在同键场景下的副作用。
- **是否阻断**：否。
- **最小修复**（二选一）：
  - 在 `remove` 写回前，从 `kept` 中一并过滤掉同键的合法条目；
  - 或者 `parseStore` 不把同键的合法条目放进 `kept`，读取时直接去重（这会改变 D10 的语义，需要同步更新方案）。
  - 推荐第一种，并补一条单测。
- **复验**：`pnpm test -F home`。

### P2-3 README 中 `src/app/learning/` 仍写「五屏叙事」

- **位置**：`apps/home/README.md:47`。
- **问题**：同一文件第 38 行已经改成「六屏学习指南」，第 47 行没有同步。
- **最小修复**：把第 47 行的「五屏叙事」改为「六屏叙事」。
- **复验**：`pnpm exec prettier --check apps/home/README.md`。

## 4. 待验证事项

| 项 | 状态 | 完成条件 |
|---|---|---|
| 文字对比度 ≥ 4.5:1（NFR-03） | 未测量。代码只使用已有颜色变量 | 用浏览器工具检查正文、计数、错误与禁用态文字 |
| 本人演示 | 待负责人完成 | 课前练习要求 |
| P2-1 修复后的 E2E | 已执行：14 / 14 通过（见第 6 节） | 已完成 |

不阻断合并：`sortRecords` 在同一天内按 `createdAt` 的字符串顺序排列。本应用写入的时间统一是 `toISOString()`，所以顺序正确。如果导入文件里的时间带时区偏移（例如 `+08:00`），同一天内的先后可能不准确，只影响显示顺序。目前没有出现这种格式的来源，先保持现状。

## 5. 提交提示

- 本 Feature 的提交范围是：`apps/home` 下列出的文件、`pnpm-lock.yaml`、`mai-specs/970-learning-checkin/` 和 `mai-specs/ROADMAP.md`。
- `.gitignore` 和 `.my-ai-infra.json` 是前序清单项的 my-ai-infra 改动，建议单独提交。
- `AGENTS.md` 和 `CLAUDE.md` 不提交，等负责人决定。
- `work/970-playwright/` 已被忽略，不会入库。

## 6. 修复复核（2026-11-27）

| 发现 | 修复 | 复验 | 状态 |
|---|---|---|---|
| P2-1 | `tests/e2e/checkin.spec.ts` AC-05：同步三连击改为真实鼠标三连击 `click({ clickCount: 3 })`；点击段和回车段都补充断言，确认状态区显示「已打卡：…」 | `pnpm test:e2e -F home` 14 / 14 通过 | 已关闭 |
| P2-2 | `lib/checkin.ts` 新增 `dropKept(kept, key)`；`mutate` 支持可选 `drop`，`remove` 删除时一并移除 `kept` 中同键的合法条目；非法条目仍原样保留（D10 不变） | 新增单测 `dropKept …`，`pnpm test -F home` 49 / 49 通过；浏览器探针 P2 删除后历史为空 | 已关闭 |
| P2-3 | `apps/home/README.md:47` 改为「六屏叙事」 | Prettier 检查通过 | 已关闭 |

同时执行了 `pnpm lint -F home`、`pnpm typecheck -F home` 和 `pnpm build -F home`，退出码均为 0。build 恢复了服务端模式的 `.next`，8101 的 `/learning` 返回 200。
