# 组件层级与 Hook 专项治理清单

本清单对应 [第三阶段补充治理计划](plans/phase-3-component-depth-and-hooks.md) 第 8 节终版交付要求，系统沉淀 `modules/device-manager-ui` 在 **Wave 1 → Wave 2（2A–2D）→ Wave 3（3A–3D + 终验）** 期间的入口深度收口、超深路径处置与留存依据、高频操作 C/F/R 跳数对照、独立复核缺陷闭环台账，以及原 23 个大型 Hook 最终分类与平级扇出架构。

关联文档：

- [第三阶段治理主计划](plans/phase-3-component-depth-and-hooks.md)
- [Wave 1–3D 治理复盘与多 Agent 协作规范](Wave治理复盘与协作规范.md)
- [产品与设备业务模块架构规范](业务模块架构规范.md)
- [标准业务开发样板](标准业务开发样板.md)
- [产品与设备组件治理清单](产品与设备组件治理清单.md)
- [历史兼容与剩余问题](历史兼容与剩余问题.md)
- [第三阶段验证记录](第三阶段验证记录.md)
- [TraceLog 语义对照设计记录](plans/trace-log-parity.md)

---

## 1. 全阶段结构量化总览

下表汇总同一套扫描口径下从第三阶段原始基线到 Wave 3 终验的实测演进（原始基线与初版报告保持只读未覆写，Wave 1 起启用补齐后的 4 类入口、纯转出折叠及 `api.ts`/`*.service.ts` 分层规则）：

| 维度 | 第三阶段原始基线（`architecture-baseline.json`） | 初版收口（`architecture-report.json`） | Wave 1 起点（新扫描器基线） | Wave 2 收口（2D 后） | Wave 3 终验（当前实测） | 净变化（相对 Wave 1 起点） |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 覆盖源码数（`sources`） | 953 | 1,234 | 1,235 | 1,259 | **1,277** | +42（平级域模块 + 纯工具 + 领域服务） |
| 组件总数（`components`：Vue / TSX / JSX） | 449（445/4/0） | 473（457/16/0） | 474（458/16/0） | 475（459/16/0） | **475（459/16/0）** | +1（未因去 300 行限制出现膨胀） |
| 超 300 行组件（`componentsAbove300`，Info 观察） | 70 | 0 | 0 | 2 | **3** | +3（均属反碎片化内聚组件，见第 7 节） |
| 短组件数（`<120L`） / 单消费者短组件审查候选 | — | — | 339 / 137 | 335 / 135 | **335 / 135** | -4 / -2 |
| 组件直接导入 API 文件 / 调用数 | 94 / 256 | 0 / 0 | 0 / 0 | 0 / 0 | **0 / 0** | 保持 0 |
| API 逆向依赖（`upwardApiImports`） | 1 | 0 | 2 | 0 | **0** | **-2（清零）** |
| Utils 逆向依赖（`upwardUtilsImports`） | — | — | 3 | 0 | **0** | **-3（清零）** |
| 同步循环（模块 / Hook） | 2 / — | 0 / — | 0 / 0 | 0 / 0 | **0 / 0** | 保持 0 |
| 跨模块私有导入 / 旁路（`bypasses`） | 0 / 2 | 0 / 0 | 0 / 0 | 0 / 0 | **0 / 0** | 保持 0 |
| 确定性违规总数（`definiteIssues`） | 457 | 0 | 5 | 0 | **0** | **-5（清零）** |
| 显式 `any` 总数（涉及文件数） | 2,041（235） | 1,176（137） | 1,176（137） | 1,114（135） | **1,054（130）** | **-122（-7 文件）** |
| 公共组件使用（具名导入 / 全局模板） | 354 / 241 | 368 / 246 | 368 / 248 | 387 / 261 | **389 / 261** | +21 / +13 |
| 相似实现候选（`template-structure` / `request-shape`） | 5 | 5（1/4） | 5（1/4） | 4（1/3） | **3（1/2）** | -2 |
| 外部跨模块消费者 | 114 | 114 | 114 | 115 | **115** | +1（115 条跨模块引用，涉及 55 个来源文件、42 个目标，静态入口保持完整；运行时跨仓边界见 [历史兼容与剩余问题](历史兼容与剩余问题.md)） |
| 人工审查候选（`reviewCandidates`） | 384 | 262 | 613 | 632 | **618** | +5（分类统计见第 7 节，核心 23 文件逐项台账见第 6 节；静态汇总不代表对全部 618 条逐项免审） |

---

## 2. 四类入口 + 旧七入口依赖基线与最终实测收口表

按计划第 3.2 与 4.2 节定义，同步保留**旧七入口（历史对照）**与**四类完整入口（真实路由、动态注册、公开注册、动态 Tab）**，每格依次记录 `路径数 / 静态最大层数 / 折叠纯转出后实际最大层数 / 静态超 5 层数 / 实际超 5 层数`。各组入口存在共享子树，**严禁跨组相加**。

### 2.1 五组入口汇总演进

