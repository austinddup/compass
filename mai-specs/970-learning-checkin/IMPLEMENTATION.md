# 学习打卡工具 实施与验收记录

> Feature：970 | 依据：[技术方案](design/TECH_DESIGN.md)（D1–D10）、[PRD](spec/PRD.md)（AC-01~14）、[方案评审](review/design_review.md) | 代码基线：`feat/learning-checkin` @ `588ee4f`（改动未提交） | 记录日期：2026-11-26

[返回需求简报](BRIEF.md)

## 1. 实现范围

| 任务 | 状态 | 实际变更 |
|---|---|---|
| T1 规则模块 | 完成 | 新增 `apps/home/src/lib/checkin.ts`：校验、唯一键、存储 / 备份解析、合并、排序、序列化；文件内无任何 `import`（D9） |
| T2 规则单测 | 完成 | 新增 `apps/home/tests/checkin.test.mjs`，12 条用例 |
| T3 打卡组件 | 完成 | 新增 `apps/home/src/components/learning-checkin.tsx`、`learning-checkin.module.css` |
| T4 页面接入 | 完成 | 修改 `apps/home/src/app/learning/page.tsx`：`#checkin` 章节（位于 `#ready` 之后，加入圆点导航）；课前练习卡片增加「前往学习打卡」链接 |
| T5 E2E 基础设施 | 完成 | 修改 `apps/home/package.json`（`@playwright/test` 1.64.1、`test:e2e`）与 `pnpm-lock.yaml`；新增 `apps/home/playwright.config.ts`、`apps/home/tests/e2e/static-server.mjs` |
| T6 E2E 用例 | 完成 | 新增 `apps/home/tests/e2e/checkin.spec.ts`，14 条用例；`page-scroll.tsx` **未修改**（见第 3 节 D7） |
| T7 文档同步 | 完成 | 修改 `apps/home/README.md`：运行命令、`/learning` 行、源码说明、测试说明 |
| T8 验收记录 | 完成 | 本文件；相关 Prompt 见 [PROMPTS.md](PROMPTS.md) |

未修改：`.github/workflows/compass.yml`、`turbo.json`（用户决定 Home E2E 不接入 CI）。

## 2. 验证结果（2026-11-26 本机实际执行）

环境：macOS（darwin 25.6），Node 24.12.0，pnpm 11.3.0，Playwright 1.64.1 + Chromium headless shell 1248。

| 命令 | 结果 |
|---|---|
| `pnpm lint -F home` | 通过（ESLint 零 warning） |
| `pnpm typecheck -F home` | 通过 |
| `pnpm test -F home` | 通过：49 / 49（含新增 `checkin.test.mjs` 13 条，代码评审修复后） |
| `pnpm build -F home` | 通过；`/learning` 为静态页（○） |
| `pnpm test:e2e -F home` | 通过：14 / 14（静态导出 `out/` + 8111 端口静态服务器） |
| `pnpm install --frozen-lockfile` | 通过（锁文件更新后） |
| `pnpm lint -F web` | 通过（锁文件中 `eslint-config-next` 的 peer 解析变体在 home / web 间互换，确认 Web 不受影响） |
| `pnpm exec prettier --check`（本次改动文件）、`git diff --check` | 通过 |

### AC 与证据

| AC | 自动化证据 | 结果 |
|---|---|---|
| AC-01 | E2E「AC-01 / NFR-06」：状态文案、历史 1 条、收获清空且聚焦、课次与日期保留、默认日期为本机今天 | 通过 |
| AC-02 | E2E「AC-02」：预置 3 条后刷新，顺序 11-25 / 11-24 / 11-23，「共 3 条」；单测 `sortRecords` | 通过 |
| AC-03 | E2E「AC-03」：四种非法输入的 COPY-04/05/06/15、`aria-invalid`、`aria-describedby` 关联、焦点到首个出错字段、无记录写入；单测 `validateDraft` | 通过 |
| AC-04 | E2E「AC-04」：COPY-10、条数不变、输入保留，改日期后成功 | 通过 |
| AC-05 | E2E「AC-05」：同一任务内连点三次、连按三次回车，各只新增 1 条，且不出现「请填写」错误 | 通过 |
| AC-06 | E2E「AC-06」：模拟 `setItem` 抛 `QuotaExceededError` → `role=alert` 显示 COPY-12、三个字段保留、历史不增加；恢复后重试成功 | 通过 |
| AC-07 | E2E「AC-07」：键盘打开确认 → Esc 取消，焦点回到该「删除」按钮；弹窗打开时滚轮与 PageDown 后 `scrollY` 不变；确认删除后「共 1 条」、焦点到历史标题、刷新后仍为 1 条 | 通过 |
| AC-08 | E2E「AC-08」：损坏数据显示 COPY-13，打卡 / 导入 / 导出禁用，存储原值不变；单条非法被跳过，新打卡后该条仍在存储中（D10）；单测 `parseStore` | 通过 |
| AC-09 | E2E「AC-09」：同一浏览器两个页面均显示 COPY-01，A 页打卡后 B 页无需刷新出现记录 | 通过 |
| AC-10 | E2E「AC-10」：390 px 无横向滚动；课次、日期、收获、打卡、导出、导入、删除高度均 ≥ 44 px；`<b>x</b>` 原样显示且无 `<b>` 元素；`compass-home-readiness-v1` 未写入；链接跳到 `#checkin` 且标题在视口内；lint / typecheck / test / build 见上表 | 通过 |
| AC-11 | E2E「AC-11」：下载文件名 `compass-checkin-{今天}.json`，内容含格式标识、版本、导出时间与 3 条记录；状态区「已导出 3 条打卡记录。」；0 条时按钮禁用 | 通过 |
| AC-12 | E2E「AC-12」：导出 → 新浏览器上下文（等同清除站点数据）→ 通过系统文件选择导入 → 「新增 3 条，跳过重复 0 条，无效 0 条」，刷新后仍在 | 通过 |
| AC-13 | E2E「AC-13」：「新增 1 条，跳过重复 2 条，无效 1 条」，第 15 课仍为收获 A；单测 `mergeRecords` | 通过 |
| AC-14 | E2E「AC-14」：非 JSON、其他结构 JSON、超过 1 MB 文件均显示 COPY-20 且存储不变；清空文件选择（等同取消）无提示无变化 | 通过 |
| NFR-06 | E2E「AC-01 / NFR-06」：两次成功保存只调用 1 次 `navigator.storage.persist()` | 通过 |
| NFR-07 / D6 | 全部 E2E 运行于静态导出站点；每条用例断言控制台无 hydration 报错 | 通过 |

