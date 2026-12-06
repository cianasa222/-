# 目标设备帧时间：工程取证，不冒充验收

已提供真实渲染循环的采样面板、10 分钟计划和脱机复算命令。示例走程序绘制 Canvas；无需贴图或网络服务。已有项目继续用自己的 WebGL2/WebGPU/Canvas 渲染，纯代码与 hybrid 都可接入，**不要更换资产路线**。

先在项目的 QA 入口冻结 build ID、最高画质档（映射到项目真实最高质量 preset，不是新造较低档）、renderScale、最小目标绘图缓冲尺寸、路线和帧时间门槛。可从 `examples/frame-capture/iphone-highest.example.json` 复制计划，换成项目实际构建、场景和预先冻结的分辨率（示例尺寸不是所有 iPhone 的默认值）。推荐目标例：最高画质、10 分钟、30 秒预热、60 Hz 目标（59.5 fps 测量容差，60 秒窗口、P95 ≤ 17.5 ms、P99 ≤ 25 ms）。这些是最高画质路线的实验门槛，不声称所有项目或机型都能达到。运行前不可启用动态降档；冻结计划与 raw JSON 由不同证据字段核对，不接受手填分数。

## 接到实际引擎

```js
import { installFramePanel } from "./frame-panel.mjs";
const qa = installFramePanel({plan, canvas: rendererCanvas, mount: qaControls,
  readFrameState: () => ({
    buildId: BUILD_ID, scene: liveSceneId(), qualityTier: liveTier(),
    qualityPreset: livePreset(), renderScale: liveScale()
  })
});
function frame(t) {
  runGameplayAndSubmitActualScene(t);
  qa.frame(t); // 每次实际渲染提交后：现有 requestAnimationFrame 的回调时间戳
  requestAnimationFrame(frame);
}
```

不要在旁边另起空的 requestAnimationFrame 回路，不要在无需重绘的帧上调用它。应使用真实 scene ID（例如冰面、雪地、海边的 QA 路线标签），不是预录时间跑马灯。首次按钮触发后只记录新帧；浏览器切到后台、画质/分辨率变化、重复时间戳、构建不匹配或渲染停止都会取消本次证据。固定设备方向，关闭会自动调分辨率的选项；用已核对的高画质设置开始，不让采样器更改游戏设置。面板只在 QA 入口挂载，不将开发窗口发布为公众常驻界面。

iPhone 上的操作是打开项目 QA 页面、点开始，按约定路线正常玩 10 分钟，结束点一次保存。没有自动上传、不收集机器唯一 ID、IP 或 UA；自报来源不等于设备证明。如果要核验实际 iPhone、Safari 版本和温度表现，用户提供机型/系统或在现场确认。结果不能从 User-Agent 推定，也不记真实 GPU 或屏幕呈现耗时。时钟依据 [W3C High Resolution Time](https://www.w3.org/TR/hr-time/) 和 [HTML 动画帧规范](https://html.spec.whatwg.org/multipage/imagebitmap-and-animations.html#animation-frames)；采样观察的是引擎提交节奏，不是光子到屏幕的时间。

## 复算原始证据

```sh
node tools/check-frames.mjs LOCKED_PLAN.json RAW_CAPTURE.json
# 或项目 CLI:
node tools/gamekit.mjs frame-check ./my-project --plan qa/plan.json --capture evidence/frames.json
```

核对冻结计划与实际构建，重新算平均、最差窗口、P95/P99、超时帧、各场景停留和路线顺序。报告含原件和计划 SHA-256。短样例统一标 `SMOKE_ONLY`；正式路线只有 `CADENCE_PASS_DEVICE_UNVERIFIED` 或失败，设备与独立视觉一律单独验收。采集没有锁定显示刷新率、GPU 计时、具体热状态或触控延迟，不要用它签这些项。真实设备截图或连续帧与独立视觉需要项目另外采集。

试玩样例：在技能目录起只绑定本机的静态服务 `python3 -m http.server 8765 --bind 127.0.0.1`，访问 `/examples/frame-capture/`，点开始、下载、复算传入该示例 `plan.json`。示例只有几秒，不影响 10 分钟测试标准。遇境移植接在现有引擎绘制出口；本技能不会自动改 R2、探针、着色器、默认画质或线上预览。

