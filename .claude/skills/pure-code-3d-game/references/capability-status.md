# 能力清单：工具存在不等于项目验收

```sh
node tools/capability-index.mjs               # 查询全部模块
node tools/capability-index.mjs device-performance
```

每个 MODULES 路由必须有一条 CAPABILITIES 记录。REFERENCE_ONLY 是资料或路线，不自动接入上游；TOOLS_AVAILABLE 是可执行组件或门禁，但不承诺一个完整项目交付；SAMPLE_EXECUTED 表示复跑了记录的最小切片，**不等于项目或真机验收**。所有条目都写清未证明什么和去哪里查。脚本检查索引、锚点与状态是否自洽，不检查外部事实真假。能跑样例仍需把项目正式入口接通。

维护时以可复核结果更新等级，例如补了模型说明仍是资料；跑了单测是工具仍是组件；跑过可玩入口才能标样例证据；真机性能、独立视觉和正式部署另有项目验收记录。不得用本清单代替证据，也不因上游有功能就给本技能判已实现。