截图（`work/` 不入库）：`work/970-playwright/checkin-AC-10*/checkin-390.png`、`checkin-1440.png`，已人工查看，桌面三列表单、窄屏单列，无溢出。

## 3. 与方案的差异与实施结论

| 项 | 说明 |
|---|---|
| D7 / 评审 P1-2（选 b） | E2E 实测：删除确认弹窗打开时滚轮与 PageDown 不会移动背后页面，`page-scroll.tsx` 无需修改，文件表中的「条件修改」未触发 |
| AC-05 连点处理（实现细节） | localStorage 同步写入，第二次点击到达时收获已清空，会出现「请填写一句学习收获。」。实现中在成功保存后 600 ms 内、且收获为空时静默忽略提交，正常的下一次打卡不受影响 |
| 「今天」的获取 | 方案片段 B 用 `useEffect + setState`；实现改为 `useSyncExternalStore(…, localToday, () => null)`，语义相同（静态 HTML 中为 null、浏览器中为本机日期），并避免 React 规则中的「effect 内 setState」告警 |
| 日期默认值 | 用 `date: null` 表示「沿用今天」，用户修改后保存用户的值，等价于方案「只在用户未填时给默认值」 |
| 删除后的焦点 | 确认删除后触发按钮随记录移除，焦点移到「打卡历史」标题（`onCloseAutoFocus`）；取消时由 Radix 还给「删除」按钮 |
| 本机 Chromium | 方案称「本机已有 Chromium」，实际本机只有 1228 版，与 1.64.1 不匹配；已执行 `playwright install --only-shell chromium` 下载 1248 版，README 已写明首次运行命令 |
| `.next` 刷新风险 | 实测：在 `pnpm start` 的 Home 开发服务器（8101）运行期间执行 E2E 与 `build`，8101 的 `/learning` 仍返回 200 并呈现新章节；开发服务器使用 `.next/dev/`，不受影响 |
| 删除时清理同键重复（代码评审 P2-2） | 存储中同键的第二条合法记录放在 `kept` 中，删除时由 `dropKept` 一并移除，避免被删记录「复活」；见 [代码评审](review/code_review.md) |

## 4. 未自动化 / 待人工确认

| 项 | 状态 |
|---|---|
| 文字对比度 ≥ 4.5:1 | 代码只使用既有颜色变量（`--foreground`、`--muted-foreground`、`--primary`、`--destructive`）；未用工具测量；负责人决定跳过（2026-11-27） |
| 整体视觉观感 | 负责人已在真实浏览器中实测，确认无问题（2026-11-27） |
| `persist()` 是否被浏览器实际批准 | 取决于浏览器策略，不验证 |
| 本人演示 | 负责人已完成（2026-11-27） |
| 真实浏览器中禁用网站数据（AC-06 人工步骤） | 已由 E2E 模拟写入异常覆盖，真实设置未手工操作 |

## 5. 负责人确认（2026-11-27）

负责人在真实浏览器中实测后回复「我测下来没啥问题」，以下实现阶段自定事项按现状确认：

| 项 | 结论 |
|---|---|
| 章节小标题、大标题、说明文字 | 保持现文案 |
| 「打卡」按钮样式 | 沿用 Home ghost 按钮规范，不改为实心 |
| 连点 600 ms 静默忽略、删除后焦点到历史标题 | 保持 |
| [PROMPTS.md](PROMPTS.md) 原话 | 可随代码提交 |
| 课次范围 | 保持第 11–43 课（ENUM-01 = Home 课程目录，目录从第四篇开始，不含第 1–10 课）；如需补前 10 课，另行修订 PRD ENUM-01 |
