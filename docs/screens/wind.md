# 风机数字孪生

源码在 `src/screens/wind/`。`template.html` 和 `styles.css` 渲染面板，`app.js` 管理图表和状态，`model.js` 是共享的 Three.js 参考模型。机组目录、容量和监测读数来自 [data.json](../../src/screens/wind/data.json)。新增机组后，选项、面板和详情会读取该机组的数据。

容量单位为 MW。面板功率 `power` 与发电参数中的有功功率 `active` 是两项独立的演示读数，均以 kW 计。风速用 m/s，风向用 [0, 360) 度，温度用摄氏度，`day`、`month`、`year` 用万 kWh，负荷用百分比，转速用 rpm。`trendScale` 是共享演示趋势的倍率，`rotorPhase` 是参考模型的起始角度，单位为弧度。制造商、型号及部件说明采用参考模型示例。[批量导入](../adding-a-screen.md#批量导入-csv)

支持拖动环绕、滚轮缩放、部件点选、启停、线框、拆解、流光、自动环绕与冷光。聚焦模型后方向键旋转、`+/-` 缩放、`R` 复位。对话框支持 Escape 关闭和焦点返回。

渲染细节与性能记录见 [架构](../architecture.md)、[性能](../performance.md)。所有数值和操作为模拟；不是生产控制系统。机组隐藏结构按示意构建，使用项目自己的 VIZLAB 品牌。
