# 970: 学习打卡工具

| 项 | 值 |
|---|---|
| Phase | done |
| Profile | standard |
| 优先级 | P1 |
| 负责人 | austin |
| 目标日期 | 待填 |
| 涉及子系统 | apps/home |

## 一句话描述

在 Home App 中记录所学课次、学习日期与一句学习收获，并查看刷新后仍保留的打卡历史。

## 背景

《企业级Agent工程架构实战营》课前练习要求用一个最小 Feature 走通 SDD 的需求、设计、实现与验收；学员目前没有记录每课学习收获的地方。

## 关键决策

- 2026-11-25 存储方案（PRD Q5）：浏览器本地存储 + 手动导出 / 导入备份。依据：Home 线上为 GitHub Pages 静态站点、无服务端与登录；仅存浏览器会因清缓存丢失。详见 [PRD 待确认事项](spec/PRD.md#待确认事项)。
- 2026-11-25 PRD 评审：位置为 `/learning#checkin`；课次从课程目录选择（第 11–43 课，不加「其他」）；「课次 + 日期」唯一；只支持删除单条；收获上限 120 字。

## 上下文索引

- [素材索引](context/_INDEX.md)

## 阶段产物

| 阶段 | 产物 | 状态 | 说明 |
|---|---|---|---|
| 需求 | [PRD](spec/PRD.md) | 已评审确认（2026-11-25） | 需求与 AC 的有效维护源；Q1–Q5 已确认 |
| 设计 | [技术方案](design/TECH_DESIGN.md) | 已按评审修订（2026-11-26） | 纯前端：`lib/checkin.ts` 规则模块 + `LearningCheckin` 组件 + `/learning#checkin`；D5 已确认：规则层 `node --test` + 页面层 Playwright E2E，不接入 CI；HTML 审阅版未生成：项目渲染器依赖的 `.agents/skills/my-design-to-html/` 未安装 |
| 方案评审 | [方案评审](review/design_review.md) | 复核通过（2026-11-26） | P1-1 参数传入课次集合（D9）；P1-2 选 b，E2E 先验证弹窗是否翻屏；P2 四项全部采纳（含 D10 非法条目保留） |
| 实现与验收 | [实施与验收记录](IMPLEMENTATION.md)、[相关 Prompt](PROMPTS.md) | 验收通过（2026-11-27） | T1–T8 完成；lint / typecheck / test（49）/ build / E2E（14）通过；负责人浏览器实测与本人演示完成；对比度测量经负责人决定跳过 |
| 代码评审 | [代码评审](review/code_review.md) | 通过，P2-1~3 已修复复核（2026-11-27） | 无 P0 / P1；已提交 `483b476` |
