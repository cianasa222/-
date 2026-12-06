# GameKit 历史发行记录（非开工指令）

## v4.6 ComputeKit Agent 自主算力调度

用户指定不部署独立网关、Cloudflare 计算调度或看门狗。按需加载 compute 模块；Agent 直接用自身已授权的 Colab CLI/MCP 或本地工具，在预算内选择最低成本的可用后端。优先一次性任务，集中执行后立即释放并核验；不跨工具调用、模型思考或用户等待保留付费 Runtime。无实际连接则继续可用研发；清理不明则停止该 Agent 新付费申请并报告手动回收，硬断线风险不能保证消除。KV 仅作既有技能分发。详见 references/compute-kit.md。

## v4.7 算法注册库与跨引擎组件

涉及成熟算法复用，按需加载 registry、motion、physics、vfx、engines 模块；ALGORITHMS.json 固定上游仓库提交和源码路径。优先现有兼容库/原生接口，不盲目迁移引擎。独立参考组件实现语义映射/局部四元数重定向、Verlet+XPBD 点链、固定时间步、种子化粒子及曲线。它们是基础组件，不是完整人物、布料、GPU 特效或 ECS；真实画面与设备必须独立验收。GPL 源只参考一般方法，保留第三方许可；严格纯代码不变。ComputeKit v4.6 Agent 直连策略保持不变。

## v4.8 轻量动画运行时与 Ozz

涉及骨骼动画采样、混合、FK、性能时加载 animation。默认纯 JS/TS 或现有引擎动画 API；按性能证据选择可选 Ozz C++/WASM 本地计算库，无服务器、无强制依赖、无迁移引擎。AnimationRuntime 提供生成式 clip、插值、掩码混合和层级矩阵参考实现；Ozz 固定源码/许可、适配边界及端到端基准见 references/animation-runtime.md。不得导入预制动画，生成缓存须可复算。Ozz 编译/绑定未实现，不冒充提速。GitHub 为正式版本源；KV 限额时标 KV_SYNC_PENDING，不阻塞发布、不查询 KV；恢复后单独校验同步。

## v4.9 OpenGame：玩法与自动化试玩
按需加载 gameplay、playtest、opengame；复用独立数学组件、引擎原生能力和真实规则。为实际玩法建立3–5项阻断不变量，种子及行为策略。工具覆盖3C、输入缓冲、相机阻尼、非人形步态、波次模拟、程序音效、开发期状态桥接与可选浏览器测试。禁止以测试替身冒充真实玩法或用 headless 代替真实 GPU/设备/视觉验收。OpenGame 仅固定上游参考，不导入素材、Mixamo、付费网关或 Studio，不限制引擎/单人；保留 Ozz 及 Agent 直连计算。GitHub 正式源，KV 待同步。详见 references/gameplay-and-feel.md、references/automated-playtest.md。

## v4.10 参数自主发现与视觉防退化（强制）
涉及可见画面、视觉质量、复现或发布，必须加载 visual-quality；用户提供目标和参考即可，Agent 自主建立参数来源/依赖账本、冻结黄金场景与独立 QA 计划、真实运行截图、客观分析、独立多模态审查、限预算修复与留出验证，最后执行不可绕过的门禁。禁止要求用户填专业参数、假装原版精确值、低质占位冒充成品、修改标准掩盖退化。未接入实际渲染/审查/目标设备一律标 PENDING，继续无依赖任务。tools/visual-quality.mjs 提供证据结构审计、坐标寻优、RGB MAE、门禁参考实现；不是完整 GPU/视觉模型运行器。现有 gamekit verify 和项目门禁继续有效。详见 references/visual-quality-engineering.md、references/v4.10-handoff.md。
