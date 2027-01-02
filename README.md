# Device Manager UI

## 第三阶段架构与开发参考

- [组件层级与 Hook 专项治理清单](docs/组件层级与Hook专项治理清单.md)汇总 Wave 1–3 终验的四类入口与旧七入口收口、超深路径处置、C/F/R 跳数对照、P0/独立复核缺陷闭环台账与原 23 个大型 Hook 平级扇出架构。
- [Wave 治理复盘与协作规范](docs/Wave治理复盘与协作规范.md)沉淀复杂度复审触发阈值、共享并发原语准入、6 类高危运行时缺陷对抗清单与 Tier 1–3 验收矩阵。
- [产品与设备组件治理清单](docs/产品与设备组件治理清单.md)提供实际入口、依赖与量化扫描对照（含 Wave 1–3 终验增量摘要）。
- [业务模块架构规范](docs/业务模块架构规范.md)说明分层、反碎片化内聚、扁平组合、查询、权限、异步生命周期与复杂度复审规则。
- [标准业务开发样板](docs/标准业务开发样板.md)索引 28 类真实开发场景（含扁平组合、反碎片化内聚、纯工具消重、高信号中文四问注释与平级领域 Hook 生产样板）。
- [物模型与历史设备入口](docs/物模型与历史设备入口.md)记录共享编辑器、继承策略与旧入口兼容边界。
- [历史兼容与剩余问题](docs/历史兼容与剩余问题.md)记录保留入口、Wave 3 终验剩余边界、已知技术债与验证限制。
- [第三阶段验证记录](docs/第三阶段验证记录.md)提供 Wave 1→3 终验全量门禁、中英文双路径回归、全量类型对比、Core 公共组件门禁、浏览器套件与三种生产构建实测汇总。

> **Wave 3 终验口径（2026-12-23）**：已取消 300 行硬限制并完成 Wave 1–3D 全部治理与终验——确定性违规 `0`（API/Utils 逆向 `0`、同步循环 `0`）、显式 `any` 降至 `1,054`（较 Wave 1 起点 `-122`）、旧七入口超深路径由 `68 → 30`（最大 `10 → 7` 层）、中英文模块回归与全量 `vue-tsc` 相对 Wave 3D 同口径新增失败与新增诊断均为 `0`（设备 `vue-tsc` 剩余 `912` 条，较 Wave 1 改前 `967` 净减 `55` 条，跨期增减明细见验证记录）、独立冻结副本下设备模块 / SaaS 宿主 / 私有化宿主三种生产构建全部退出 `0`。剩余跨仓与外部基线边界见 [历史兼容与剩余问题](docs/历史兼容与剩余问题.md)。

## 设备列表查询

设备目录条件与其他查询声明共用 Web Core 的 `conditionValueSearch` 转换布尔、枚举、数值、时间及单位。目录仍负责来源范围、字段引用、支持的操作和状态时长。

产品详情的“设备接入”页复用宿主的页面字段注册。仅在当前产品“接入信息”实际显示“消息协议”时提供字段名称和原有帮助，复合接入按已展开的子网关判断。切换产品、离开当前页或失去查看权限后旧说明失效。协议值、接入地址、参数与密钥不进入字段说明。

统一设备列表的接入入口说明何时沿用当前产品，旧列表只说明实际支持的操作。仅从产品详情进入、同项目、已载产品与详情标识一致且通过权限复核时，才沿用当前产品。新建页按当前可选的启用产品复核，保留后续手选。确认填入名称时优先在名称字段旁展示同一张确认卡。新建表单有修改时由业务页统一确认离开，默认继续编辑。

设备新增表单沿用当前菜单的新增权限。旧入口说明设备名称和所属产品，统一列表仅在选定授权产品、进入基本信息后说明名称。仅当产品明确、名称空白且未手改时，助手可经用户确认在本地填入设备名称。预设名称、手动清空和已有译名均保留，不代填标识、凭据或提交登记。编辑、设备库安装、扩展表单和子设备入口不参与预填。字段帮助不包含表单值。

首页接入引导复用已授权的产品和设备入口。产品查询可按型号或传输协议筛选。仅在核对接入条件时开启 `checkAccess`，多候选由用户选定后再复核项目和产品入口。查询所选产品绑定的网关前和收到结果后，均通过宿主的 `findCurrentMenu` 复核网关入口。旧宿主沿用 `findMenu`，菜单快照无法反映执行中的权限变化。网关不可见、读取失败或字段未返回时，相关条件待核实。助手不创建设备、不修改配置，也不读取连接凭据。

用户自行完成接入后，按所选产品和具体设备重新核对登记、平台已存状态、连接会话及目标时段内的属性上报。目录中的已存状态不能证明此刻仍有连接。当前连接以查询时点的会话回执为准，最近通信时间与最近属性采样时间分别核对。属性快照和详情历史摘要保留来源提供的单位和查询时点，样本的采样时间单列。历史值或空快照不能证明本次接入已有上报或确实没有上报。

快照条数只统计返回的最新值。分时聚合只描述来源返回的时间桶。没有时间桶或桶内没有指标值时，无法据此判断原始采样总数。只有实际返回的数值 0 才能作为该指标的零值。历史与聚合证据保留实际起止和可用的会话时区。历史明细流没有独立的时段总数，交付完成只代表已读记录送达。只有带明确范围的首屏历史查询返回零条且来源总数为零时，才能确认该时段未查到记录。无预期采样频率时不能计算漏报次数。

设备文件预览仅在本地读取表格，按当前列映射重新检查，保留含表头的原行号。表内重复、缺少必填值和产品不符分别标记。使用设备 ID 时只读核对可见目录，已命中、完整返回但未见、尚未核实分别展示。产品比对与设备身份核实相互独立。问题行按全表原行号去重，一行可有多种原因。行号示例截断不影响总数，目录未见也不表示可新增。映射与预览不会启动上传或导入。

产品选择卡分行展示产品名称及可见的型号、传输协议和网关名称。在支持核查记录的对话中，展开执行过程可查看本次已完成的只读检查和查询时点。记录只在当前页面展示，不写入模型输入，也不在重新打开历史时自动查询。

首页助手的设备统计沿用所选设备范围，一次状态分组返回总数、在线数、离线数、未激活数和在线率。未激活仅按 `notActive` 计数，未知状态只计入总数。

设备列表沿用详情分页接口和 `api/instance.ts` 的 `deviceListQueryContext`。首页助手的 `device_instance_search` 使用 `POST /device/instance/_directory` 在原资产读权限内按条件分页，读取目录状态和匹配总数，不触发设备状态刷新。设备详情导航与交接沿用已授权的菜单和接入类型。

普通状态查询读取授权设备已存的状态，检查时间表示查询时刻，不能据此判断实时连接。设备物模型使用 `GET /device-instance/{id}/stored-model`，按产品和设备持久化定义核实属性。部署时需先具备该接口。请求失败不回退到会刷新注册信息的详情接口。原业务页面的主动校准保持不变。

两个设备搜索入口在 `agentCapabilities/deviceSearchResult.ts` 共用记录列声明，保留原始枚举和对象引用，状态及设备类型另提供显示值。导航、交接和时间口径说明供对应功能使用，不作为表格列。

统一设备工具栏在直接创建按钮插槽节点提供 `create-${activeProvider.id}` 定位键，供扩展按创建入口排序；视频页按“视频接入 → 扫描接入 → 更多”展示，批量导入沿用“更多 → 批量导入设备”。

## 设备详情属性历史

属性详情弹窗的「列表」页签使用 `CorePagination`，与设备列表共用分页样式。默认每页 8 条，可选 8 / 12 / 24 / 48 条；切换容量回到首页，空结果不显示分页。历史查询仍沿用原接口、排序和筛选条件。

