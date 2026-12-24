# 任务清单与多代理领地认领表

> 本文件依据 [AGENTS.md](../AGENTS.md) 维护。任何代理认领任务前需在此标注 `[进行中：agy]` 或 `[进行中：codex]`，完成后改为 `[完成]`。

---

## M0：立项与协作规范
- [x] 项目规划文档归档至 [README.md](../README.md) `[完成]`
- [x] 多代理协作约定与基线确认 [AGENTS.md](../AGENTS.md) `[完成]`
- [x] 计价基准确认为神圣石、主服确认为国服 1.0.1 正式版 `[完成]`

## M1：前期调研与数据管线准备
- [x] 拆解参考 App（POE2做装仙人 1.0.23）的功能设计、数据结构与算法思路 -> `docs/reference-app-analysis.md` `[完成]`
- [x] 整理 POE2 1.0.1 正式版稀有装备做装机制与数学模型 -> `docs/poe2-1.0.1-crafting-mechanics.md` `[完成]`
- [x] 调研官方排行榜、巴哈姆特/NGA 等社区及国服/国际服物价与数据源 -> `docs/data-and-community-sources.md` `[完成]`
- [x] 整理热门实战做装案例（逐步点击效果与失败补救） -> `docs/crafting-case-studies.md` `[完成]`
- [ ] 恢复/搭建 poe2db 中文站与 repoe-fork 数据抓取脚本（`tools/`） `[待认领]`
- [ ] 产出 `data/1.0.1/` 清洗后的基底、词缀、权重、通货、预兆、精髓结构化 JSON `[待认领]`

## M2：核心引擎（`packages/engine` & `packages/parser`）
- [ ] 游戏内 Ctrl+C / Ctrl+Alt+C 物品文本解析器（`packages/parser`） `[待认领]`
- [ ] 物品状态模型与词缀池过滤规则（ilvl、同组互斥、锁词、深渊、符文绑定） `[待认领]`
- [ ] 通货/预兆/精髓/亵渎单步模拟与命中概率计算 `[待认领]`
- [ ] 动态规划期望成本与失败补救路线规划（含精确计算 vs 蒙特卡洛对拍 Vitest） `[待认领]`
- [x] 搭建可交互模拟做装系统与精确/蒙特卡洛对拍测试（`packages/engine`） `[完成]`

## M3：路线模板与 BD 参考库
- [ ] 常见部位毕业/过渡词缀模板（基于官方排行榜/poe2.ninja/社区攻略） `[待认领]`
- [ ] 多路线方案对比与止损阈值模型 `[待认领]`

## M4：双服物价接入
- [ ] 国际服价格拉取（poe.ninja / poe2scout）与本地缓存 `[待认领]`
- [ ] 国服价格行情接入、缺价手工补神圣石单价与汇率换算 `[待认领]`

## M5：Windows 桌面端界面（`apps/desktop`）
- [ ] Electron + React + TypeScript 桌面壳与 `electron-builder` win-x64 打包配置 `[待认领]`
- [ ] 目标配置、物品粘贴/剪贴板监听、路线步骤与分支树可视化、物价看板 `[待认领]`

## M6：持续迭代
- [ ] 覆盖全部位与赛季数据快照自动化更新 `[待认领]`

---

## 当前进度与交接备注
- `main` 分支已通过 Codex 推送同步至 GitHub（`c156cb2`）。
- `agy/craft-sim` 分支已完成热门实战案例拆解（[crafting-case-studies.md](crafting-case-studies.md)）、`1.0.1` 预兆/通货联动规则补充（[poe2-1.0.1-crafting-mechanics.md](poe2-1.0.1-crafting-mechanics.md)），以及纯 TypeScript 模拟做装系统原型（`packages/engine/`，含 Vitest 25/25 通过）。
- 下一步建议：如确认可用，将 `agy/craft-sim` 合并入 `main` 并推送；随后进入 M1 数据管线（抓取 `poe2db.tw/cn` 与 `repoe-fork`，替换原型示范词缀池为真实 `data/1.0.1/` JSON）。