| 入口组 | 入口数 | Wave 1 起点（`before.json`） | Wave 2 收口（2D 后） | Wave 3 终验（实测） | 收口变化 |
| --- | ---: | --- | --- | --- | --- |
| **旧七入口（`legacySeven`，历史对照）** | 7 | `173 / 10 / 10 / 68 / 68` | `179 / 7 / 7 / 30 / 30` | **`179 / 7 / 7 / 30 / 30`** | 最大深度 `10 → 7`，超深 `68 → 30`（**-38**） |
| **真实路由入口（`routeEntries`）** | 7 | `177 / 11 / 11 / 92 / 92` | `183 / 8 / 8 / 65 / 65` | **`183 / 8 / 8 / 65 / 65`** | 最大深度 `11 → 8`，超深 `92 → 65`（**-27**） |
| **动态注册入口（`dynamicRegistrations`）** | 1 | `1 / 1 / 1 / 0 / 0` | `1 / 1 / 1 / 0 / 0` | **`1 / 1 / 1 / 0 / 0`** | 保持 0 超深 |
| **公开注册入口（`publicRegistrations`）** | 35 → 38 | `278 / 10 / 10 / 77 / 74` | `289 / 7 / 7 / 32 / 32` | **`289 / 7 / 7 / 32 / 32`** | 最大深度 `10 → 7`，超深 `77 → 32`（**-45**） |
| **已知动态 Tab（`dynamicTabs`）** | 32（全解析） | `209 / 8 / 8 / 39 / 39` | `207 / 7 / 7 / 29 / 29` | **`207 / 7 / 7 / 29 / 29`** | 最大深度 `8 → 7`，超深 `39 → 29`（**-10**） |

> 动态覆盖率实测：`resolved: 32`、`manualConfirmed: 0`、`pending: 0`（[Instance/Detail/asyncComponent.ts](../views/device/Instance/Detail/asyncComponent.ts) 21 项 + [Product/Detail/asyncComponent.ts](../views/device/Product/Detail/asyncComponent.ts) 11 项全部静态解析）。

### 2.2 逐入口实测明细（Wave 1 起点 → Wave 3 终验）

| 组别 | 入口文件 / 注册键 | Wave 1 起点 | Wave 3 终验 | 结论 |
| --- | --- | --- | --- | --- |
| 旧七 / 路由 | [views/device/Product/index.vue](../views/device/Product/index.vue) | `7 / 3 / 3 / 0 / 0` | `7 / 3 / 3 / 0 / 0` | 达标（≤5） |
| 旧七 / 路由 | [views/device/Product/Detail/index.vue](../views/device/Product/Detail/index.vue) | `3 / 3 / 3 / 0 / 0` | `3 / 3 / 3 / 0 / 0` | 达标（动态 Tab 另列） |
| 旧七 / 路由 | [views/device/Instance/index.vue](../views/device/Instance/index.vue) | `13 / 6 / 6 / 2 / 2` | **`13 / 5 / 5 / 0 / 0`** | **Wave 2D 压平清零** |
| 旧七 / 路由 | [views/device/Instance/Detail/index.vue](../views/device/Instance/Detail/index.vue) | `6 / 4 / 4 / 0 / 0` | `6 / 5 / 5 / 0 / 0` | 达标（直引 `InklingModal`/`InklingDevice` 显露既有层） |
| 旧七 | [views/device/list/unified/index.vue](../views/device/list/unified/index.vue) | `29 / 6 / 6 / 2 / 2` | **`29 / 5 / 5 / 0 / 0`** | **Wave 2D 压平清零** |
| 旧七 / 公开注册 | [views/device/list/components/IotDeviceDetailView.vue](../views/device/list/components/IotDeviceDetailView.vue) | `111 / 10 / 10 / 64 / 64` | **`117 / 7 / 7 / 30 / 30`** | 最大深度降 3 层，剩余 30 条逐类登记 |
| 旧七 | [views/device/components/Metadata/index.vue](../views/device/components/Metadata/index.vue) | `4 / 3 / 3 / 0 / 0` | `4 / 3 / 3 / 0 / 0` | 达标（≤5） |
| 真实路由（补） | [views/device/list/Detail/index.vue](../views/device/list/Detail/index.vue) | `111 / 11 / 11 / 83 / 83` | **`117 / 8 / 8 / 62 / 62`** | 最大深度 `11 → 8`，含外层路由外壳 +1 |
| 真实路由（补） | [views/device/list/unified/Page.vue](../views/device/list/unified/Page.vue) | `29 / 7 / 7 / 7 / 7` | **`29 / 6 / 6 / 3 / 3`** | Wave 2D 压减 4 条，余 3 条共享分类树 |
| 真实路由（补） | [views/device/overview/index.vue](../views/device/overview/index.vue) | `8 / 5 / 5 / 0 / 0` | `8 / 5 / 5 / 0 / 0` | 达标（≤5） |
| 动态注册（补） | [views/device/list/unified/BatchPage.vue](../views/device/list/unified/BatchPage.vue) | `1 / 1 / 1 / 0 / 0` | `1 / 1 / 1 / 0 / 0` | 达标（经 `device-list-batch:tabs` 挂载） |
| 公开注册（超深项） | `components/IotDeviceDetailView`（见上）与 `components/IotDeviceAccessDetailTab` | `111 / 10 / 10 / 64 / 64` 与 `31 / 8 / 7 / 9 / 6` | **`117 / 7 / 7 / 30 / 30`** 与 **`30 / 6 / 6 / 2 / 2`** | 其余 36 项公开注册超深均为 **0**（含 `UnifiedDeviceList`、`InstancePage` 均 `2 → 0`；首期静态超深 `64+2+9+2=77`、折叠后 `64+2+6+2=74`） |
| 动态 Tab（超深项） | `Instance.Parsing`、`Product.DataAnalysis` | 各 `11 / 6 / 6 / 2 / 2` | **各 `10 / 5 / 5 / 0 / 0`** | **Wave 2B 压平清零** |
| 动态 Tab（超深项） | `Instance.AlarmConfig`、`Product.AlarmConfig` | 各 `42 / 8 / 8 / 15 / 15` | **各 `42 / 7 / 7 / 12 / 12`** | Wave 2A 各降 3 条，余 12 条共用规则编辑器 |
| 动态 Tab（超深项） | `Instance.Firmware`、`Product.Firmware` | 各 `3 / 6 / 6 / 2 / 2` | 各 `3 / 6 / 6 / 2 / 2` | 详情 `showPosition=detail` 下新增按钮静态不可达 |
| 动态 Tab（超深项） | `Instance.Running` | `9 / 6 / 6 / 1 / 1` | `9 / 6 / 6 / 1 / 1` | 传统属性历史按需打开共享 `ValueRender` 详情 |