可在宿主 `runtime-ui/` 中用 `node modules/device-manager-ui/tests/eventHistoryDetail.browser.mjs` 验证设备属性历史的分页交互（模拟数据）。

## 快速创建

`views/resource/QuickCreate/components/AccessCard/index.vue` 的接入卡片背景图位于本模块的 `assets/resource/`，由 Vite 通过 `@device-manager-ui` 模块别名解析并打包。网络接入和插件接入共用同一张背景图。

## 环境数据的位置上下文

地区环境面板复用公开位置解析命令，再按需读取可见的天气、辐照与空气质量。地区切换统一由左侧目录承担，右侧不重复提供地区选择。只有启用已配置地点或公共名称/经纬度查询时，右侧才显示临时地点查询入口；公共名称查询同时遵守公共坐标查询开关。临时查询只改变页面，不保存到地区或对象属性；地区查询保留areaId和来源归属。未定位时可从左侧选择具体地区，产品缺测、过期和请求失败分别表达，刷新失败保留原数据与时间；后台不自动采集。请求切换、隐藏及卸载取消并隔离迟到结果，文案覆盖中文、英文、日文。

其他地区对象引用候选仍由所属模块的对象呈现声明提供完整路径，路径与名称相同时显示区划代码，便于区分同名地区。临时查询仅有一种地点类型时直接展示对应输入，弹层不嵌套自动展开的对象选择器。

天气状态消费后端平台枚举`condition: {value,text}`：文字使用text，图标按value及独立daylight选择，不识别供应商编号或维护供应商文案。缺失与unknown保持区别。此契约须与geo-component的WeatherCondition版本配套，先部署后端再更新前端。

## 地区管理

地区菜单以 `area` 为主资产，同时声明 `device`。地区按节点判断读写范围，地图设备位置沿用设备的独立数据范围。仅获授权的子地区作为当前目录入口展示，上级不可见时禁用上级选择和返回上级，编辑保留原归属。内置行政区划沿用地区功能权限，导入生成的项目地区按资产管理。

打开编辑只读取对应记录的最新表单资料，不切换阅读对象、主内容加载状态或地图/天气上下文；编辑关闭后保留阅读位置，保存成功才刷新目录及当前记录。内置候选沿页面作用域复用，读取进行中合并重复加载。取消搜索时丢弃尚未展示的批次。保存和导入失败均保留草稿，区分地区权限不足、业务校验和请求失败。

地区状态消费后端平台枚举 `state: {value,text}`。目录仍展示停用地区及其子级，使用公共 `StatusTag` 展示后端译文；原更新权限控制启用/停用菜单，使用 `PUT /area/{id}` 仅提交 `state`，只修改当前地区，不级联。停用地区可以查看、编辑和恢复，不再提供新增下级入口，父级候选中不可新选；已有停用父级与内置代码保留回显。普通表单保存不携带状态，避免旧表单覆盖并发启停；从内置目录新增记录不复制来源状态，使用后端创建默认值。旧后端未返回状态时不展示启停动作；完整行为需配套部署新地理组件。

天气、辐照和空气质量的默认阅读面不展示供应商名称，来源名称、位置覆盖及原始时间保留在“位置与来源”详情中。阅读界面不展示来源声明或归因链接，原始归因数据仍保留在接口结果中。

地区范围由 `Region/MapTool/RegionMapPane` 编排，`RegionMapCanvas` 在同一地图内按显示尺度和视野逐步展开省、市、区县边界；无高德 Key 时复用项目 Echarts 的 SVG 渲染器，有 Key 时使用原高德组件，编辑保留原入口。点击边界平滑定位，缩放过渡使用图表原生动画，聚合在尺度稳定 180ms 后重算；平移保留原数据快照，不逐帧重建边界。缩放和平移不改变左侧管理地区或天气上下文；保留缩放按钮、返回上级、回到当前范围和图层开关。`useRegionMapLayers` 缓存已读取边界，按屏幕占用切换细节并保留上级轮廓，合并请求且限制并发；加载或失败保留原图和镜头。省、市、区县之外不继续读取边界；保留来源及 GCJ-02 标注，不修改地区 geometry，不将边界中心当作天气 WGS84 坐标。

首屏使用display投影和 `children=false` 先显示当前简化轮廓；下级按视野单独请求，缓存同时区分范围和分辨率。每个已完成分支按50ms批次合并呈现，保留上级及未完成分支，不等待全部下级请求结束，也不逐Feature重建地图。设备读取优先提交服务端返回的地区scope及视野，完整精度几何留在服务端；旧后端未返回scope时沿其原全精度范围查询，滚动升级不以显示简化范围替代精确查询。

设备通过带认证请求头的 POST SSE 增量加载；地图就绪后才按当前视野与地区几何的交集查询，边界与设备共用 180ms 防抖，按住拖动时保留点位，松手或取消手势后合并重读，取消过期请求，关闭图层同样取消。默认最多显示 2000 个唯一对象，数量仅代表视野内已加载结果，达到上限明确提示缩小范围；中途失败保留可见结果并提供重试。高德使用原生点聚合，Echarts 使用锚定地理原点的屏幕尺度网格，平移保持聚合成员，仅缩放或数据变化时重算；聚合点优先放大展开，重合或已到最大缩放的位置展示设备明细。单个设备打开摘要，支持名称/ID搜索、独立滚动分页、定位及原详情入口。边界使用辅助色，点位使用位置标记，聚合圆的大小和数字表达已加载设备数量。演示位置标注 `demo=true`，不伪装为设备上报；明确不同坐标系的位置不混入当前图层。空间归属不解释为行政地区绑定。数据与可选 PostGIS 契约见后端 Geo 组件说明。

旧下级地区缺少 `properties/type` 时沿原表单默认的内置行政区解释，仍可按行政区划代码读取已匹配边界；明确配置为自定义的地区保持自定义。表单对缺少配置的记录应用默认值，读取及打开编辑不回写旧记录。

地区目录通过 `api/geo/region.ts#streamRegionList` 复用原 `/_query/no-paging` 的 NDJSON 和平台请求上下文，一次读取可见地区的基础记录；不随列表传输 GeoJSON 或天气配置。运输按批接收，前端在内存中完成树构建后一次提交，避免行逐批插入造成跳动；刷新保留旧树与展开/选中状态，请求随销毁或下一次刷新取消。选中及编辑时调用原地区详情接口，丢弃已切换地区的旧响应；详情失败可重试，编辑保留完整配置。目录复用 `AutoTree` 虚拟滚动、稳定的字段映射与浅响应式数据，使用 CSS 省略和原生标题，保留搜索、权限菜单及拖拽。一次拖拽通过 `PATCH /area/_sort` 提交变动行的 `id`、`parentId` 与 `sortIndex`。后端整批检查后在同一事务内更新，失败时前端重新读取目录。

地区全称由服务端沿项目树生成。只有主动修改全称时提交 `fullName`，自定义值在改名或移动后保持不变，清空并保存恢复自动生成。普通编辑及内置导入不回传未修改的全称。

新增地区时选择上级和区划来源。编辑直接回显上级、名称、区划和说明，点“更换”才切换内置区划或自定义编码。切换来源保留草稿，提交时仅以当前来源为准。自定义范围支持地图绘制和 GeoJSON，天气地点按需展开。上级复用项目目录，排除自身及后代，停用的上级可保持原值。

