# Visual Quality Engineering / 参数自主求解与视觉防退化 (v4.10)

用户仅提供产品目标、参考、品质、平台和重大取舍；Agent 自主调研、分解参数、实现和验收，不向用户索取专业数值。适用 2D/3D、任意引擎。保持严格 code-only：参考图、原始资产、采样仅作为合法研究/QA 数据，不能进入纯代码运行时；授权 hybrid 必须另行声明。不得照搬第三方受限代码。

## 1. 参数发现与证据账本
按子系统建立依赖 DAG 和参数账本（id, kind, value, unit, source, method, bounds, depends, locked, validation, evidence, exactOriginal）。优先合法原始数据/格式解析、可授权的运行捕获及测量、固定版本源码/技术论文、物理/数学推导、对齐参考反求、最后明确估计。kind: extracted/measured/derived/fitted/estimated/unknown；unknown 用 null，不允许伪造原值。记录源码提交+路径、帧/设备、测量误差及有效范围。拟合不等于原版精确值。先求解单位、坐标系、相机、颜色空间、时间与依赖再求材质光照等；只锁定经过实证的值。无法取得时使用有界候选并标待验，不阻断不相关工作。维护参数缺口优先级、影响范围和下一实验。

## 2. 黄金场景和独立验收计划
先由 QA 独立冻结 plan：referenceRevision、baselineRevision、id、release、cases。case 包含 id、contextHash（构建配置、场景、相机、种子、时钟、输入、设备/视口、色彩空间及基准版本的规范化哈希）、metrics（id,direction:min/max,limit）。所有承诺场景：常用机位、近中远、动作连续帧、天气/时间、目标设备、HUD；抽样训练和未参与寻优的留出视角。原作复现可对齐参考做 mask/ROI、MAE、SSIM、LPIPS、IoU，原创用构图/轮廓/色彩、材质、层次、时序缺陷及认可的参考风格。阈值由真实重复测量噪声、参考质量和设备预算校准，不能全项目套固定分数。回归基准与绝对目标分别检查，旧基准差不能当成成品合格。计划冻结后严禁为候选改阈值、删场景、换参考或只取最好帧。改艺术目标必须单独记录并重验。

## 3. 实际捕获与视觉审查
复用 browser-playtest 和 renderer-visual-evidence；项目适配器实现固定输入/机位/帧、实际目标渲染器截图和可用深度、法线、材质、光照、阴影、运动向量通道。存原图、逐帧与渲染状态、构建哈希、设备/GPU/驱动、帧时间及 SHA256；没有 GPU/浏览器标 PENDING。Puppeteer/Playwright 截图不能自动证明真实 GPU。相同配置对齐后计算客观像素或感知指标（本模块仅实现 RGB MAE/maxError；SSIM/LPIPS/光流等由项目适配，未集成）。用不同上下文/Agent 审核真实图片而非开发者自评，隐藏开发者主观评价，输出分区域证据、严重性、可能根因、受影响模块、下一实验；检查整体艺术统一、空间关系、人物形体、动态表现、UI、可玩性。reviewer != developer 只是结构检查，必须由调用方核对审查实际执行及 artifact hashes。禁止截图造假、替身测试、把 LLM 分数当唯一标准。证据冲突或不可判定为 PENDING，不能自动签收。

## 4. 自主修复与有界优化
按影响和严重度定位：几何/坐标 -> 纹理采样/色彩空间 -> 材质/光照 -> 混合/后处理 -> 动画/相机/UI。建立单变量实验并保留原图，先定位公式/状态错误而非盲目调参。optimize 提供有界坐标搜索；evaluate 由实际渲染适配器返回 loss, feasible, evidence，约束功能、性能和物理合法性；锁定值不变。候选保留训练与留出证据；可采用项目自选 Optuna/CMA-ES 等，但不增加强制依赖。限制迭代、时间、算力，失败回滚到最后通过版本；保存负面实验、根因、修复、复现步骤和回归用例，后续 Agent 必须检索。禁止把低质量占位替换高质量实现，禁止通过降低画质预算或禁用功能通过门禁。

## 5. 质量门禁与项目接入
在 gamekit check/verify 之外增加独立阻断步骤：调用 auditParameters 与 visualGate，只有 EVIDENCE_PASS 且真实文件校验、独立审查与原有功能/发布门禁同时通过才可签收。FAIL 或 PENDING 不允许声称视觉完成；不能绕开。报告要求 planId, baselineRevision, referenceRevision, build, developer, reviewer, cases；case 要求 id, build, contextHash, capture, captureHash, reviewEvidence, synthetic:false, actualTarget:true, independentReview:true, defects, reviewPass, functionalPass, metrics；release 还需 realGpuVerified, deviceVerified, performancePass。运行器应验证真实文件与哈希，不只信 JSON 布尔值。模块没有自动调用视觉模型、GPU、参考抓取或项目 CI 的能力；接入项目时由 Agent 实际实现并验证适配器，当前证据通过只代表结构检查，不能替代最终验收。新增可执行函数位于 tools/visual-quality.mjs，单测 tests/test_visual_quality.mjs。先完成能代表最终品质的垂直切片，门禁通过后再扩大范围。

## 6. Hill Pass Trail 工程借鉴
参考 https://github.com/MatikaneMeika/Hillpasstrail 的 AGENTS、SPEC_LOCK、VERTICAL_SLICES、PITFALLS_FROM_GIT 思路，采用自主参数证据、冻结契约、切片验收、错误知识库、防退化；不移植赛车代码/资产，不把赛车参数作为通用游戏标准。上游源码复用需另行固定提交和许可证审计，本次仅吸收一般工程方法。
