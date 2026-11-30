# 添加大屏：从一个小改动开始

1. 按 [CONTRIBUTING](../CONTRIBUTING.md) 启动环境。
2. 运行 `npm run new:screen -- solar`。标识只允许小写字母、数字、连字符，且必须以字母开头。已有目录和标识不会覆盖。
3. 修改 `src/screens/solar/template.html`、`styles.css`、`app.js`，保持 `/*__SCREEN_CSS__*/`、`/*__SCREEN_JS__*/`、`/*__RUNTIME__*/` 标记。需要 Three.js/D3 时按现有场景加入对应构建标记。
4. 修改 `config/screens.json` 中生成的条目：标题、描述、分类、设计宽高、标签。`renderer: generic` 即可使用通用构建。
5. 用自己的实际截图替换 `assets/previews/solar.svg` 占位图，更新注册路径，并把素材来源和校验和记入 `assets/manifest.json`。不要使用未经许可的截图或模型。
6. 执行 `npm run dev`，确认 Home 自动出现卡片，筛选有效，实时预览比例正确，进入大屏路径正确。不会再需要改 Home HTML。
7. 增加最关键的交互检查，运行格式、语法、测试和完整构建，附截图提交 PR。

运行时脚本使用 `VizLabRuntime.mountStage(document.querySelector('#screen'),1920,1080)` 适配固定舞台。动画、观察器和 WebGL 资源清理注册到 `onDispose`。支持减少动态效果与键盘控制。需要特别资源的渲染器，可以先在 Issue 中讨论构建注入方案；不要为了单个主题把所有逻辑塞进 Home。

## 用数据文件维护场景内容

在场景目录放一个 UTF-8 编码的 `data.json`。在 `template.html` 里、应用脚本之前放入以下标记。

```html
<script id="screen-data" type="application/json">
  /*__SCREEN_DATA_JSON__*/
</script>
```

构建会校验 JSON 对象、重复字段和非有限数字，再把数据嵌入 Web 与离线页面。应用可用 `JSON.parse(document.getElementById('screen-data').textContent)` 读取。字段、单位和数据来源由场景定义。给企业、地块等实体使用稳定且唯一的 ID，年份和数量从数据计算。

场景需要校验必填字段、数值范围或跨行唯一性时，可在 [scene_data.py](../scripts/scene_data.py) 为该场景注册校验函数。构建失败会指出文件和字段，修正后再发布。

参考[辣椒监测的数据文件](../src/screens/chili-monitor/data.json)和[全国人口的数据文件](../src/screens/population/data.json)。改完数据后，用 `npm run dev` 检查新增选项、空数据和图表，确认后提交源码，由现有发布流程生成页面。

## 批量导入 CSV

在仓库根目录用 `npm run data:import` 操作。通过 `--template` 获取表头，准备 UTF-8 的逗号分隔文件后先预检，再用 `--apply` 写入。

```bash
npm run data:import -- civic-pulse.reports --template
npm run data:import -- civic-pulse.reports orders.csv follow-up.csv
npm run data:import -- civic-pulse.reports orders.csv follow-up.csv --apply
```

| 表                        | 主键      | 写入位置       |
| ------------------------- | --------- | -------------- |
| `civic-pulse.reports`     | 工单 `id` | 市政示例工单   |
| `wind.units`              | 机组 `id` | 风电机组目录   |
| `chili-monitor.shipments` | `year`    | 辣椒出入库货值 |
| `population.history`      | `year`    | 历年人口趋势   |

列名需完整且唯一，顺序可调整。支持 UTF-8 BOM、带引号的逗号和换行。按主键新增或更新，批次内重复主键报错。校验覆盖列、字段类型、数据范围、场景引用和工单时间顺序。错误会给出 CSV 文件和行号，任一行失败时原 JSON 保持原样。相同数据再次导入时会识别为无变化。单批支持多个文件，总计最多 4 MiB 和 20,000 行。

导入后检查 Git 差异，确认只包含可公开的样本再推送，GitHub Pages 会发布这些数据。原始 CSV 可放在被忽略的 `.local/`，便于预检时隔离输入。新增可导入表时在 [import_scene_csv.py](../scripts/import_scene_csv.py) 注册表名、集合、主键和列类型，并在场景校验器里定义业务约束。
