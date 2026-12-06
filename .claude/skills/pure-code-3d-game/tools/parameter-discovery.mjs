import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const string = v => typeof v === 'string' && v.trim().length > 0;
const OEM='车型官方技术表、手册或公开认证资料；校对年份、配置、市场和测量口径';
const SOURCE='授权工程文件、原始材质/Shader、贴图元数据或资产参数表';
const task=(id,unit,depends,find,validate,kind='find')=>({id,unit,depends,find,validate,kind});
const vehicle=[
 task('vehicle.dimensions','m',[],OEM,'灰模三视图、轮廓与世界尺度','group'),
 task('vehicle.wheelbase','m',[],OEM,'核对前后轴中心距离'),
 task('vehicle.track.front','m',[],OEM,'核对前轴同侧轮中心投影'),
 task('vehicle.track.rear','m',[],OEM,'核对后轴同侧轮中心投影'),
 task('vehicle.tire.code','designation',[],OEM+'，前后轴/轮组分别记录','和轮辋、配置和原始原文交叉核对','design-or-text'),
 task('vehicle.tire.nominalRadius','m',['vehicle.tire.code'],'按轮胎标号解析与 SI 单位换算','核对轮胎厂家产品页标称直径；不是有效滚动半径','derive'),
 task('vehicle.mass','kg',[],OEM+'，分清整备质量和上牌/载荷工况','用实际运行工况复核，无原值时不当实测'),
 task('vehicle.input-response','curve',[],'现有游戏回放、合法参考试玩与可逆原型拟合','固定起步、S 弯和刹车回放','group'),
 task('vehicle.collision-envelope','m',['vehicle.dimensions','vehicle.wheelbase','vehicle.track.front','vehicle.track.rear'],'由模型边界和轮位派生碰撞体；保留运行时刚体坐标','满速薄障碍、触地、侧擦','group'),
];
const vehicleDynamics=[
 task('world.gravity','m/s²',[],'先读关卡/引擎实际重力；地球基准查计量标准，不能覆盖项目物理','自由落体回放和世界单位相符'),
 task('vehicle.center-of-mass','m',['vehicle.mass','vehicle.dimensions'],'实测轴荷/质心或者有来源的设计假设','制动点头、弯中侧倾；不能从一张车图唯一反求','group'),
 task('vehicle.tire.rollingRadius','m',['vehicle.tire.nominalRadius','vehicle.mass'],'找指定载荷、胎压下每公里转数或实测','轮速与无明显打滑的实际车速对照'),
 task('vehicle.tire.force-curves','curve',['vehicle.tire.rollingRadius'],'轮胎实测或可合法复用的基准曲线；无法识别则限制范围拟合','滑移比扫描、制动、湿干不同路面','group'),
 task('vehicle.powertrain.curves','curve',['vehicle.mass'],'OEM 齿比、扭矩功率图或匹配工况的加速曲线','换挡、分段加速、坡道起步','group'),
 task('vehicle.suspension.travel','m',['vehicle.dimensions','vehicle.mass'],'车型资料；无授权测量时拟合代表性行程，不加假精确位数','过坎不穿模，记录限位和阻尼假设'),
];
const rendering=[
 task('scene.scale','m',[],SOURCE+'；其次用已知尺寸物体反推米制尺度','检查模型尺寸与投影尺度'),
 task('camera.pose','m/rotation',['scene.scale'],SOURCE+'；若只给参考帧，从地平线和透视约束拟合','固定画面同机位复现，额外留出视角','group'),
 task('camera.projection','deg',['scene.scale'],SOURCE+'；focal/sensor 在同一单位时推导对应方向 FOV','区分水平/垂直视场角、记录宽高比'),
 task('material.baseColor','linear RGB',[],SOURCE+'；如 glTF 基色纹理遵循其 sRGB 语义，在光照前转线性','锁色彩空间，避免双解码','group'),
 task('material.roughness','1',[],SOURCE+'；若不存在，斜照和镜面高光对照拟合','不同角度查看高光形状；标明 roughness 编码和采样 mips'),
 task('material.normal','vector/space',[],SOURCE+'；查坐标系、纹理通道、振幅与 mip','转视角和近远景排查反相或闪烁','group'),
 task('light.direct','linear color/intensity',['scene.scale'],SOURCE+'；无原包则以合法参考的方向、阴影与曝光拟合','分开看直接光和环境填充','group'),
 task('light.environment','linear radiance/encoding',['scene.scale'],SOURCE+' 或合法运行态探针；没有就重建近似','分开测漫反射、反射粗糙度与曝光，不叫原探针','group'),
 task('display.exposure','EV',[],'现有管线及渲染目标；不要用色调映射修补输入错误','灰阶和高光不过曝，标清显示色彩空间'),
];
const wetOptics=[
 task('water.depth','m',['scene.scale'],'授权水底地形和水位；同场通过深度通道核对','同机位测浅岸/深水','group'),
 task('water.ior','1',[],'实际材质原值或所选介质在适用波段的光学资料；不是所有风格默认值','掠射与正视两个机位核对反射'),
 task('water.absorption','m⁻¹',['water.depth'],'项目色彩/吸收参数或适用介质数据，最后有界拟合','浅深连续性和色偏，多机位'),
 task('water.wave-time-state','s',[],'原资产/当前工程波形、法线、岸边泡沫和相位数据，不能只锁一个 t','前进/回卷连续帧、无采样方向或色域错配','group'),
];
const PANEL='该机型或目标时期的厂商面板规格、尺寸图和接口图；不跨型号套值';
const CHASSIS='指定型号的厂商维护手册、装配图和零件尺寸；原创由组件约束求解';
const tv=[
 task('tv.panel.technology','enum',[],PANEL,'分辨 LCD/OLED/CRT；不要混用扫描、背光与像素模型','design-or-text'),
 task('tv.panel.diagonal','m',[],PANEL,'镜头中以已知尺度检查有效显示区'),
 task('tv.panel.aspect','1',[],PANEL,'可视区域宽高比不含边框'),
 task('tv.panel.active-size','m',['tv.panel.diagonal','tv.panel.aspect'],'从对角线与宽高比推导宽高','与厂商标记的有效区交叉验证','derive'),
 task('tv.panel.raster','px',['tv.panel.technology'],PANEL,'核对源分辨率和信号缩放','group'),
 task('tv.panel.subpixel','layout',['tv.panel.technology','tv.panel.raster','tv.panel.active-size'],PANEL+'，未知不要假定 RGB 条纹','近景可见、中远景无摩尔纹','group'),
 task('tv.panel.optical-response','curve',['tv.panel.technology'],PANEL+' 或实测白场、黑位、斜视和玻璃反光；原创单独标设计','关机、白场与暗场的角度对比','group'),
 task('tv.cabinet','m',['tv.panel.active-size'],PANEL,'边框、深度、底座、散热口和接口位置的前侧后视图','group'),
 task('tv.display-content','recipe',['tv.panel.raster'],'取当前场景用途，程序化生成开机图或输入源，不导入影视片段','独立控制内容和玻璃高光，遮罩无溢出','group')
];
const pc=[
 task('pc.chassis-envelope','m',[],CHASSIS,'外框尺寸、前后接口、外部散热和面板姿态','group'),
 task('pc.form-factor','enum',['pc.chassis-envelope'],CHASSIS,'台式机、紧凑型与一体机不混用','design-or-text'),
];
const pcInternal=[
 task('pc.board.mounts','m',['pc.form-factor'],CHASSIS,'板面坐标、螺丝与机箱孔位对齐','group'),
 task('pc.board.components','layout',['pc.board.mounts'],CHASSIS,'插槽排布、扩展卡、电源与散热器都可定位','group'),
 task('pc.cooling.air-path','layout',['pc.chassis-envelope','pc.board.components'],CHASSIS,'可见的进/出风口、风扇方向和无阻塞通道；不冒充热仿真','group'),
 task('pc.cable.endpoints','layout',['pc.board.components'],CHASSIS,'两端接头、插接方向、弯曲空间和风扇避让','group'),
 task('pc.service.removal','sequence',['pc.board.components','pc.cooling.air-path','pc.cable.endpoints'],CHASSIS,'盖板、显卡、风扇可动件取出路径无穿插；几何不是电子原理图','group'),
];
const ladder=[
 {rank:1,when:'reference',source:'已授权的原文件、运行态捕获、项目当前基线和官方型号资料'},
 {rank:2,when:'reference',source:'与版本/工况匹配的合法实测，保留截图、日志或原始记录'},
 {rank:3,when:'physical, inferred or designed',source:'标准、论文和成熟可复用实现，分清物理常量与美术/游戏参数'},
 {rank:4,when:'missing or mathematically linked',source:'统一单位与坐标，再按可复算公式推导或多参考反求'},
 {rank:5,when:'still unavailable and not locked',source:'冻结机位和验收范围，有界扫描或选可逆临时值，标拟合/暂估'},
];
export function planParameterDiscovery({profile,goal,reference=null,vehicleModel='arcade',wet=false,inspectInternals=false,extra=[]}={}) {
 if(!['vehicle','render','television','computer','custom'].includes(profile)||!string(goal)||!Array.isArray(extra)||
    extra.length>256||!['arcade','dynamic'].includes(vehicleModel)||typeof wet!=='boolean'||typeof inspectInternals!=='boolean')throw Error('invalid parameter discovery brief');
 if(profile==='custom'&&!extra.length)throw Error('add the project-specific observable quantities before searching');
 if(reference!==null&&(!(typeof reference==='object'&&!Array.isArray(reference))||!string(reference.name)))throw Error('invalid reference');
 const todo=profile==='vehicle'?[...vehicle,...(vehicleModel==='dynamic'?vehicleDynamics:[])]
  :profile==='render'?[...rendering,...(wet?wetOptics:[])]:profile==='television'?[...tv]:profile==='computer'?[...pc,...(inspectInternals?pcInternal:[])]:[];
 const nodes=new Map();
 for(const n of [...todo,...extra]){
  if(!n||!string(n.id)||nodes.has(n.id)||!string(n.unit)||!Array.isArray(n.depends)||!n.depends.every(string)||!string(n.find)||!string(n.validate))throw Error('invalid or duplicate parameter '+n?.id);
  nodes.set(n.id,n);
 }
 const done=new Set(),live=new Set(),order=[];
 function solve(id){
  const n=nodes.get(id);if(!n)throw Error('missing parameter dependency '+id);
  if(live.has(id))throw Error('cyclic parameter dependency '+id);if(done.has(id))return;
  live.add(id);for(const s of n.depends)solve(s);live.delete(id);done.add(id);order.push({...n,depends:[...n.depends],status:'NOT_RESEARCHED',value:null,source:null,attempts:[]});
 }
 for(const n of nodes.keys())solve(n);
 const objectIdentity=reference===null?null:[reference.name,Number.isInteger(reference.modelYear)?String(reference.modelYear):reference.modelYear,reference.variant,reference.market].filter(string).join(' ');
 return {schema:'gamekit-discovery-plan-v1',profile,goal,identity:objectIdentity,sourceOrder:ladder.map(x=>({...x})),tasks:order,
  userDecisionOnly:['product-direction','permission','cost','irreversible','major-tradeoff'],
  evidencePolicy:'A planned query is not a researched source. Record URL/local artifact, version, units, applicability, uncertainty and test. Never mark unknown as exact.'};
}
// Design geometry only. Specify separate rolling radius from test or tire maker data.
export function nominalTireSize(code){
 if(!string(code))throw Error('tire code required');
 const m=code.trim().toUpperCase().match(/^(?:P|LT)?([1-4]\d\d)\/([1-9]\d)\s*R\s*(\d{2})(?:\.([05]))?(?:\s+[A-Z0-9/]+)?$/);
 if(!m)throw Error('unsupported tire designation');
 const widthMm=Number(m[1]), aspect=Number(m[2])/100, rimIn=Number(m[3])+Number(m[4]??0)/10;
 if(rimIn<9||rimIn>30)throw Error('rim diameter outside this passenger/light-truck parser');
 const unloadedRadiusM=rimIn*.0254*.5+widthMm*.001*aspect;
 return {widthMm,aspect,rimIn,nominalUnloadedRadiusM:unloadedRadiusM,effectiveRollingRadiusM:null,kind:'derived',exactOriginal:false};
}
export function fovFromLens(sensorDimension,focalLength){
 if(![sensorDimension,focalLength].every(v=>Number.isFinite(v)&&v>0))throw Error('sensor and focal length must be positive, in the same unit');
 return 2*Math.atan(sensorDimension/(2*focalLength))*180/Math.PI;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const [action,input]=process.argv.slice(2);
 if(action==='plan'&&input)console.log(JSON.stringify(planParameterDiscovery(JSON.parse(await readFile(input,'utf8'))),null,2));
 else if(action==='tire'&&input)console.log(JSON.stringify(nominalTireSize(input),null,2));
 else{console.error('parameter-discovery.mjs plan BRIEF.json | tire TIRE_CODE');process.exitCode=2;}
}