内置选择器通过 `POST /area/builtin/_query/no-paging` 以标准查询条件请求当前层或检索页，使用 NDJSON 流式读取。由选择器传入启用状态、稳定排序和每页 100 条的分页参数，浏览仅请求 `id/code/name/level`，搜索时再取 `fullName`。选择区划时先复用已展开分支，仅在下级未知时按父级查询一条启用的 `id` 判断能否补齐下级。打开时读取根节点，展开时按父级加载并在本页复用，按名称或代码检索时分批显示带全称的分页候选，切换检索或关闭时取消未完成的读取。仅修改资料不读取内置目录。保存默认不添加下级，历史同步开关不触发写入。显式选择仅直接下级或全部下级时，后端按项目父节点和区划代码补缺。普通保存和导入均不提交目录子树。请先升级 IoT 服务中的 `geo-component`，确保上述查询和 `PATCH /area/builtin/_import` 可用。旧服务仍可编辑基本资料。

初次默认展开前两级，末级按完整目录标记为叶节点，不展示“+”；展开/折叠不请求接口。目录加载不等待当前地区的详情或地图，重复点击当前选中地区不重查；保存、明确刷新和失败重试重新读取完整基础目录及当前详情。顶部沿平台文本按钮显示带提示和无障碍名称的新增图标，搜索文案覆盖中英日。

资源浏览通过本模块 `objectPresentations.area.directory` 使用原地区树查询，一次仅获取身份、名称翻译、代码及层级排序等基础字段，避免逐页串行拼目录。仍由地区接口执行 `area.query` 授权，不在本体识别地区类型或绕过来源权限。

天气读取由来源的 `dataAccess.prepare` 声明驱动：资源浏览实际展示所选地区天气时才准备共享快照，再读取只读属性。地区目录和模型发现不获取天气，指标仍使用带截点的快照查询。地区的天气概况同页显示当前天气摘要与小时预报趋势，仅获取已启用且实际展示的产品；两类读取并行、状态独立，单侧失败不清除另一侧或已有结果。辐射/AQ显式开启后才通过SlantedTabs切换，只有一个阅读分区时不显示重复页签。离开天气或切到其他产品不继续请求；刷新失败保留上次数据及原时间。默认没有后台采集。WeatherView 与 EnvironmentView 为纯展示组件，辐射用 W/m² 预报曲线，空气质量按明确 AQI 标准及来源浓度单位显示，缺失时刻不造观测时间。

“系统设置 → 地区管理”由本模块的 `views/resources/Region` 承载，API 封装位于 `api/geo`，菜单候选在 `baseMenu.json`。`index.ts` 保留 `system/Region` 页面注册和 ContentPanel 的贴边分区配置，原 `area-management` 菜单ID及 `system/Region` 按钮权限保持稳定，菜单路径为 `/system/region`；地区查询一并声明 `area.query` 和 `geo-manager.find-geo`，供地区边界、地图能力与设备点位查询使用。已导入旧菜单的项目需同步地区菜单并核对角色的有效权限。设备资产范围和详情访问仍按设备侧授权执行。

地区目录、范围和天气复用 ResponsiveSplitter、SplitterPane、AutoTree 与 SlantedTabs。名称/说明沿 I18nTextField 和整表保存/取消契约，切换页签保留地图与天气阅读状态。三语资源、状态与回归测试随地区功能归本模块，不依赖认证前端的私有实现。地图读取状态在 `MapTool/useRegionMapView.ts`，编辑状态保留在 `MapTool/useRegionMap.ts`，组件负责呈现。

新增、编辑、排序、启停、初始化内置目录和导入下级均沿用 `area.save`，删除沿用 `area.delete`。后台实现位于 geo-component，HTTP 路由由 device-manager 声明并由 IoT 承载。天气按节点配置文件开关装配，页面进入时或显式重试经命令门面读取已发现的天气能力，临时执行失败保留已知入口。地区天气优先使用已配置WGS84经纬度或地点，未配置时按地区名称及上级区划解析；明确无匹配时使用最近可定位上级，并标明来源地区，来源异常或显式配置错误不回退。地区只保存地点引用或查询参数，解析结果不写回地区；页面可准备位置及共享天气快照，对象属性/指标只消费缓存。天气作为地区附属只读属性，不注册地点对象或关系。接入契约见外部后端工作区的 `jetlinks-components/geo-component/README.md`（地区与天气），该文件不位于当前前端仓库。

`components/Weather` 提供纯展示组件及类型，不包含请求或全局状态写入。当前天气优先展示状态、温度、湿度、降水与风速；阵风、风向、露点、能见度、海平面气压、云量及降水类型按来源已有数据收进“更多气象信息”，不把全部读数平铺。缺少的附加字段不占读数位置。风向保留来源角度，标准方位代码及已知降水类型沿中英日翻译及语言回退，未知描述保留原值；零值仍显示。`weatherIcons.ts` 按来源及状态码选择图形，和风代码沿其官方定义，其他来源或未知代码使用中性图形，不按自然语言猜测。图形保留相邻文字，沿平台主题着色，不依赖远程图标或额外图标包。逐小时预报复用项目Echarts绘制气温曲线与小时降水柱图，与当前摘要同页展示；缺测断点、过期标识和上级来源保持可见，只有明确的一小时累计降水才标为小时降水。位置、原始时间与归因按需展开，真实观测时间仅在来源提供时显示，显示坐标精度不改变业务数据。位置名称与坐标使用紧凑辅助信息行；刷新使用带三语提示及无障碍名称的图标按钮。`AreaWeatherPane` 仅负责地区查询与刷新，文案沿平台中文、英文、日文国际化。


设备列表在 ConditionFilter 中按关键词检索可查询的最新数据，候选显示字段、来源和示例。可选择具体产品，也可选择有相同语义声明、类型和单位的跨产品字段；同名字段不会自动合并。条件使用标准 `Term`，动态字段按稳定列批量回显，接口继续执行来源权限和设备权限。轻量目录接口批量附带本页筛选字段的最新值，卡片与表格复用这些结果；未上报、空值及无效结果分别显示。

`assetRelationBindings.ts` 通过 core 既有模块中心注册设备直接字段的组织归属绑定适配器，精确匹配资产、维度、来源和 owner 查询角色；组织选择器仍由身份模块提供，写入调用原统一资产接口。不从关系名称推断可写，不将通用授权表的共享绑定显示为归属，不依赖本体实现。默认请求角色由适配器维护，后端继续执行原授权、owner 禁令和数据约束。

设备写入动作通过 `objectPresentations.ts` 声明本地化语句。句内动词只用于过程描述，其他入口沿用模型声明的完整动作名称。目标、可写项和数值由宿主按实际实例能力填入。多项设置在同一动作内逐项展示，共用一个目标和一次写入。关系路径以终点类型匹配。表述不参与设备命令、授权或回执判断。

对象展示由 `objectPresentations.ts` 经 core 注册：设备卡片保留状态，告警等贡献由对应模块合并；不再重复显示图关系已表达的所属产品。产品保留状态、设备类型和有权限的设备数量；这些摘要本身不构成补充详情，业务页仍通过声明的导航入口访问。

属性关注配置复用 core 的对象能力 API，读取 `device-data` 实例模型及设备来源的 `productId` 属性，
不再依赖设备专用 `property-metadata` 接口。选择范围以当前实例实际声明的可读字段为准，保留最多 8 个属性
及原 `productIds` 参数；切换设备会取消旧请求，模型或产品身份不可读时不提交新的配置。
`tests/objectPropertyFocus.test.mjs` 的 7 项回归、定向类型检查和设备模块构建通过；覆盖原请求上下文、
产品范围、晚到响应和读取失败，运行中的服务尚未进行本轮页面复验。