---

## 3. 原 68 条与新增超深路径处置及留存依据

### 3.1 原 68 条超深静态路径最终归宿

第三阶段原始基线在旧七入口下共有 **68 条**超 5 层静态路径（`L01–L68`），逐批收口结果如下：

| 首次达标批次 | 原编号数 | 对应原编号 | 压平动作与依据 |
| --- | ---: | --- | --- |
| **Wave 2A** | **9** | `L42, L44, L54, L58–L60, L64–L66` | 消除 `IotDeviceAlarmConfigTab.vue`（12L）与 `IotDeviceAlarmTab.vue`（8L）纯壳包装，回并通知配置单消费者碎片、删除不可达 `DeviceAlarmSelectionSummary` |
| **Wave 2B** | **30** | `L05, L08–L09, L13–L14, L19, L24–L30, L32–L34, L38, L40, L43, L45, L50–L53, L56–L57, L61, L63, L67–L68` | `IotDeviceDefaultDetailContent` 并入 [IotDeviceDetailView.vue](../views/device/list/components/IotDeviceDetailView.vue)，回并 Modbus `MappingPoints` / `CodecFields` / `DecodedPayload` 并移除 `common/ModbusMapping.vue` 纯转出壳 |
| **Wave 2C** | **0** | — | 本批专注解耦 Agent/元数据文件依赖闭包（157 → 2）与移除 8 行兼容转出，不改页面组件树 |
| **Wave 2D** | **4** | `L01–L04` | 删除 `Import/product.vue`（60L），导入/导出直引 [IotAddDeviceProductStep.vue](../views/device/list/components/IotAddDeviceProductStep.vue)，两入口各 2 条分类树链 `6 → 5` |
| **合计达标（≤5 层）** | **43** | — | 占原 68 条的 **63.2%** |
| **登记留存（仍 >5 层）** | **25（去重 24 条）** | `L06–L07, L10–L12, L15–L18, L20–L23, L31, L35–L37, L39, L41, L46–L49, L55, L62` | `L21`/`L22` 在 2B 汇入同一 `MappingCell`；去重后 24 条（子设备 5 + 解析 7 + 属性规则 12）叠加 Wave 2A 前已存在的工况概览 6 条（`O01, O04–O08`）构成旧七入口剩余 **30 条** |

### 3.2 剩余超深路径分类留存依据（零未解释例外）

| 入口与分支 | 旧七 / View 剩余 | 真实路由剩余 | 留存依据（架构复用与生命周期边界） |
| --- | ---: | ---: | --- |
| **统一详情 · 属性规则** | 12 | 32 | 产品、传统设备与统一详情三处共用 [PropertyRulesPanel.vue](../views/device/components/PropertyRules/PropertyRulesPanel.vue) 与 [DeviceAlarmNotificationConfig.vue](../views/device/alarm/components/DeviceAlarmNotificationConfig.vue)，保留独立人员搜索分页/焦点、动作图、公式编辑与授权缓存边界 |
| **统一详情 · 子设备新增** | 5 | 10 | 多入口复用 [IotAddDeviceDrawer.vue](../views/device/list/components/IotAddDeviceDrawer.vue)，保留分步选择、安装进度、模板卡片及跨页复用的 [ProductCategoryTree.vue](../views/device/Product/components/ProductCategoryTree.vue) / [IotTreeNodeRow.vue](../components/IotTreeNodeRow.vue) |
| **统一详情 · 协议解析与调试** | 7 | 10 | 编解码共享帧详情与复用控件（`MappingCell`、`MappedPayload`、`ByteCell`），映射表格、回填确认与脚本调试各自持有独立状态 |
| **统一详情 · 概览** | 6 | 8 | `DeviceOverview` 两处复用，告警、属性聚合、趋势与通信观测相互独立，共享时间展示 |
| **统一详情 · 事件详情** | 0 | 1 | `list/Detail/index.vue` 路由外壳 +1 层；事件分页与详情抽屉各持状态，事件与属性共用只读值 [IotDeviceHistoryValue.vue](../views/device/list/components/device-detail/IotDeviceHistoryValue.vue) |
| **统一详情 · Inkling 映射** | 0 | 1 | 2D 删除 2 行 `index.ts` 转出直引后显露既有 6 层链（路由 → View → 页头 → [DeviceIdMapping.vue](../views/device/Instance/Detail/components/DeviceIdMapping.vue) → [InklingModal](../views/device/Instance/Detail/Info/components/InklingModal/index.vue) → [InklingDevice](../views/device/components/InklingDevice/index.vue)）；与压平属性历史内窗（`6 → 5`，-1）净抵消，保留多入口复用与独立保存边界 |
| **统一列表路由（`list/unified/Page.vue`）** | 0 | 3 | 保留路由分发壳 + 导入/导出/新增抽屉各自独立操作会话 + 共享分类树/树行（`IotTreeNodeRow` 为纯展示叶子） |
| **公开注册（`IotDeviceAccessDetailTab`）** | — | 2（公开注册组） | 接入详情页内协议解析分类树与字节网格各 1 条（6 层），跨仓由 `edge-master-ui` 消费，保留独立注册契约 |
| **动态 Tab（29 条）** | — | 29（动态 Tab 组） | `Instance/Product.AlarmConfig` 各 12 条（共用规则编辑器）、`Instance/Product.Firmware` 各 2 条（详情 `showPosition=detail` 下新增入口静态不可达）、`Instance.Running` 1 条（按需查看历史值详情）；其余 27/32 动态 Tab 超深均为 **0** |

