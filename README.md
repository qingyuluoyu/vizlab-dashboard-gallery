# VIZ / LAB · 可视化大屏展厅

[![CI](https://github.com/qingyuluoyu/vizlab-dashboard-gallery/actions/workflows/ci.yml/badge.svg)](https://github.com/qingyuluoyu/vizlab-dashboard-gallery/actions/workflows/ci.yml) [![Code: MIT](https://img.shields.io/badge/code-MIT-8bd5ca)](LICENSE)

**[打开 Home 展厅](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/home.html)** · [English](docs/README.en.md) · [参与贡献](CONTRIBUTING.md) · [路线图](ROADMAP.md)

十三个可交互大屏，用 Three.js、TSL、GLSL 和 D3 展示夜间列车进站、辣椒与番茄植株、市政感知树、超跑风洞、精密机组、立体厂区、地球与运营地图。Home 卡片提供实际截图和实时场景预览，每次只运行一个场景。

本发布版源自 [yinweinidongle/screen-picture-demo](https://github.com/yinweinidongle/screen-picture-demo)。原项目的代码和素材署名见 [许可说明](THIRD_PARTY_NOTICES.md)。

[![Home 展厅预览](docs/media/home-preview.png)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/home.html)

<details>
<summary>手机首页预览</summary>
<br>
<img src="docs/media/home-mobile-preview.png" alt="手机端单列卡片" width="320">
</details>

## 体验十三个大屏

| 场景             | 核心交互                                                   | 在线体验                                                                                            |
| ---------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 智慧风电         | 透明机舱、部件点选、启停、环绕、线框、爆炸拆解与发电流光   | [wind.html](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/wind.html)                       |
| 智慧工厂         | 真实三维厂区、建筑点选、日夜扫光、极细发光网格与菲涅耳光   | [factory.html](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/factory.html)                 |
| 全国人口         | 拖动地球、人口迁徙、分布模式、省级数据与图表交互           | [population.html](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/population.html)           |
| AI 智能巡检      | 地图厚度与辉光、省份悬停、车辆详情、轨迹回放与事件筛选     | [inspection.html](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/inspection.html)           |
| 禾境 · 智慧农业  | 温室与农田、模拟灌溉、作物监测、区域指标与农事确认         | [agriculture.html](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/agriculture.html)         |
| NEXUS · 智慧工业 | 机械臂车间、班次计划、设备效率、工单与维护提醒             | [industry.html](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/industry.html)               |
| 星屿 · 智慧园区  | 楼宇空间、绿色能源、安防态势、事件确认与对象详情           | [park.html](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/park.html)                       |
| 全球链路监测     | 地球昼夜切换、跨洲飞线拖尾、地面站聚焦与吞吐趋势           | [earth-link.html](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/earth-link.html)           |
| 超跑风洞实验室   | 分层车漆与动漫涂装、风洞绕流、时空隧道、雷达与渐变规划路线 | [aero-lab.html](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/aero-lab.html)               |
| 榕城 · 智慧市政  | 三维感知树、六城区联动、逐时工单流量与现场处置记录         | [civic-pulse.html](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/civic-pulse.html)         |
| 衡水 · 蔬菜产业  | 番茄果序显影、生育阶段、水肥与出入库监测                   | [verdant-lab.html](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/verdant-lab.html)         |
| 衡水 · 辣椒产业  | 旋转线框辣椒、切换地块、调节水肥开关和查看气象读数         | [chili-monitor.html](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/chili-monitor.html)     |
| 望舒站 · 夜行    | 四段运镜、速度与制动图、站台位置、扫描相位与自由观察       | [wangshu-station.html](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/wangshu-station.html) |

### 01 / 智慧风电

[![风电实录：机舱拆解、线框、流光与环绕](docs/media/wind-demo.gif)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/wind.html)

### 02 / 智慧工厂

[![工厂实录：从左向右的日夜扫光与夜景网格](docs/media/factory-demo.gif)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/factory.html)

[下载厂区 GLB](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/factory-campus.glb) · [厂区实现说明](docs/screens/factory.md)

### 03 / 全国人口

[![人口实录：连续拖动旋转地球](docs/media/population-demo.gif)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/population.html)

### 04 / AI 智能巡检

[![巡检实录：悬停省份并查看地图提示](docs/media/inspection-demo.gif)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/inspection.html)

### 05—07 / 农业 · 工业 · 园区

三套新增案例来自所有者的 [big-screen-astra](https://github.com/yinweinidongle/big-screen-astra)，经授权适配程序化模型，并重新设计布局、排版和交互。支持主题与指标联动、对象详情、仿真控制、CSV 导出、响应式布局和轻量场景回退。[实现与来源说明](docs/astra-cases.md)

[![禾境：智慧农业与精准灌溉](assets/previews/agriculture.webp)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/agriculture.html)

[![NEXUS：智慧工业与自动化车间](assets/previews/industry.webp)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/industry.html)

[![星屿：智慧园区与零碳能源](assets/previews/park.webp)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/park.html)

### 08 / 全球链路监测

点选地面站，沿铜色飞线追踪与它相连的站点。切到夜间，可以同时看到城市灯光和沿航线渐隐的信号拖尾。右侧显示所选站点的模拟吞吐和往返延迟。[渲染与交互说明](docs/screens/earth-link.md)

[![全球链路监测，中央地球与八条跨洲链路](assets/previews/earth-link.webp)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/earth-link.html)

### 09 / 超跑风洞实验室

在兰博基尼 Aventador 上切换金属车漆和动漫贴花。启动风洞，银白细线沿风挡爬上车顶，倒影掠过车漆。进入时空隧道后可拖动绕车观察彩色光束。自动驾驶提供前方慢车、密集车流和混合车流三种路况。青色雷达短线一波波向四周飞出，每波前亮后淡，遇到车辆或护栏就缩短、消失。路面上的蓝紫色带显示车辆即将执行的路线。[操作与渲染说明](docs/screens/aero-lab.md)

[![超跑风洞实验室实录，展示换漆、贴体风线、隧道环绕，以及成波飞出的雷达短线和车辆的变道、跟车](docs/media/aero-lab-demo.gif)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/aero-lab.html)

### 10 / 榕城 · 智慧市政运行中枢

在滨江夜景中旋转三维感知树，观察信号从根部抵达四类市政服务的枝尖。选择辖区、领域或趋势时段时，对应面板的金属边框会亮起一道青色飞线。现场工单可查看承办班组与处置记录。数据使用六城区模拟快照。[操作、素材与数据口径](docs/screens/civic-pulse.md)

[![实录展示榕城感知树的流光、辖区切换、照明分支与工单记录](docs/media/civic-pulse-demo.gif)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/civic-pulse.html)

### 11 / 衡水 · 蔬菜产业大数据平台

旋转三维番茄，从冰青色叶脉与果实经纬网切到温室自然光。选择生育阶段或温室，查看环境读数、灌溉与出入库记录。三枚液面球显示恒温库、普通库和冷藏库在当前仓储网络中的占比。演示数据和巡检快照均随页面提供。[操作与素材说明](docs/screens/verdant-lab.md)

[![番茄植株显影、温室筛选与水肥控制实录](docs/media/verdant-lab-demo.gif)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/verdant-lab.html)

### 12 / 衡水辣椒产业

拖动辣椒植株，可以看到果肩的高光、叶片背光时的细脉，以及一颗转红的成熟果。选择企业和地块可查看模拟水肥状态与环境读数。[操作与素材说明](docs/screens/chili-monitor.md)

[![辣椒产业大屏实际画面](assets/previews/chili-monitor.webp)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/chili-monitor.html)

### 13 / 望舒站 · 夜行进站观测

WS 700 驶入 02 站台时，车速曲线与剩余距离随列车同步变化。在左侧速度曲线上拖到第 9 秒可以看见青色扫描掠过车头，切到自由观察可绕车查看实体与投影的交界。[镜头与操作说明](docs/screens/wangshu-station.md)

[![望舒站实时三维画面，半透明列车仪表叠在夜间站台上](assets/previews/wangshu-station.webp)](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/wangshu-station.html)

## 本地开发

需要 **Node.js 22+** 和 **Python 3.10+**。CI 使用 Node.js 24、Python 3.13；依赖版本保存在 `package-lock.json` 和 `requirements.txt`。

```bash
git clone https://github.com/qingyuluoyu/vizlab-dashboard-gallery.git
cd vizlab-dashboard-gallery
npm ci
npm run setup
npm run dev
```

打开 `http://127.0.0.1:5173/home.html`。保存源码后会重新构建，刷新页面查看。`setup` 创建项目 `.venv`，无需向系统 Python 安装依赖。

```bash
npm run build        # dist/ 网站 + dist/standalone/ 离线单文件 + 源码 ZIP
npm start            # 只预览已生成的 dist/，本机 5173 端口
npm run check        # JS 语法和大屏注册配置
npm test             # 构建契约与预览服务测试
npm run format:check # 统一格式
npx playwright install chromium
npm run test:browser # Chromium 交互，CI 另外保存截图和失败 trace
```

`npm run build:web` 只生成网站，`npm run build:standalone` 导出离线页。`build:wind`、`build:factory`、`build:population`、`build:inspection`、`build:home` 可单独更新目标。网站版使用本地托管的内容哈希资源，复用 Three.js/D3 并支持缓存；离线文件将依赖内嵌，不依赖 CDN。[离线文件目录](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/standalone/home.html) · [完整源码包](https://qingyuluoyu.github.io/vizlab-dashboard-gallery/screen-picture-source.zip)。Home 实时预览推荐使用 HTTP。

## 从哪里改

```text
config/screens.json       大屏注册表：Home 卡片、入口、标签、尺寸
src/home/                 展厅模板、卡片模板、样式和预览管理
src/screens/<id>/         各大屏 template.html / styles.css / app.js / model.js
src/shared/runtime.js     舞台适配与清理回调
assets/                   本地依赖、地图、纹理、模型和预览；附来源清单
scripts/                  确定性构建、预览服务和新增大屏生成器
tests/                    构建、HTTP 服务与浏览器交互检查
docs/                     架构、素材、性能记录、场景说明和实际录屏
.github/                  CI / Pages、Issue 表单、PR 模板和依赖更新
```

新增大屏从 `npm run new:screen -- solar` 开始；Home 随注册表自动更新。详见 [贡献指南](CONTRIBUTING.md)、[新增大屏教程](docs/adding-a-screen.md)、[渲染架构](docs/architecture.md)。设计、模型、Shader、图表、测试、文档和无障碍都可以参与；从 [入门任务](https://github.com/qingyuluoyu/vizlab-dashboard-gallery/labels/good%20first%20issue) 认领一个聚焦的问题。

风机默认视角的绘制调用从 493 降为 131，几何对象从 379 降为 92；测量条件、限制和复现方式见 [性能记录](docs/performance.md)。浏览器截图供审阅，目前尚未建立跨 GPU 的像素级视觉回归基线。

## 发布与许可

PR 自动运行构建、格式、单元测试和 Chromium 交互检查；合并 `master` 后由 GitHub Actions 发布 `dist/` 到 Pages。`index.html` 和 `home.html` 均为展厅。开发者提交源码，生成目录不入库。

原创代码、程序化几何和工厂网格采用 **[MIT](LICENSE)**。地图和地形来自 Natural Earth 公共领域数据。Solar System Scope 的地球贴图和 Arion Digital 的 Aventador 模型采用 CC BY 4.0。风洞影棚 HDRI 采用 CC0，生成的美术素材及第三方软件各自保留许可。[素材声明](THIRD_PARTY_NOTICES.md) · [来源清单](assets/manifest.json) · [重建方法](docs/assets.md)

所有统计和设备控制均为演示。三维场景按单张参考图重建，未提供原始 CAD，不可见结构与尺寸为示意。大屏按固定设计比例适配窗口，横屏桌面效果最佳；Home 支持手机单列浏览。
