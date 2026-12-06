# 安装与发布：GameKit v4.13

GitHub 为正式入口。打开仓库的 `.claude/skills/pure-code-3d-game/CURRENT.json`，确认版本与 SHA-256，再从对应固定提交下载完整技能目录。不要只复制一份 SKILL.md，脚本、样例、索引和引用采用相对路径。

- Codex：复制完整的 `pure-code-3d-game/` 到目标项目的 `.agents/skills/`（或个人技能目录）。重新扫描技能，确认名称 `pure-code-3d-game` 被识别，再显式调用 `$pure-code-3d-game`。网页 ChatGPT 普通对话不会因仓库更新自动安装技能。
- 已从 `.claude/skills/` 加载此技能的宿主可继续沿用仓库原路径；不要在同一个宿主同时挂载两个版本。
- 离线：校验 `bundle.json` 的 SHA-256，再按 manifest 的路径解包 `files`。离线目录需同时保存 CURRENT 和 MANIFEST，用于选择对应版本与核验。仓库下载无需自行解包便是完整技能。

最小核验：

```sh
node tools/module-router.mjs procedural-hardware procedural-shaders
node --test tests/*.mjs
node tools/shader-lab.mjs build ./shader-lab.html
```

真实画面检查见 [程序化材质](procedural-shaders.md)。本次提供可执行工程切片，不是发布项目游戏。单元测试、Chromium 软件渲染、Codex 扫描与独立美术、真实 iPhone、性能签收是不同的证据。


仅需一次实际试玩入口：复制可玩切片，按 [Web 交付门禁](web-delivery-gate.md) 执行；移植项目选 hybrid，不移除授权资产。

用 [能力清单](capability-status.md) 区分已跑样例与资料；真机帧时间入口见 [设备证据](device-frame-evidence.md)。