---

## 4. Wave 2A–3D 高频操作改前 / 改后 C / F / R 跳数总对照

口径统一遵循计划第 1 节与第 4.2 节：**C** 为真实业务组件层数（目标 ≤5，纯展示叶子 `+叶1` 另列，纯工具记 `—`），**F** 为事件处理函数到 API/状态写入的业务调用跳数（常规 ≤3，>4 逐项审查），**R** 为从入口定位修改所需的跨文件阅读跳数（常规 ≤5，≥8 逐条处置）。

| 批次 | 代表性高频操作 | 改前 C/F/R | 改后 C/F/R | 收敛结果与审查依据 |
| --- | --- | --- | --- | --- |
| **2A** | 设备详情进入属性规则 / 告警记录 | `5/3/7`、`5/3/7` | **`4/3/6`**、**`4/3/6`** | 去双层详情壳，保留宿主授权与按设备重建会话 |
| **2A** | 规则卡片保存与确认恢复继承 | `6/2/8` | **`5/2/7`** | 编辑器管草稿，Service 区分 `PUT` 与 `DELETE` |
| **2A** | 行内切换渠道 / 人员搜索 / 已选回填 | `8/2/8`、`10/2/11`、`10/3/12` | **`6/2/6`**、**`7/2/9`**、**`7/3/10`** | 合并单消费者碎片；余留独立人员选择器分页与跨页共享授权缓存（已逐条复核） |
| **2A** | 全局表单切换渠道 / 人员搜索 / 回填 | `5/2/5`、`7/2/8`、`7/3/9` | **`4/2/4`**、**`5/2/7`**、**`5/3/8`** | 复用公共摘要与授权缓存 |
| **2B** | 接入详情查询配置与凭证 | `5/3/7` | **`4/3/6`** | 消除非接入页隐藏预载（请求累计 0/1/1/2） |
| **2B** | Modbus 初始化点位 / 新增 / 写编码类型 | `6/2/9`、`7/0/9`、`10/0/10` | **`5/1/6`**、**`5/0/6`**、**`7/1/8`** | 消除重复 GET，回并三处碎组件并收口 `MappingCell` 只读意图（含联动 F2/R9 已复核） |
| **2B** | Modbus 自动解码 / 字节展示 / 离开保存 | `8/2/11`、`10/1/10`、`4/2/11` | **`7/2/8`**、**`8/1/7`**、**`3/2/9`** | 保留独立解码会话与共用 `ByteCell`/离开守卫（已复核） |
| **2C** | 传统详情引用 Hook 运行时依赖闭包 | `157 文件 / 18 API / 124 core` | **`2 文件 / 0 API / 0 core`** | 纯元数据工具 [deviceMetadata.ts](../views/device/agentTools/deviceMetadata.ts) 彻底解耦 2,167 行 `clientTools.ts` |
| **2C** | 传统标量聚合 / 生成记录流 | `—/1/3`、`—/1/4` | **`—/1/2`**、**`—/1/3`** | 移除 8 行聚合兼容转出，四入口共用分页与回执校验（复杂补查/轨迹支线 F5–F8 已逐条登记） |
| **2D** | 传统列表导入 / 导出分类树筛选与选卡 | 树 `5/5/7`、导入选卡 `4+叶1/3/5`、导出选卡 `4+叶1/3/4` | **树 `4/5/6`、导入选卡 `3+叶1/3/5`、导出选卡 `3+叶1/3/4`** | 删除 `Import/product.vue`，收编进 [useIotDeviceProductPicker.ts](../views/device/list/hooks/useIotDeviceProductPicker.ts) |
| **2D** | 统一列表批量导入分类树 / 插件多选 `InklingDevice` | 树 `6/5/8`、勾选 `5/1/6` | **树 `5/5/7`、勾选 `4/1/4`** | 去 `index.ts` 与 `InklingDeviceItem`，组合查询归 [services/inklingDevice.ts](../services/inklingDevice.ts) |
| **2D** | 详情 `InklingModal` 单选与保存 / 属性历史查看 | 单选 `5/0/7`、保存 `3/1/5`、查看 `5+叶1/1/6` | **单选 `4/0/4`、保存 `3/1/4`、查看 `4+叶1/1/5`** | 压平属性历史弹窗套弹窗为单窗单行展开 |
| **3A** | 统一详情首屏加载 / 实时订阅 / 启停删除 / 标签 | `2/3/3`、`2/3/3`、`4/2/4`、`4/3/5` | **`2/3/4`**、**`2/3/4`**、**`4/2/5`**、**`4/3/6`** | 主 Hook 单层扇出至 6 个平级域，各操作 `R +1` 但全部 `R ≤ 6` 且状态所有权唯一 |
| **3B** | 传统详情首屏加载 / AI 助手注册 / 路由 Tab / 头部动作 | `1/3/3`、`1/3/4`、`2/2/4`、`2/2/3` | **`1/3/4`**、**`1/3/5`**、**`2/2/5`**、**`2/2/4`** | 主 Hook 单层扇出至 4 个平级域 + 2 纯工厂，全部 `R ≤ 5` |
| **3C** | 设备工作台首屏刷新 / 消息与告警趋势 / 排行与最新翻页 | 首屏 `2/3–4/4`、消息 `3/2/4`、告警趋势 `4/2/4`、排行翻页 `5/0/3`、最新翻页 `5/1/4` | **首屏 `2/3–4/4`、消息 `3/2/4`、告警趋势 `4/3/4`、排行翻页 `5/1/3`、最新翻页 `5/3/4`** | 消除无用 Mock `getWorkbench` 等待，全部 `C ≤ 5`；主路径至服务 `R ≤ 4`（下探 API 为 5、追完整事件发起处最多 7） |
| **3D** | 两套 TraceLog 解析入队与 P2/P3 核心动作 | `5/3/4`（P2/P3 `4–5/3–4/4–5`） | **`5/3/5`**（P2/P3 `4–5/3–4/4–5`） | 共享纯工具 [utils/deviceTraceLog.ts](../utils/deviceTraceLog.ts) 使 `R +1`，消除两套实现语义漂移且 `C/F` 不增 |

