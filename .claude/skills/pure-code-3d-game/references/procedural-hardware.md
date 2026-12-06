# 设备建模：电视、显示器和电脑

用户只说「做一台电视/电脑」时，默认做原创、可逆、符合场景年代的可用原型。只有复刻对象不明确且会影响用户决策时才追问型号。可拆解或镜头会看到内部时，结构是主内容；背景道具不必模拟不可见的内部电气。

**先用可见性和交互补足规格，按顺序检查：**

- 电视/显示器：整体比例和机身深度 → 对角线与比例推导有效显示宽高 → 边框、盖板、扬声器开口、底座/挂点，背面散热与接口 → 面板及显示行为。现代 OLED/LCD 优先像素布局、黑位、光泽、亮度与斜看响应；CRT 另查玻璃曲率、磷光、扫描及暗角，不混用。程序化画面用本地 Shader/Canvas 生成；子像素或穿孔亚像素时按投影足迹滤掉，近景才显现。
- 电脑：机箱、底板与开孔 → 主板规格/孔位、CPU/散热器、内存槽、显卡/扩展槽、电源、储存与风扇 → 线束走线与拆装关系。依据用途选择布局，先用包围盒和安装定位断言显卡长度、供电接头弯曲空间、散热器高度、风扇净空与可拆路径；通过才上倒角、铝拉丝、PCB 焊盘、微小丝印或程序化状态灯。不必编造隐藏的精确元器件数或逆向真实电路。
- 参考顺序：工程已给值；确切型号的厂家尺寸图、维护手册和零件图；适用的公开规格；几何推导、可逆设计与给定镜头下的标定。不同年代、市场或机箱配置不可混加。生成网格用参数几何、实体布尔与实例，重复孔/槽按镜头需求使用几何、程序遮罩或粗糙度。线束用局部弧长样条与端点约束。
- 固定前/后/剖视或拆解镜头，核对比例、发光面遮挡、散热通道、接头定位、屏幕/机箱材质区别。中远景检查穿孔/像素摩尔纹；近景检查铭纹可读性、边缘和内构。不能把同一张美图当作所有检查结果。

```sh
node tools/parameter-discovery.mjs plan examples/hardware-television.json
node tools/parameter-discovery.mjs plan examples/hardware-computer.json
```

出的是查证任务与验证路径，不是假装已经拿到原厂数值或已经生成成品整机。


## 官方规格示例（只示范去哪查，不是通用参数）

- [Sony XR-55A95L 规格](https://www.sony.com/electronics/support/televisions-projectors-oled-tvs-android-/xr-55a95l/specifications)：面板类别和座架/外框不同工况下的尺寸。不能从这里推断未列出的子像素排列。
- [Dell U2723QE 规格](https://www.dell.com/en-us/shop/dell-ultrasharp-27-4k-usb-c-hub-monitor-u2723qe/apd/210-bdpf/)：可查像素间距、分辨率与接口。不把 IPS 规格套给 OLED、CRT。
- [Dell OptiPlex Tower 7010 维修文档](https://www.dell.com/support/product-details/en-ed/product/optiplex-7010-desktop/resources/manuals)：可定位型号特定的机箱和系统板装配；[更换系统板演示](https://www.dell.com/support/resources/en-gb/3dviewer/ca0600t7010001208a/how-to-replace-the-system-board-on-a-optiplex-tower-7010) 可参考拆装顺序，不把外部模型/贴图导入纯代码产物。

