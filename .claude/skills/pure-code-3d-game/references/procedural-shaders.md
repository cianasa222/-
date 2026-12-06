# 程序化材质与已接入参数

**选择技术，再补参数。** 优先把轮廓与可交互部件做成可编辑几何；重复的小结构用实例，依赖光照或视角的微细节用 Shader。在世界表面用物体/世界坐标，面板用局部 UV，只有屏幕特效用屏幕坐标。先测主镜头像素尺寸和近景；不能用法线纹理取代会改变轮廓的结构。生成物可缓存，源配方、种子、单位和图形后端必须可复现。

| 场景 | 建议拆解 | 注重点 |
| --- | --- | --- |
| 冰/水 | 物理尺度、可见几何波、法线及 Fresnel、折射吸收、环境反射 | 替换一个环节才看一次差分；先分开验证反射与色调映射 |
| 雪/地形 | 形面、粒度、法线、覆盖层与接触 | 远处滤除亚像素高频，保留近景，不能整屏加随机闪点 |
| 云/天空 | 大气、层高、光色和运动，选几何层/程序密度场 | 先测遮罩与光照，按目标设备限制步数 |
| 显示器/电视 | 物理外框、面板类型、显示内容、玻璃、接口和底座 | LCD、OLED、CRT 不共享同一像素/黑位/扫描线假设 |
| 主机内构 | 屏幕/机箱分开；主板孔位、扩展卡、散热、线束、检修和碰撞 | 以可见性与检修玩法裁剪，不能用表面线条代替可拆结构 |

## 可直接执行的材料切片

```sh
node tools/shader-lab.mjs build ./shader-lab.html
# 打开 shader-lab.html，切换冰、雪、水；点击播放。
# 打开 shader-lab.html?qa=1，运行固定时间 256×144 的 readPixels 与参数扰动检查。
```

生成结果是独立 HTML，不联网、不用预制图片/网格；同份程序着色器包含解析波法线、Fresnel、简化微表面高光、线性色彩与显示转换。它是教学切片，不声称还原任何商业游戏、实现真实体积折射或达到 Apple 设备预算。官方图形接口对照：[Khronos WebGL 2](https://registry.khronos.org/webgl/specs/latest/2.0/)。

传入自己的标量配置：`node tools/shader-lab.mjs build OUTPUT.html PROJECT_ROOT REQUEST.json`。以 examples/shader-lab/sources.json 为蓝本填授权文件相对路径、文件 SHA-256、角色、JSON Pointer、源单位；程序只读项目根下面明示的 JSON。可从任意 Node 环境复用 `resolveLocalScalars(root, request, specs)`，其中 specs 是 Map，值为 `{unit,min,max}`。自动标准化有限的单位对，输出每项证据与所有候选。不同来源冲突和无值均不悄悄兜底。同一数值不意味着两个来源同样可靠；角色是申报，仍须核对版本、工况和授权。外部网页、工程二进制及真实设备采样仍需执行 Agent 或项目已有适配器。

`getUniform` 只证明值绑定；随后分别扰动每个参数、实际绘制并读像素，同时回到固定状态重放。开发模式由 `?qa=1` 明示启用，无生产敏感控制。通用工程应复用同样的观察原则，而非强制所有着色器改用这个 DEMO。没有实际目标设备、审查和回归覆盖，保持待验。


## 已查的公开来源与采纳边界

- [OpenAI Game Playtest](https://github.com/openai/plugins/blob/main/plugins/game-studio/skills/game-playtest/SKILL.md)：将场景运行、操作回放、UI 可读性独立检查的做法接进现有 GameKit，不安装第二套运行器。
- [OpenAI Web Game Foundations](https://github.com/openai/plugins/blob/main/plugins/game-studio/skills/web-game-foundations/SKILL.md)：先按作用拆分模拟、渲染和输入；不据此替换已有引擎。
- [Google Filament 材质](https://google.github.io/filament/main/materials.html) / [渲染方程](https://google.github.io/filament/Filament.html)：参考介电 Fresnel、感知粗糙度与镜面抗闪判据。Filament [Apache-2.0](https://github.com/google/filament/blob/main/LICENSE)；本切片只原创实现通用公式，不导入原项目运行库。程序波的 `fwidth` 滤除和粗糙度的屏幕面积补偿是本样例近似，不等于 Filament 的精确法线方差算法，也不是商业原作参数。
- [Blender Principled BSDF](https://docs.blender.org/manual/en/latest/render/shader_nodes/shader/principled.html)：仅参考玻璃盖板/清漆与底材分层、拉丝各向异性等材质分工。只在需要且目标后端支持时采用，不拷贝 Blender 源码、不依赖 Blender。
- 遇境接入约束：有 R2 原值时不替换原值。对转镜头闪烁，先用同机位相邻帧锁曝光与源高光，再将屏幕空间方差处理做成可回滚候选；需要独立排除变灰、遗失细闪和退化。网页示例只是可验证的源值→着色器模板，不是遇境画面或 iPhone 验收。