> 审查结论：所有代表性高频主操作均无未解释的 ≥8 跳跨文件链路；因平级拆分或共享纯工具引起的 `R +1`（3A/3B/3D）均未拉高 `C/F` 并显著降低了状态写入点分散度与重复实现风险。

---

## 5. Wave 1 P0 与 Wave 2C–3D 独立复核闭环缺陷总台账

### 5.1 Wave 1 的 7 项 P0 运行时缺陷闭环

全部 7 项均按“先补失败复现测试 → 最小修复 → 真实挂载/异步回归验证”推进（注：下文 Wave 1 定向 `124/124` 与 `dd-hidden-access` 请求 `20 → 10` / `5 → 0` 数据溯源于 [主计划第 6 节 Wave 1 完成记录](plans/phase-3-component-depth-and-hooks.md#6-执行进度与跨对话恢复清单)，归档目录 `phase3-wave1-20261218` 中未单独留存可独立重算该定向子集的原始日志文件）：

| 编号 | 落点文件 | 隐患事实 | 修复方案与验证证据 |
| --- | --- | --- | --- |
| **P0-1** | [IotDeviceDetailView.vue](../views/device/list/components/IotDeviceDetailView.vue) + [IotDeviceAccessGuidePane.vue](../views/device/list/components/device-detail/IotDeviceAccessGuidePane.vue) | 非 `access` 页签隐藏挂载完整 `IotDeviceAccessDetailTab`，触发无效接入配置与凭证请求 | 移除隐藏挂载与零消费 `overviewAccessSummary`；`dd-hidden-access` 实测请求总数 `20 → 10`，非接入页与切回概览请求均 `5 → 0` |
| **P0-2** | [useIotDeviceAccessDetail.ts](../views/device/list/hooks/useIotDeviceAccessDetail.ts) | 多路异步加载接入配置与凭证缺少设备身份与请求代次校验 | 引入请求会话代次校验，快切设备/重复刷新旧响应不回写也不清掉新 `loading` |
| **P0-3** | [useIotDeviceAccessSessions.ts](../views/device/list/components/device-detail/useIotDeviceAccessSessions.ts) | 全局单布尔 `requesting` 锁在切设备时阻塞新设备且旧结果仍可回写 | 改为按设备身份 + 请求代次失效，旧请求既不阻塞新设备也不回写 |
| **P0-4** | [useIotDeviceDetailView.ts](../views/device/list/hooks/useIotDeviceDetailView.ts) | 待办/命令操作缺保护与 `try/finally`、重复展开 `...parentDeviceLink`、返回 18 个冗余字段 | 补齐操作锁、`try/finally` 与切设备保护，清理重复展开并分类收窄冗余返回（Wave 3A 进一步平级拆解） |
| **P0-5** | [views/device/list/services/iotDevice.service.ts](../views/device/list/services/iotDevice.service.ts) | Service 在页面校验前写入模块级单例状态 | 隔离会话状态边界，消除跨会话串写 |
| **P0-6** | [useIotDeviceWorkbench.ts](../components/useIotDeviceWorkbench.ts) + [useIotDeviceAlarmOverview.ts](../components/useIotDeviceAlarmOverview.ts) | 工作台与告警概览趋势/排行/翻页缺请求代次保护 | 分资源补齐请求代次与筛选快照保护（Wave 3C 进一步移除无用 Mock 等待并平级拆解） |
| **P0-7** | [useDeviceInstanceDetail.ts](../views/device/Instance/Detail/useDeviceInstanceDetail.ts) | 卸载时无条件清空共享 `instanceStore.current`，缺少 KeepAlive 停用/恢复保护 | 引入最后写入者所有权校验与回调代次，补齐 KeepAlive 停用/恢复与交替卸载测试（Wave 3B 进一步以 WeakMap 租约加固） |

### 5.2 Wave 2C–3D 冷启动独立复核检出、闭环与保留项总台账

| 批次 | 复核轮次与模式 | 原始检出总数 | 已闭环修复 | 保留项与重新启用条件 |
| --- | --- | --- | --- | --- |
| **Wave 2C 事后复核** | 3 份独立只读复核报告（`review-a-metadata` 0/4、`review-b-aggregate` 1/7、`review-c-lifecycle` 1/4） | **2 P0 + 15 P1**（`B01`、`C0-1` + `A1–A4`、`B02–B08`、`C1-1–C1-4`；注：只读保留的 [Wave治理复盘与协作规范.md](Wave治理复盘与协作规范.md) 第 2.2 节沿用早期 `2 P0 + 11 P1` 简记，精确映射以本表与三份原始报告为准） | **设备侧完全闭环 2 P0 + 12 P1**（`B01`、`C0-1`、`A2–A4`、`B02–B07`、`C1-1–C1-3`）+**设备侧已修 2 P1**（`A1` 设备侧回执、`B08` 设备侧 2,040 行阈值与注释）；Agent 工具测试 `224 → 281` | **跨仓/只读保留 3 项边界**：① `C1-4`（`edge-master-ui` 网关动态 `tabs` 缺失，属只读跨仓既有存量）；② `A1` Core 侧 `clientToolResultDelivery.ts` 原始值回执；③ `B08` Core 侧 `model-evidence` 文件落盘策略（后两项留 Core 后续治理） |
| **Wave 2D** | 独立只读复核 + 真实浏览器夹具 | **0 P0 + 4 P1 + 4 P2** | **已修 4 P1 + 3 P2**（`P2-1`、`P2-3`、`P2-4`）；修复停用遮罩残留、插件保存未冻结勾选、刷新同 ID 未同步行、`{ status: 200, success: false }` 显式失败被覆盖；定向 `229/229` + 修正后浏览器夹具 `37/37` | **保留 1 项 P2（`P2-2`）**：[useIotDevicePropertyCards.ts](../views/device/list/hooks/useIotDevicePropertyCards.ts) 切设备仅重置历史弹窗未关闭设置弹窗且提交读取当前设备 ID，复现跨设备写入（`probes-after-fix.log`）。因 Wave 3D 核验对应入口无活动路由/注册消费，列为保留入口已知风险；**重新启用前提**：为设置弹窗补齐切设备/停用关闭及提交前设备身份快照校验 |
| **Wave 3A** | 3 轮冷启动独立只读复核 | **4 P0 + 17 P1 + 3 P2**（首轮 3 P0 + 10 P1 + 3 P2，二轮 `R0` P0 + `R1–R7` 7 P1） | **全部闭环（终审 0 P0 / 0 P1 残留）**：修复 B 迟到 `instanceStore.refresh` 覆盖已激活 A、同设备刷新吞启停结果、快照覆盖推送、停用态 Teleport 与后台提示；新增 [deviceDetailPeerModules.test.mjs](../tests/deviceDetailPeerModules.test.mjs)（`86` 项） | 无 P0/P1 残留 |
| **Wave 3B** | 2 轮冷启动独立只读复核 | **2 P0 + 6 P1 + 6 P2** | **已修 2 P0 + 6 P1 + 5 P2**（`P2-2–P2-6`）；修复失权旧 ref 越权写他机、A 的 AI 工具串读嵌入页 B 模型、子页回写丢 WS、离开确认一次性票据与恢复路由同步；新增 [deviceInstanceDetailPeerModules.test.mjs](../tests/deviceInstanceDetailPeerModules.test.mjs)（`75` 项） | **保留 1 项 P2（`P2-1`）**（存量配置热更新沿用既有触发口径）及二轮披露的两项非阻塞兼容边界（首查期外部普通 `instanceStore.refresh` 抢先完成、单参数 `refresh` `Promise<void>` 兼容声明） |
| **Wave 3C** | 2 轮冷启动独立只读复核 | **0 P0 + 0 P1 + 2 P2** | **全部闭环（2 P2 关闭）**：修复 KeepAlive 恢复后最新告警页越界与切换范围短暂配旧曲线；工作台测试 `16 → 31` + 浏览器夹具 `23/23`（Mock 调用 `5 → 0`） | 无 P0/P1/P2 残留 |
| **Wave 3D** | 2 轮冷启动独立只读复核 | **0 P0/P1 残留**（首轮检出 5 处 P3 迟到回执风险） | **5 处迟到回执风险全部闭环**：补齐连接健康、子设备绑定、文件管理、编解码模拟器、脚本透传 `restore` 跨设备迟到回执保护；定向 `64/64` 通过 | `useCodecSimulator` / `useRemoteDesktopPanel` / `useBrowserPanel` 当前消费树未包 `KeepAlive`；若未来引入 `KeepAlive` 须补 `activated`/`deactivated` 边界 |

---

## 6. 原 23 个大型 Hook 最终分类、处置结论与平级扇出架构

### 6.1 单层扇出平级领域架构图（Wave 3A / 3B / 3C）

```mermaid
flowchart TD
  subgraph W3A["Wave 3A · 统一设备详情（Wave 1 1,750L / 3A 前 1,272L -> 主协调 159L）"]
    A0["useIotDeviceDetailView.ts (159L 主协调)"]
    A1["useIotDeviceDetailSession.ts (身份与主加载)"]
    A2["useIotDeviceDetailRealtime.ts (实时快照与WS订阅)"]
    A3["useIotDeviceDetailNavigation.ts (6组Tab与扩展)"]
    A4["useIotDeviceDetailActions.ts (启停删除/命令/待办)"]
    A5["useIotDeviceDetailTags.ts (标签保存锁与溢出)"]
    A6["useIotDeviceLegacyMetadataBridge.ts (旧Store桥接)"]
    AU["iotDeviceDetailPresentation.ts (纯Utils)"]
    AS["iotDeviceDetailTags.service.ts (批量标签Service)"]
    A0 --> A1
    A0 --> A2
    A0 --> A3
    A0 --> A4
    A0 --> A5
    A0 --> A6
    A5 --> AS
    A1 --> AU
    A2 --> AU
  end

  subgraph W3B["Wave 3B · 传统设备详情（Wave 1 1,381L / 3B 前 1,461L -> 主协调 160L）"]
    B0["useDeviceInstanceDetail.ts (160L 主协调)"]
    B1["useDeviceInstanceDetailSession.ts (主加载/订阅/Store租约)"]
    B2["useDeviceInstanceDetailAgent.ts (AI助手4阶段会话)"]
    B3["useDeviceInstanceDetailNavigation.ts (Tab守卫与扩展)"]
    B4["useDeviceInstanceDetailHeader.ts (头部编辑与动作锁)"]
    BC["deviceInstanceDetailAgentConfig.ts (纯配置工厂)"]
    BP["deviceInstanceDetailPresentation.ts (纯展示工厂)"]
    B0 --> B1
    B0 --> B2
    B0 --> B3
    B0 --> B4
    B2 --> BC
    B3 --> BP
    B4 --> BP
  end

  subgraph W3C["Wave 3C · 设备工作台（Wave 1 958L / 3C 前 982L -> 主协调 162L）"]
    C0["useIotDeviceWorkbench.ts (162L 主协调)"]
    C1["useIotDeviceOverviewMetrics.ts (真实摘要与两路趋势)"]
    C2["useIotDeviceAlarmOverview.ts (告警统计/趋势/排行/分页)"]
    C3["useIotDeviceWorkbenchLayout.ts (视图/抽屉/布局草稿)"]
    CU["iotDeviceWorkbench*.ts (纯工厂与指标组装)"]
    C0 --> C1
    C0 --> C2
    C0 --> C3
    C0 --> CU
    C3 --> CU
  end
```

### 6.2 原 23 个大型文件逐项最终处置台账

| 级别 | 原始文件 | Wave 1 起点行数 | 终验实测行数 | 终验审查候选 | 最终处置与留存依据 |
| --- | --- | ---: | ---: | --- | --- |
| **P1** | [useIotDeviceDetailView.ts](../views/device/list/hooks/useIotDeviceDetailView.ts) | 1,750 | **159** | **0** | Wave 3A 单层扇出拆为 6 个平级域 Hook + 1 纯 Utils + 1 批量标签 Service；显式 `any` 归零 |
| **P1** | [useDeviceInstanceDetail.ts](../views/device/Instance/Detail/useDeviceInstanceDetail.ts) | 1,381 | **160** | **0** | Wave 3B 单层扇出拆为 4 个平级域 Hook + 2 纯工厂 + WeakMap Store 租约；触及 8 文件显式 `any` 与审查候选均归零 |
| **P2** | [useIotDeviceWorkbench.ts](../components/useIotDeviceWorkbench.ts) | 958 | **162** | **0** | Wave 3C 移除无用 Mock 等待、收窄 14 个未消费返回（`85 → 71`），拆为 3 个平级域 + 2 纯工厂 |
| **P2** | [useIotDeviceTraceLog.ts](../views/device/list/components/device-detail/useIotDeviceTraceLog.ts) | 665 | **347** | 3（`large-hook-function`、`mixed-async-resources`、`explicit-any:3`） | Wave 3D 抽取共享纯工具 [utils/deviceTraceLog.ts](../utils/deviceTraceLog.ts)，保留列表详情独立队列、RAF、WS 主题与 `onScopeDispose` |
| **P2** | [useDeviceTraceLog.ts](../views/device/Instance/Detail/DeviceAccess/composables/useDeviceTraceLog.ts) | 561 | **338** | 3（`large-hook-function`、`mixed-async-resources`、`explicit-any:3`） | Wave 3D 共用 [utils/deviceTraceLog.ts](../utils/deviceTraceLog.ts)，保留传统详情独立订阅主题与调用方生命周期 |
| **P2** | [useIotDeviceAssetFilters.ts](../views/device/list/hooks/useIotDeviceAssetFilters.ts) | 575 | **591** | 1（`large-hook-function`） | 保留单一筛选会话（草稿/已应用条件/路由同步/候选代次），补齐四问中文注释 |
| **P2** | [useIotAddDeviceDrawer.ts](../views/device/list/hooks/useIotAddDeviceDrawer.ts) | 561 | **633** | 4（含 `explicit-any:1`） | 保留跨步骤抽屉内聚（步骤/草稿/安装进度/提交锁），补齐会话代次与防重入注释 |
| **P2** | [useDeviceAlarmPage.ts](../views/device/alarm/hooks/useDeviceAlarmPage.ts) | 545 | **505** | 2 | 保留告警页面会话（列表/权限/编辑弹窗草稿分离，Service 负责 API 组装），补齐注释 |
| **P2** | [useInstanceDeviceAccess.ts](../views/device/Instance/Detail/DeviceAccess/composables/useInstanceDeviceAccess.ts) | 513 | **597** | 4（含 `explicit-any:7`） | 保留接入领域会话（`accessEpoch`/停用恢复/统一释放），不拆串行子 Hook |
| **P2** | [useTraceDebugPanel.ts](../views/device/Instance/Detail/DeviceAccess/composables/useTraceDebugPanel.ts) | 502 | **528** | 3（含 `explicit-any:44`） | 保留调试面板单一契约（草稿/结果/Trace match/代次隔离），补齐注释 |
| **P3** | [useIotDeviceConnectionHealth.ts](../views/device/list/components/device-detail/useIotDeviceConnectionHealth.ts) | 436 | **455** | 1（`explicit-any:6`） | Wave 3D 修复设备切换迟到响应与活跃请求集合，职责集中保留 |
| **P3** | [useIotDeviceChildren.ts](../views/device/list/hooks/useIotDeviceChildren.ts) | 432 | **470** | 4（含 `explicit-any:15`） | Wave 3D 补齐真实竞态红测并修复切父设备清空 `busy` 与旧回执，内聚保留 |
| **P3** | [useFileManagerPanel.ts](../views/device/Instance/Detail/Terminal/components/useFileManagerPanel.ts) | 399 | **434** | 3（含 `explicit-any:2`） | Wave 3D 修复主列表竞态，平级子会话负责上传/下载/预览资源释放，保留 |
| **P3** | [useCodecSimulator.ts](../views/device/Instance/Detail/DeviceAccess/composables/useCodecSimulator.ts) | 365 | **385** | 3（含 `explicit-any:19`） | Wave 3D 修复旧设备 debug 回执，登记未来 KeepAlive 包装约束，保留 |
| **P3** | [useIotDeviceCreationDialog.ts](../views/device/list/components/useIotDeviceCreationDialog.ts) | 351 | **374** | 3 | 宿主编排与扩展释放（`onScopeDispose`），职责清晰保留 |
| **P3** | [useRemoteDesktopPanel.ts](../views/device/Instance/Detail/Terminal/components/useRemoteDesktopPanel.ts) | 350 | **354** | 3 | RFB/超时/监听器在断开与卸载统一释放，登记 KeepAlive 约束，保留 |
| **P3** | [useIotDeviceAssetListView.ts](../views/device/list/components/useIotDeviceAssetListView.ts) | 344 | **348** | 2 | 页面一次组合平级子会话，零串行嵌套与反向依赖，保留 |
| **P3** | [useIotDeviceScriptTransparentCodec.ts](../views/device/list/hooks/useIotDeviceScriptTransparentCodec.ts) | 316 | **357** | 3（含 `explicit-any:14`） | Wave 3D 新增 2 个独立红测用例（覆盖 topic/tips/save 与 restore 跨设备迟到回执），保留 |
| **P3** | [usePropertyRuleEditor.ts](../views/device/components/PropertyRules/usePropertyRuleEditor.ts) | 315 | **326** | 3 | 规则草稿/校验/离开守卫职责集中，跨接口编排已入 Service，保留 |
| **P3** | [useBrowserPanel.ts](../views/device/Instance/Detail/Terminal/components/useBrowserPanel.ts) | 313 | **317** | 3（含 `explicit-any:1`） | 代理/iframe/轮询于关闭与卸载释放，登记 KeepAlive 约束，保留 |
| **非 Hook** | [useIot2DeviceTypeMeta.ts](../views/device/shared/device-library/composables/useIot2DeviceTypeMeta.ts) | 317 | **317** | 1（`large-hook-return`） | 无 Vue 响应式状态的 i18n 元数据配置字典；保留原路径与 `hooks/` 历史转出 |
| **孤立核查** | [useIotDeviceConnectionTab.ts](../views/device/list/components/device-detail/useIotDeviceConnectionTab.ts) | 363 | **363** | 1（`large-hook-function`） | 0 ref/watch 纯展示模型；配对 [IotDeviceConnectionTab.vue](../views/device/list/components/device-detail/IotDeviceConnectionTab.vue) 为详情入口候选，不凭静态零引用删除 |
| **孤立核查** | [useIotDevicePropertyCards.ts](../views/device/list/hooks/useIotDevicePropertyCards.ts) | 315 | **336** | 3（含 `explicit-any:5`） | Wave 2D 接管行内详情并随 [IotDevicePropertyCardsTab.vue](../views/device/list/components/device-detail/IotDevicePropertyCardsTab.vue) 保留公开契约；登记保留项 `P2-2`（设置弹窗切设备未关闭可跨设备写入），重新启用前须补齐切设备/停用关闭与提交身份校验 |

---

## 7. 例外与审查候选说明

1. **3 个超过 300 行的内聚组件（Info 观察，非违规）**：
   - [IotDeviceDetailView.vue](../views/device/list/components/IotDeviceDetailView.vue)（304 行）：Wave 2B 回并单消费者正文外壳 `IotDeviceDefaultDetailContent.vue`，消除 91 字段整包状态透传；
   - [UnifiedDeviceResults.vue](../views/device/list/unified/UnifiedDeviceResults.vue)（328 行）：宽屏表格与窄屏卡片共享同一结果模型与勾选状态；
   - [ProductDirectoryResults.vue](../views/device/Product/components/ProductDirectoryResults.vue)（667 行）：产品目录虚拟滚动、分批补查骨架与 KeepAlive 恢复内聚载体。
2. **618 条人工审查候选分布（均为 `review` 级线索，确定性 `error` 为 0）**：
   - `single-consumer-short-component`：135；`explicit-any`：130 文件（1,054 处）；`mixed-async-resources`：110；`large-prop-surface`：106；`large-hook-function`：75；`large-hook-return`：35；`module-component-view-import`：16；`service-vue-state`：8；`request-shape`：2；`template-structure`：1。
   - 其中触及重构的 3A/3B/3C 主协调 Hook 全部 0 审查候选、0 显式 `any`；其余候选中与历史页面/保留边界相关的债务（如 `useTraceDebugPanel` 44 处历史 `any`、根 `services/iotDevice.service.ts` 只读订阅单例兼容）统一纳入 [历史兼容与剩余问题](历史兼容与剩余问题.md) 追踪。