设备管理前端模块，提供设备、产品与物联告警等页面。菜单定义由 `baseMenu.ts` 加载 `baseMenu.json`。

Agent 子设备接入且协议支持 `collectorReportMapping` 时，「设备详情 → 物模型映射」固定使用该子设备的父网关。设置或更换来源时只需选采集器和点位；批量匹配仅对未映射属性按显示名称完全匹配，一个候选时默认勾选，多个候选时手动选择。保存父网关设备 ID 和点位实体 ID，不改变边端点位的上报设置。左栏选择属性，右栏查看或设置来源。已映射属性按保存的来源点位定位，展示来源网关，以及该点位所在的通道、采集器和点位参数；通信协议取自采集目录，不使用设备连接协议。选择采集器时可按所属通道和协议区分同名项。更换来源与单项解绑在「当前来源」旁操作；批量匹配、批量解绑从工作区右上角的「批量操作」进入，批量解绑支持跨页勾选。单项和批量解绑均只解除当前设备的指定映射；提交后重新读取实际映射，产品级映射不受影响。

## 产品的设施映射

在产品详情的「物模型 → 设施映射」中选设施类型，配置该产品提供的属性、功能和事件。同一产品可为不同设施类型分别保存。入口要求产品编辑权限和设施登记或类型绑定维护权限，不依赖协议的差异物模型特性。产品只提供模板，设备接入和自定义覆盖在设施侧完成。

类型列表优先展示已配置的设施类型，同组按可选能力数降序排列。每项设施能力只要有一个兼容的产品来源就计入一次，数量不代表已映射或自动匹配。首次配置由用户选择设施类型，产品缺少物模型时可返回物模型定义。只有点击「保存」才会写入预设，取消、切换类型或离开时可以继续编辑或放弃未保存的修改。

设施类型依据分类体系或显式设施用途识别，只有未声明体系时才兼容旧设施标记。已配置的预设按原模型修订维护。新版模型移除能力后，符合条件的旧预设仍可选择，选中时才读取原修订，列表不使用新版的可选数量描述旧预设。

## 透传解析规则

产品和设备详情按已保存的提供商显示解析规则，设备继承的产品规则也遵循这一约定。提供商不可用时保留原配置供只读查看，不自动切换到其他解析器。只有用户主动选择可用的解析方式并保存后，才会替换当前规则或新增设备覆盖。重新加载会刷新可用的解析方式。

恢复产品规则后，设备详情重新读取当前生效的规则。读取期间或失败时不能保存旧配置。继承的脚本须先进入编辑状态，继承的 Modbus 映射须有实际修改，才能保存为设备独立规则。

## 属性规则与归属编辑

产品与设备共用 `views/device/components/PropertyRules` 的规则编辑器。字体、控件尺寸和内部间距沿共享编辑组件；设备详情仅调整外层卡片与排列，不覆盖输入、选择、告警条件及按钮的内部样式。继承、草稿及显式保存仍由原规则服务处理。

`components/IotDeviceScopeCell.vue` 在列表与详情共用原位归属编辑。阅读入口使用 core 的浅底悬停与编辑图标，图标及保存反馈共用固定位置；输入保留原语义图标、字体、可见宽度和文字起点，已有名称在候选加载期间继续显示。候选面板等原位表面就绪后直接显示，不使用透明缩放动画。候选区顶部搜索、中间树与底部确认各自固定，只有树内容滚动，弹层受视口边界约束。“清空分组”位于面板底部，不挤占名称。分组独立勾选，不级联改变父子节点；空间沿单选确认立即保存，分组沿明确保存提交，取消不写入。

归属编辑回归入口为 `tests/deviceScopeCell.test.mjs`、`tests/deviceScopeCellPresentation.test.mjs`，规则编辑沿 `scripts/test-alarm-workspace.mjs` 验证。维护时集中核对类型、构建及真实页面的中英文、窄容器、键盘、保存失败与取消。

候选面板通过 `dropdownMatchSelectWidth` 的数值宽度保持可读尺寸，并保留 TreeSelect 原生虚拟滚动；不能使用 `false` 解耦入口宽度，因为它同时关闭虚拟滚动，使每次展开全量挂载目录。视口边界继续由 `dropdownStyle` 限制。

## 业务指标

设备列表最新值筛选复用 `ConditionFilter`：直接输入“温度”等关键词检索已授权字段，展示产品、指标等具体来源及类型、单位，也可选择同一语义的“不限产品”候选。无需先选择产品；产品条件仍可缩小范围。字段使用稳定的 `semantic.*` 引用，回显时批量重验声明及权限；比较方式、范围与集合值输入沿用公共编辑逻辑，中英日文案同步。`latestCatalogField` 负责目录字段适配，公共组件维护条件树、提交和路由 q 编码。后端在分页前过滤、计数；列表通过只读目录接口批量展示本页 `latestValues`。

目录字段名称和枚举／布尔选项沿用物模型携带的 `i18nMessages`、`textI18n`，由公共 `i18nText` 按当前语言解析；状态时长候选、示例和条件说明使用同一选项文本。缺译保留原文，显示翻译不改变状态值、时长单位或分享条件。

`metricDimensions.ts` 声明设备、产品和分组维度及菜单权限，`views/device/metrics` 提供属性、平台内置数据、已有指标和成员统计来源。配置与结果展示复用 core 的 `MetricWorkspace`、`MetricPanel` 和模板编辑器；产品统一配置按设备继承，产品与树范围的汇总读取已有指标结果。

绑定输入固定当前计算目标；模板设计时导入参考声明仍可选择示例对象。属性与事件使用实例模型，业务查询和结构化事件使用该对象的本体能力声明，不扫描内部服务或全局事件。查询输出字段保留原类型及语义，只有声明允许的参数可编辑。产品下逐成员执行使用归属对象提供的成员模型和相对成员引用，不将产品摘要当成设备数据，也不枚举样例设备；显式来源主体引用保留其身份。

添加已有指标从来源对象选择开始，不自动使用承接指标的当前对象；选定来源后再读取其可访问的指标输出，确认前不创建关联。

`views/metric/Template` 在前端定义通用 IoT 参考模板，按连接与在线时长、状态时长、窗口统计、累计用量、持续越限、测点差值和范围统计等能力分类。业务模块可通过模板注册扩展点贡献场景模板。当前连接状态读取连接和已启用的会话检查；历史统计受观测覆盖率约束，无法评估不解释成离线。参考模板调整不改写已有模板、发布修订或运行绑定。异常卡片显示来源名称及具体原因，摘要保持简短，详情提供处理建议；只有直接输入且具有编辑权限时提供检查来源入口。

通信参考模板为当前通信状态显式开启后端区间记录，卡片和详情复用统一的持续区间时间轴。计算未及时更新时按两分钟有效期保留未知区间，不把离散采样间隔推断为连续状态；未记录区间的旧结果不补造历史。

## 物模型列宽

物模型表格在窄屏下按各列最小宽度分配空间，序号列保持固定。列宽算法由核心库的 `src/components/Metadata/utils.ts` 提供。2.21 的定义编辑器继续使用共享 SectionEditor，函数签名和事件字段通过原有的换行与省略样式防止内容重叠。

物联告警菜单的数据权限由 `baseMenu.json` 声明，`iot` 和 `app` 两个入口的 `assetTypes` 均需包含 `user`，以支持通知对象的用户资产授权。更新定义后需同步已保存的菜单，并在角色或应用授权中配置用户资产范围；设备的“自己创建的”权限不会自动限制用户列表。验收时使用受限账号核对 `/user/detail/_query` 返回的通知对象范围，JSON 配置检查不能替代部署后的权限验证。

## 设备与接入组件的数据权限

