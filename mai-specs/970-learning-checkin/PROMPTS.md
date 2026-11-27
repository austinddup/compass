# 学习打卡工具 相关 Prompt 记录

> Feature：970 | 用途：满足课前练习「保留相关 Prompt」的要求 | 工具：Claude Code + my-ai-infra SDD Skill

[返回需求简报](BRIEF.md)

按 SDD 阶段记录负责人发给 AI 的关键 Prompt（原文），以及 AI 调用的 Skill。纯确认、追问解释类对话省略。

| 阶段 | 负责人 Prompt（原文） | 调用的 Skill / 产物 |
|---|---|---|
| 理解需求 | 学习打卡feature的话，你帮我理解下，是在哪里打卡啊？ | 阅读 `apps/home/src/app/learning/page.tsx` 的课前练习卡片 |
| 理解需求 | 数据存在浏览器的 localStorage 里是谁定的？ | 说明练习原文「最小版本可保存在当前浏览器」 |
| 创建 Feature | 嗷嗷了解了，那这些feature都在做哪些内容呢？我们继续用SDD，编号是否会跟git冲突？ / 同意 | `my-create-feature` → `BRIEF.md`、`context/` |
| 需求 | 需求已经建完了是吧？这里有review点吗 / 下一步 | `my-create-prd` → `spec/PRD.md`（Q1–Q5 待确认） |
| 需求评审 | 存在浏览器不行吧，清缓存就没了 | 给出存储方案 A / B / C |
| 需求评审 | A / 其他都ok | PRD 定稿：浏览器存储 + 导出 / 导入备份 |
| 技术设计 | 开始技术设计 | `my-create-design` → `design/TECH_DESIGN.md` |
| 技术设计 | playwright可以用，直接做web端测试，可以做到全自动化吗 / 嗷嗷，Home暂时不用加 | 方案 D5、D8：Playwright E2E，不接入 CI |
| 方案评审 | 开始方案评审 | `my-review-design` → `review/design_review.md` |
| 方案评审 | 给我逐一解释，P1-1看不懂 / 引用ts的这种写法本身有什么问题吗？或者说会不会有不好的地方？lessons传进来的写法的优缺点？b，2.1-2.4同意 / 参数传入 | 方案修订：D9、D10、D7（选 b） |
| 实现与验收 | 开始实现 | `my-implement-code` → 代码、单测、E2E、[实施与验收记录](IMPLEMENTATION.md) |
| 人工验收 | 这一步有需要我review的内容吗 / 为啥课程选择是从11课开始的啊？之前的都没有吗 / 我测下来没啥问题 | 负责人浏览器实测确认，记录于实施记录第 5 节 |
| 代码评审 | ok，开始代码评审 / 修复P2-1~3 | `my-review-code` → [代码评审](review/code_review.md)；修复后复核关闭 |
