# Web 交付门禁：先证明运行，再谈验收

用项目自己的真正入口，冻结两个独立构建目录、执行计划和目标。**不替换项目现有引擎。** 纯代码原创和授权资产移植共用同一个试玩检查：

- **code-only**：新建原创默认。扫描源码与两份最终包；只允许可读的代码/文本运行资源，拒绝外置图片、模型、音频等和明显的内嵌资产。再用浏览器监控请求。静态启发式有盲区，不能证明任意压缩代码都没有编码作品。
- **hybrid**：授权移植或明确采用授权素材才使用。保留原网格、贴图、动作和已证实参数；代码可补程序化 Shader、动态系统、推导值、拟合值和原创扩展。逐项分开标来源，不能把拟合说成原版。出现在最终包里的二进制资产必须有来源和 SHA-256；材质/网格等以文本存储的授权数据也要主动列在清单，不依赖扩展名识别。资产可能在包内，也可以从项目内已有的授权缓存挂到固定路径，不会上传、移动或覆盖原始 R2 对象，也不会更改生产网页加载流程。
- 例如遇境从 R2 保留 GEO0、原始贴图和原版参数，环境探针近似或新增特效可以由代码生成。同一场景能混用，项目采用 `hybrid`。写测试时把已获授权的 R2 缓存镜像到本地相同 URL 路径，锁哈希才能证明读到了同一份字节。此门禁不证明线上 R2 分发与权限，要从正式构建另做集成检查。

## 从可玩切片执行

将 `examples/playable-web/` 复制到单独实验目录。需要 Node 20+、开发依赖 `puppeteer-core` 和[相匹配 Chromium](https://pptr.dev/supported-browsers)。不把浏览器包放进游戏运行产物。将 `web-accept.json` 的 `executablePath` 设置为本机路径。仅在隔离容器测试时选 `launchProfile: "container-software"`，不要当作普通浏览器或手机配置。

```sh
node /path/to/sample/build.mjs dist
node /path/to/sample/build.mjs dist-repeat
node tools/gamekit.mjs web-accept /path/to/sample --config web-accept.json
```

样例是实际 canvas 小游玩：向右走、门挡人、开门后穿过、切换日/暮。桌面键盘和触屏模拟各跑一遍。每个输入通过 `expect` 绑定可观察的状态变化，选择 `pointer`（JSON Pointer）、`op`（eq/ne/gt/gte/lt/lte）、`value`；`changed: true` 要求与输入前不同，专门抓住按键没生效。故意不改变位置的阻挡操作则验证位置仍不变与阻挡计数增加。异步行为可给 `settleMs`，最多 2 秒。使用真实键、触摸或点击，不允许用程序状态注入替代。

两份输出按相对路径和内容哈希比较；分别从干净状态用自己的构建工具生成。命令不运行任意工程构建脚本，不能检测操作者是否把同一份目录复制两次，所以该事实必须由 CI/构建证据说明。严格本地服务只读取本轮固定的构建和挂载字节。默认以 128 MiB、4096 文件的有界样例/切片为范围；不能偷偷降低实际项目预算来过门禁，超过范围应换同源可用的工程适配器、标未验证。每次用新的 `evidence/<run>`，否则明确报错避免覆盖。输出浏览器状态断言、资源观察和截图 SHA-256。

## Hybrid 单文件挂载示意

```json
{
  "path": "assets/ice/GlacierSh.ktx2",
  "file": "authorized-cache/GlacierSh.ktx2",
  "source": "r2://sky888/<真实桶内路径>",
  "kind": "original-extracted",
  "sha256": "<从授权原件读出的实际 SHA-256>"
}
```

上面是结构示意，不是原 asset 路径或哈希声明。填入 `assets`；若文件确实已经打包，省略 `file`。用 `requiredAssets: ["assets/ice/GlacierSh.ktx2"]` 要求此回放实际观察到请求。成功请求是字节送达，不替代渲染中的纹理绑定、单位、采样和画面验证。

## 接到实际交付

CI 或本地发布先跑 `web-accept`，退出码非零不发布。可在组装好的项目契约声明 `"webAcceptanceRequired": true`，让旧的 `verify ... --evidence ...` 同时要求 `--web-config` 并重新实际跑门禁。现有 native 项目和没声明这一严格规则的工程维持原行为。`ENGINEERING_PASS` 不代表独立视觉审查通过、iPhone 60 fps 或线上验收；实际设备和审查仍是独立门禁。