网关、网络组件、协议和证书是接入配置，仅使用功能权限，不按角色资产范围过滤。`baseMenu.json` 中对应的接入组件菜单和仪表盘不声明资产类型；插件和接入组件父级也不声明资产类型。菜单和按钮的功能权限仍单独生效。

产品列表保留产品、产品分类和设备的数据权限；设备列表保留设备、产品、设备分组、空间等现有数据权限。两者仅撤销用于选择接入配置的资产声明。已关联的接入摘要通过产品、设备业务接口读取；列表筛选、资源候选和导出仍保留实际使用的查询授权。产品资源包导入由导入业务入口和产品、分类的资产范围授权，包内资源由服务端解析 ZIP，本地引用只读取已有资源，不额外授予接入配置管理菜单的写权限。

升级已有环境时，按原菜单 ID 同步定义并同步到存量订阅（如适用）。不迁移接入配置业务记录，也不批量删旧角色策略。用受限角色确认可查询共享接入配置但不能执行未授权的保存、删除、启停，并确认产品、设备仍受原范围限制。

## 物联告警按钮权限

`baseMenu.json` 为 `iot-user/device/alarm` 的 `iot`、`app` 两个入口定义以下按钮；菜单本身仅保留查询权限，日志和处理记录沿用查询授权。

| 按钮 | ID | 接口资源授权 |
| --- | --- | --- |
| 新增 | `add` | `device-product:save`、`device-instance:save` |
| 编辑 | `update` | `device-product:save`、`device-instance:save` |
| 删除 | `delete` | `device-product:save`、`device-instance:save` |
| 处理告警 | `handle` | `alarm-record:save` |

`views/device/alarm/hooks/useDeviceAlarmPermissions.ts` 复用 auth store，以 `iot-user/device/alarm:<按钮 ID>` 校验操作授权，不以菜单可见性或设备编辑权限代替。`useDeviceAlarmPage.ts` 保护编辑器入口及保存、删除提交，`useDeviceAlarmHandling.ts` 保护处理弹窗和提交；异步读取规则后会再次检查写权限。`views/device/list/components/device-detail/IotDeviceAlarmWorkspace.vue` 的处理按钮使用相同授权。页面布局及后端接口保持原有行为。

删除告警规则是修改属性预处理配置，因此沿用产品/设备 `save` 权限，不授予产品/设备 `delete` 权限。本次区分的是前端按钮授权；新增、编辑、删除仍共享后端现有的保存动作。已有菜单需同步定义并重新配置角色或应用按钮权限，否则前端不会放行未授权操作。

运行时初始化入口是 `runtime-ui/jetlinks-web-core/src/views/init-home/Menu/index.vue`：它通过 `src/utils/modules.ts` 加载同一工作区的 `modules/*/baseMenu.ts`，再按后端支持的资源过滤并提交菜单。运营端 `ui/` 的同名模块不会参与这条初始化链路。使用更新后的运行时前端刷新或部署，再重新初始化菜单并配置按钮授权。

验证：在本模块使用 Node.js 22.18.0 执行 `node scripts/test-alarm-workspace.mjs`，244 项检查通过，包括两个入口的按钮定义、运行时初始化页面的真实权限过滤、四项独立授权、只读访问及授权撤销后的提交拦截。Git 差异空白检查通过。在 `runtime-ui/jetlinks-web-core/` 使用 Node.js 22.18.0 执行 `node --max_old_space_size=8192 --max-semi-space-size=64 ../node_modules/vite/bin/vite.js build --outDir /tmp/jetlinks-runtime-alarm-permissions-build -- --module-name device-manager-ui`，构建通过（13,208 个模块），输出仍有资源路径、Rollup 输出配置、循环依赖与大 chunk 警告；构建生成的本模块 `dist/baseMenu.json` 已核对，两个物联告警入口均包含 4 项按钮。未进行浏览器初始化或受限账号验收。本工作区没有独立 lint 和样式检查脚本，本次不改样式。全量类型检查未执行；待执行命令（在 `runtime-ui/`）：`pnpm exec vue-tsc --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json`。

## 升级任务详情按钮权限

`/infrastructure/upgrade` 的任务详情由 `views/device/Firmware/Task/Detail/index.vue` 渲染。列表中的暂停、开始、重试和删除升级记录统一使用 `device/Firmware:update`，与现有批量操作、删除任务按钮一致；不依赖升级记录中未提供的 `hasEditPermission`、`hasDeletePermission` 字段。沿用当前任务状态限制与删除确认，不调整菜单定义、接口或其他前端入口。

验证：四种操作的权限绑定检查、Vue 脚本／模板编译及差异空白检查通过。在 `runtime-ui/jetlinks-web-core/` 执行 `pnpm exec vite build --outDir /tmp/firmware-task-detail-permissions-build -- --module-name device-manager-ui` 通过（54.72 秒），仍有资源路径与大分块等告警。在 `runtime-ui/` 执行 `pnpm exec vue-tsc --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json` 报告 1,731 条诊断，未通过，修改组件无诊断；修复类型问题后需重跑。工作区及模块无独立 lint 脚本。尚未以真实受限角色验证页面，需通过 `pnpm dev` 在升级任务详情中核对只读账号的行按钮禁用，以及具有编辑权限账号的操作与删除确认。

## 设备树与接入列表

列表运行与接入信息沿用两行密度：状态旁显示在线/离线时长，完整上下线时间置于提示；产品下方优先显示子设备所属网关，其他设备显示接入方式与通信协议。列按结果区的实际宽度预算依次拆出空间/分组、接入来源、厂商/型号。运行信息通过现有 `/device/group/device/_runtime-query` 按已加载设备 ID 有界补齐，关闭告警查询；与通道补齐分别持有骨架、失败重试和查询代际，不阻塞主体列表。该接口的 `lastReportTime` 可能来自会话最近通信，界面仅称“最近活动”，不解释为业务上报；缺少时间显示“未记录活动时间”。表格和卡片共用字段模板、公共时长格式及单一时钟，不逐台请求详情。卡片使用轻边框区分记录，顶部身份与状态、中部产品与接入、底部并排归属分别对齐；极窄结果区为状态保留独立行，虚拟行高与实际分区同步，避免内容越界。卡片外沿与结果工作区相接，横向留白沿用表头的 `--space-4`，勾选框与选择栏同轴，正文与范围标题同轴，不叠加卡片横向外边距。

`views/device/list/components/IotDeviceScopeSidebar.vue` 使用 core 的 `AutoTree` 自动适配侧栏高度并启用虚拟滚动，保留原有树属性、插槽和选择事件。该入口依赖 [core PR #224](https://github.com/jetlinks-v2/jetlinks-web-core/pull/224)；异步页面首次挂载的滚轮绑定还依赖运行时工作区的 `patches/ant-design-vue@4.2.6.patch`，发布时需同步交付。

设备接入网关列表由 `views/link/AccessConfig/index.vue` 渲染。协议和连接信息列使用列表接口返回的协议名称、通道名称和地址。没有连接信息时，按网关的通道类型和 `NetworkTypeMapping` 判断，数采和固定地址等无需网络组件的接入方式显示「无需配置」，需要网络组件的接入方式显示「暂无连接信息」。网关类型和默认说明优先使用当前语言的接入方式目录，目录缺少数采网关时使用模块的中、英、日文文案。说明优先展示网关自身的文案，长文本沿用 `j-ellipsis`。

卡片视图（`views/link/AccessConfig/index.vue`）内容区改为 `min-height: 120px` + `gap: 8px` 并为标题补充 `flex-shrink: 0` 与 `width: 100%`，移除标题与半栏通道名上的 `calc(100% - 100px)` 压缩写法；地址行改为独立 Flex 容器配合单行省略与 Tooltip（协议名同步单行省略、单列时自动占满 24 栅格），修复标题被压缩截断、通道名仅剩首字母与地址多行撑爆卡片的问题。不修改运营端 `ui/`、后端接口及权限逻辑。验证：`node --test tests/gatewayCardLayout.test.mjs tests/gateway/provider-support.test.mjs`（13/13）、`node tests/gateway/save-contract.cjs`（139 用例）与 `node tests/gateway/outline-contract.cjs`（33 场景）全部通过；`vue-tsc` 对改动片段无新增诊断（仅保留该文件 4 条既有未改动行诊断）；`vite build --outDir /tmp/jetlinks-gateway-card-layout-build -- --module-name device-manager-ui` 构建通过（46.64s）；`git diff --check` 通过。真实页面视觉效果待刷新核对（commit / PR: pending）。

SaaS 网关新增/编辑弹窗在确认保存前，复用当前运行时的网关查询接口核对同一 `provider + bizKey`，不区分网关状态；编辑只排除当前网关 ID。实现入口为 `api/link/accessConfig.ts` 中弹窗共用的保存方法。空标识和私有化跳过检查；不改变后端接口或权限，也不作为并发写入的唯一性保证。 在模块目录运行 `node tests/gateway/save-contract.cjs`，7 个标识校验用例通过，原 132 个保存用例与基线一致；测试使用模拟接口，未连接真实 SaaS 环境。工作区无独立 lint 脚本；全量 `vue-tsc` 仍有工作区类型诊断，改动入口无诊断。模块构建需补齐工作区声明的 `@huggingface/transformers` 依赖后再验证。

验证结果：本地 `/infrastructure/access/gateway` 已复核七条记录，数采和固定地址显示「无需配置」，MQTT 与 Agent 显示实际连接信息。中英日文各七个连接信息场景、Vue 编译、样式门禁及模块构建通过。工作区和模块未配置独立 lint 脚本。在 `runtime-ui/` 执行 `pnpm exec vue-tsc --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json` 仍有 1,737 条既有诊断，按文件、错误码和末级原因对比无新增。

## 表单失焦校验

`hooks/useValidateInfosBlur.ts` 在 Network 的 `useNetworkEditor.ts`、GB28181 的 `useGb28181Editor.ts` 和固件 `views/device/Firmware/Save/index.vue` 创建表单后，直接为已有 `validateInfos` 附加 `onBlurCapture`。通过 `@device-manager-ui/hooks/useValidateInfosBlur` 引入，并调用 `useValidateInfosBlur({ validateInfos, validate, rulesRef })`。保留 `Form.useForm`、模板绑定、规则与保存调用；实现与测试均归属 `device-manager-ui`，不使用依赖补丁。

仅处理显式 `trigger: 'blur'` 或触发数组包含 `blur` 的规则，覆盖 `resetFields()` 重建字段信息与动态规则变化。适用于产生原生失焦事件的普通单字段表单项；`noStyle`、嵌套表单项、`mergeValidateInfo` 及依赖 `a-form-item-rest` 上下文隔离的场景不直接适用。

在本模块执行 `node --test tests/validateInfosBlur.test.mjs`，8 项检查通过，覆盖真实 Vue / Ant Design Vue 的必填及长度边界、触发方式过滤、重置、动态规则、字段及实例隔离、Scope 清理和 FormItem 事件传递。`pnpm exec tsc --noEmit --strict --skipLibCheck --target ES2022 --module ESNext --moduleResolution Bundler --lib ES2022,DOM --types vue hooks/useValidateInfosBlur.ts` 通过；三个调用文件的编译和模块内导入解析、差异空白检查通过。未配置独立 lint 脚本。

该辅助函数与此前通过 Network / GB28181 浏览器失焦验证的实现一致，本次仅改为模块内落点并重新执行上述定向检查；未重新进行浏览器验收、全量类型检查及生产构建。需要完整验证时，在 `runtime-ui/` 执行 `pnpm exec vue-tsc --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json`，在 `runtime-ui/jetlinks-web-core/` 执行 `pnpm exec vite build --outDir /private/tmp/jetlinks-device-blur-build -- --module-name device-manager-ui`；既有全量类型诊断仍需单独处理。

设备详情标签在 `views/device/list/components/device-detail/tags/tagEditor.ts` 合并产品字段定义与设备保存值，保留实例记录 ID 供清除操作使用。枚举与布尔值按字段定义回显，缺值保持未设置，真实的 `0` 和 `false` 不按空值处理。

## 网络组件本地端口

`views/link/Type/Detail/index.vue` 的共享端口选项同时监听网络类型和 `configRef` 资源数据，详情、支持类型与资源请求可以并行回填，消除资源先返回时类型尚未就绪造成的偶发空列表。沿用 TCP／UDP 映射、集群端口交集及独立配置的主机端口规则，选项重算保留已配置端口。

### 网络组件列表与详情页重构（`/infrastructure/access/network`）

- **目标与归属**：`runtime-ui/modules/device-manager-ui` 下的网络组件（`link/Type` 与 `link/Type/Detail`）收口为标准单栏分页列表 + 右侧悬浮只读抽屉 + 独立配置页，不修改运营端 `ui/`、菜单权限码或后端接口。
- **关键代码落点**：
  - 列表与数据呈现：[views/link/Type/index.vue](views/link/Type/index.vue)、[hooks/useNetworkListPage.ts](views/link/Type/hooks/useNetworkListPage.ts)、[networkPresentation.ts](views/link/Type/networkPresentation.ts)、[components/NetworkEndpointsCell.vue](views/link/Type/components/NetworkEndpointsCell.vue)、[components/NetworkDetailDrawer.vue](views/link/Type/components/NetworkDetailDrawer.vue)；
  - 配置页与集群子组件：[views/link/Type/Detail/index.vue](views/link/Type/Detail/index.vue)、[Detail/LocalAddressSelect.vue](views/link/Type/Detail/LocalAddressSelect.vue)、[Detail/NodeSelect.vue](views/link/Type/Detail/NodeSelect.vue)、[data.ts](views/link/Type/data.ts)、[api/link/type.ts](api/link/type.ts)、[index.ts](index.ts)（`getContentPanelOverrides` 声明 `'link/Type'` 与 `'link/Type/Detail'` 为 `{ padding: 0 }`）。
- **核心改动**：
  - 列表页改用 `FullPage flex` + `ResponsiveToolbar` + `a-segmented`（全部/正常/禁用独立计数，排除快捷状态自身、失败不伪造 `0`）+ 受控 `ConditionFilter`（同步 URL `q`/`status` 编解码）+ `ProTable(mode="TABLE")`；主名称改用 `EntityNameLink` 点击打开 `JlDrawerShell` 悬浮只读抽屉（`KvGrid`）；状态胶囊改用无边框 `StatusTag`（`enabled → success`、`disabled → disabled`）；接入地址改由枚举 `value` 安全映射协议头，多节点 `+N` 支持悬浮/聚焦/点击展开全部接入地址及单条/全部复制；补齐请求 `{ signal }` 取消、加载失败重试条与空态互斥。
  - 配置详情页改为响应式路由参数与会话代次隔离，补齐详情加载骨架、回填失败锁定提交与重试、404 返回列表以及直达 `?view=true` 时的 `KvGrid` 只读视图；保存改为校验前上锁并判真 `resp?.success`，保留 `AccessConfig` 的 `useTabSaveSuccess('link/Type/Detail')` 跨页创建回调；统一独立集群折叠面板键为 `String(cluster.id)`；修复 `LocalAddressSelect` 回传旧值与 `NodeSelect` 未定义标识符/硬编码中文/键盘不可达问题；全量改用核心语义 Token 与三语文案（同步修正 `en.json`/`ja.json` 既有错译）。
- **验证与剩余风险**：
  - 定向单测：`node --test modules/device-manager-ui/tests/networkIndependentNodeSelection.test.mjs modules/device-manager-ui/tests/networkComponentPresentation.test.mjs` 10/10 通过（含空值防御、协议头映射、多节点地址汇总、状态语义、全部 6 个 SFC 编译、三语键完整与独立节点占用互斥）；
  - 样式门禁：`node ../ui/scripts/check-ui-style.mjs --files ...` 检查全部 6 个变更 SFC 通过；`git diff --check` 通过；
  - 架构审计：`node modules/device-manager-ui/scripts/audit-management.mjs --check` 退出 0（`definiteIssues: 0`）；
  - 类型检查：`node node_modules/vue-tsc/bin/vue-tsc.js --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json` 改动文件 0 条诊断（模块仍有 98 条既有非本次改动诊断）；
  - 仓外构建：`vite build --outDir /tmp/jetlinks-network-redesign-build -- --module-name device-manager-ui` 通过（8.85s，无仓库内产物污染）；
  - 剩余未覆盖边界：尚未连接真实后端与运行中浏览器核验 `960px`/2K/4K、明暗主题切换、三语真实折行及独立集群多节点端口联动与 `AccessConfig` 跨页创建回写（commit / PR: pending）。

验证：使用实际页面脚本与 Vue 响应式运行时控制响应顺序，资源先返回、详情先返回、类型切换与资源刷新、空资源、独立配置和新增页类型回填共 6 项检查通过，并在 `origin/2.20` 基线复现资源先返回时端口选项为空。三个修改组件的 Vue 脚本、TypeScript 语法、模板编译及差异空白检查通过。既有浏览器人工验证记录覆盖 `view=false` 与 `view=true` 两个入口的真实端口选项和已有端口回显。根项目与本模块未配置独立 lint 脚本。

全量验证：在 `runtime-ui/jetlinks-web-core/` 执行 `pnpm exec vite build --outDir /tmp/jetlinks-network-port-build -- --module-name device-manager-ui`，模块构建通过（11,620 个模块，56.50 秒），仍有资源路径、CSS 注释与大 chunk 警告。在 `runtime-ui/` 执行 `pnpm exec vue-tsc --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json`，当前与 `origin/2.20` 基线均有 1,825 条诊断；映射改动行号后，诊断位置、错误码和末级原因无新增或减少。描述列新增 `ellipsis` 使一条既有 TS2322 的类型展开文本变化，末级原因仍为操作列 `dataIndex` 可为 `undefined`。全量类型检查仍未通过。

## 插件安装与运行观测

插件运行态采样由 `VirtualScroll.rangeChange` 统一确定当前渲染区间（含预渲染行），不逐卡创建可见性观察器。区间连续变化时取消旧订阅，停止变化 200ms 后只请求最终区间；页面隐藏、权限上下文变化与卸载仍立即取消，卡片离开渲染区间时关闭状态浮层。

多节点快照按原顺序在动画帧内交付，让 Vue 合并连续微任务中的视图更新；保留全部节点结果及终止通知，上下文切换和卸载会取消尚未交付的回执。

`views/link/plugin/Save.vue` 新建时用标准单选组件选择驱动来源，上传或保存期间禁止切换；切换来源会清除旧包的版本、文件及来源配置，保留名称、说明和其他配置。编辑时仅展示已保存的来源；市场驱动通过独立的能力市场升级入口更新插件包。

`views/link/plugin/` 使用公共卡片和 `VirtualScroll`，按 `createTime / id` 游标分段读取插件驱动配置。卡片顶部为用户设置的名称，辅助行标注驱动类型；中间显示包内定义的驱动名称和说明，名称单行、说明最多两行，全文可悬停查看。包内信息随原摘要流的 `driverName / driverDescription` 获取，仅选择同一当前修订、仍有效的已加载节点，加载时使用局部骨架，包内名称或说明缺失时直接省略对应内容，不逐卡补查详情，也不使用用户录入的说明冒充包内信息。只对可见驱动共享采样；底栏在首份采样返回前按驱动展示骨架屏，后台刷新保留已有状态，读取失败结束加载并显示未知。整个底栏状态区域（含图标、文字与节点数）hover / focus 展示生效节点、运行插件预览及当前问题，点击和键盘也可进入；浮层打开时按需读取实例、关闭即取消，不使用详情抽屉。更多操作菜单沿用紧凑权限按钮，保留原确认与禁用语义；菜单与状态浮层互斥显示。驱动是否可用按当前修订的真实宿主生效结果判断，不适用节点不计为故障；节点重试和已有日志入口仍由实际 owner 控制权限。完整接口、宿主与部署边界见 workspace 的 `modules/jetlinks-components/plugin-component/docs/plugin-runtime-management.md`。

页面走查与原型对齐改造（`/infrastructure/plugin`，owning module：`device-manager-ui`）：
- 列表与壳层（`views/link/plugin/Content.vue`、`usePluginList.ts`）：启用 `<FullPage flex>` 与 `ResponsiveToolbar`，`ConditionFilter` 改接 `@change` 仅提交 `payload.filter.terms` 修复清空条件后 `CloudEmpty` 误判为筛选无结果的问题；同源复用新增按钮并校验 `?save` 写权限；错误插槽透出具体原因；行高与列宽按根字号比例自适应 `2K / 4K` 缩放。
- 卡片、状态与浮层（`PluginCard.vue`、`usePluginActions.ts`、`RuntimeStatus.vue`、`RuntimePopover.vue`）：静态卡片收敛悬停边框提示、包内说明收敛为单行省略号截断防底栏挤压、底栏改用无边框 `StatusTag` 与 `tabular-nums` 计数；删除操作通过 `popConfirmBefore` 先收起下拉再弹出含对象名与影响说明的二次确认，按 `response.success` 判真并补异常兜底；浮层与进度节点补 `overscroll-behavior: contain`。
- 弹窗、请求上下文与样式规范（`Save.vue`、`UploadFile.vue`、`usePluginFileUpload.ts`、`components/MarketplacePluginInstallModal.vue`、`utils/streamCapabilityInstall.ts`、`locales/lang/{zh,en,ja}.json`）：`Save.vue` 校验前即上提交锁、编辑态拉取 `detail(id)` 并在失败时锁定保存提供重试、能力市场新建态收口为单一底部主按钮；能力市场子弹窗修复切换能力竞态并补流式取消信号，流式安装接入 `getBaseApi()` 与 `getRequestHeaders()`；全链路移除旧包 `@jetlinks-web/utils` 导入、废弃 Token 别名与暗色不可读裸色，补齐三语缺失词条。
- 验证记录：定向单测 `node --test modules/device-manager-ui/tests/pluginList.test.mjs modules/device-manager-ui/tests/pluginSave.test.mjs modules/device-manager-ui/tests/pluginDriverCard.test.mjs modules/device-manager-ui/tests/pluginRuntime.test.mjs modules/device-manager-ui/tests/pluginInstallProgress.test.mjs` 28/28 通过；8 个关联 SFC 模板/脚本编译、98 个引用词条 `zh/en/ja` 完整度、样式/旧包静态检查与定向 `vue-tsc` 均为 0 报错；`node modules/device-manager-ui/scripts/audit-management.mjs --check` 通过（`definiteIssues: 0`）；仓外构建 `pnpm exec vite build --outDir /tmp/jetlinks-plugin-redesign-build -- --module-name device-manager-ui` 通过（9.52s）；全量回归 `test-management-regression.mjs` 通过 2946/2954（8 项为既有基线失败，与本次改动无关）。待验项：真实浏览器 960px–4K 浅/暗主题与后端真实联调。

## 设备通信链路观测

2.21 的新旧设备详情共用通信观测展示模型：在原步骤名后显示协议动作及实际响应码，展开步骤可查看协议、边界、鉴权重试、SIP Call-ID/CSeq、通道与截图关联 ID。归一化时单独保留已知诊断属性，报文仍走原解析器；不全量渲染属性，响应码也不代替后端的步骤成功/失败判断。

实现入口为 `utils/deviceTraceObservation.ts`、`components/DeviceTraceObservation.vue`，由两套设备详情的链路订阅及展示组件复用。ZLM 调用标明流媒体服务边界，分别展示 HTTP 状态与 ZLM 业务返回码，并保留媒体服务归属和错误类型；媒体服务返回不等同设备应答。实时和历史记录共用属性白名单，未知属性不进入面板。

新旧调试表单通过 `utils/deviceMessageResult.ts` 判断设备指令结果。HTTP 接收成功不能覆盖单条或批量设备失败应答；只检查应答本身，不把业务输出或属性中的 `success=false` 当成指令失败。

## 设备助手的记录交付

两个设备详情入口共用 `views/device/agentTools/deviceLogRecords.ts` 和 `deviceLogFilters.ts`。日志方向优先使用来源字典。普通分页允许总数未知，有下一页也可以满足本页请求。全量读取要核对分页、总数和写入回执，缺少完整性证明时不把样本当作完整文件。保留旧工具调用和显式时间，缺省时间使用轮次时钟。

设备消息统计通过 `completedSamples=true` 查询已闭合采样。已保存的日志数量和上、下行消息数由各自来源提供。服务未启用时不能把占位值解释成实测零值。

## 协议管理页面重构（`/infrastructure/access/protocols`，已实施）

- **目标与归属（M 级）**：在 `runtime-ui/modules/device-manager-ui` 内按已确认的 v4 原型与[标准页面规范](../../jetlinks-web-core/docs/design/标准页面规范.md)重构协议管理页（`link/Protocol`），收敛为纯表格标准单栏分页列表（移除独立类型分段条，类型条件统一收口至 `ConditionFilter`；协议来源拆分为独立「包名称 / 路径」与「版本号」两列），并修复走查发现的全部 P0/P1/P2 缺陷。不改动运营端 `ui/`、后端接口、菜单权限码（`link/Protocol:{view,add,update,delete}`）及 `jetlinks-web-core` 公共组件，保留接入网关 `?save=true` + `useTabSaveSuccessBack` 跨页创建联动。
- **关键代码落点**：
  - 壳层与接口：[index.ts](index.ts)（`getContentPanelOverrides` 增加 `'link/Protocol': { padding: 0 }`）、[api/link/protocol.ts](api/link/protocol.ts)（`list` 透传 `signal`、补 `detail(id)` 与 `remove(id)` 路径编码）；
  - 列表与数据呈现：[views/link/Protocol/index.vue](views/link/Protocol/index.vue)、[views/link/Protocol/hooks/useProtocolList.ts](views/link/Protocol/hooks/useProtocolList.ts)、[views/link/Protocol/protocolPresentation.ts](views/link/Protocol/protocolPresentation.ts)、[views/link/Protocol/protocolList.less](views/link/Protocol/protocolList.less)、[views/link/Protocol/useProtocolTypeProviders.ts](views/link/Protocol/useProtocolTypeProviders.ts)（失败重置单例 Promise 允许恢复）；
  - 新增/编辑与能力市场弹窗：[views/link/Protocol/Save/index.vue](views/link/Protocol/Save/index.vue)、[views/link/Protocol/Save/useProtocolSave.ts](views/link/Protocol/Save/useProtocolSave.ts)、[views/link/Protocol/Save/protocolSave.less](views/link/Protocol/Save/protocolSave.less)、[views/link/Protocol/Save/useProtocolFileUpload.ts](views/link/Protocol/Save/useProtocolFileUpload.ts)、[views/link/Protocol/components/MarketplaceProtocolInstallModal.vue](views/link/Protocol/components/MarketplaceProtocolInstallModal.vue)、[views/link/Protocol/components/useMarketplaceProtocolInstall.ts](views/link/Protocol/components/useMarketplaceProtocolInstall.ts)；
  - 三语词条与定向单测：`locales/lang/{zh,en,ja}.json`（补齐 `Save.index.marketplace*` 缺失的 15 个词条、列表/弹窗/删除/复制词条并修正英/中文既有误译）、[tests/protocolManagement.test.mjs](tests/protocolManagement.test.mjs)。
- **核心改动**：
  - 列表页更名为 `ProtocolListPage`，改用 `<FullPage flex>` + `ResponsiveToolbar` + 受控 `ConditionFilter`（同步 URL `q` 编解码，包含 `名称 / ID / 类型 / 说明`）+ `ProTable(mode="TABLE")`（6 列：`名称/ID` 双行含脱敏与一键复制、`类型` 无边框语义胶囊、`包名称/路径` 隐藏 `accessKey`、`版本号`、`说明`、`TableActions` 操作列）；补齐错误重试条与空态互斥、`?save=true` 写权限复核、删除影响说明确认与 `response.success` 判真。
  - 弹窗拆出 `useProtocolSave.ts` 与 `useMarketplaceProtocolInstall.ts`：新增/编辑补语义图标标题、校验前提交锁、`response.success` 判真、编辑态拉取 `GET /protocol/{id}`（失败锁定保存支持重试）并合并保留 `configuration` 未展示键、切类型重置 `fileLoading`、原生 `<button role="radio">` 类型选择与能力市场入口权限控制；能力市场弹窗修复切换能力竞态并传入 `AbortSignal`、移除魔法 `z-index`、采用视口安全宽度；全链路替换 `@jetlinks-web/utils` 为 `@jetlinks-web-core/utils` 并全量改用 `tokens-core.css` 语义变量。
- **验证结果与未覆盖边界**：
  - 定向单测：`node --test modules/device-manager-ui/tests/protocolManagement.test.mjs` **7/7 通过**（覆盖类型归一化、包名/版本拆列与 `accessKey` 脱敏、`success: false` 判败、`configuration` 合并、`useProtocolTypeProviders` 失败恢复、全部 4 个 SFC 编译与 `<=300` 行约束、三语词条完整性、`ConditionFilter` URL `q` 原始态/查询态分离及首页筛选失败重试复位 `pageIndex: 0`）；
  - 样式与架构门禁：`node ../ui/scripts/check-ui-style.mjs --files ...` 检查 5 个变更样式文件通过；`node modules/device-manager-ui/scripts/audit-management.mjs --check` 通过（`definiteIssues: 0`）；`git diff --check` 通过；
  - 类型与仓外构建：`node --max-old-space-size=8192 node_modules/vue-tsc/bin/vue-tsc.js --noEmit --pretty false -p modules/device-manager-ui/tsconfig.json` 本次改动的 Protocol/API 文件 **0 条诊断**（模块仍有既有非本次改动诊断）；仓外 `vite build --outDir /tmp/jetlinks-protocol-redesign-build -- --module-name device-manager-ui` 构建通过；
  - 未覆盖边界：尚未连接真实运行态后端与真浏览器核验 `960px` / `1440px` / `2K` / `4K` 浅暗主题、三语实际折行、能力市场真实 NDJSON 流安装及接入网关 `?save=true` 跨页回传联调（commit / PR: pending）。
