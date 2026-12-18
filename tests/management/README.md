# 管理页面浏览器回归

从仓库根目录运行。

```sh
node modules/device-manager-ui/tests/management.browser.mjs
```

脚本启动临时 Vite 夹具，在本机 Chrome 执行生产组件交互，并在结束时清理浏览器和临时进程。可以通过 `MANAGEMENT_BROWSER` 指定 Chrome 可执行文件，通过 `MANAGEMENT_DEBUG=1` 保留截图和调试输出。

## 真实组件范围

- 产品目录使用 `ProductDirectoryResults`、产品卡片、分类树、`ConditionFilter` 和原 `useProductFilters`，通过真实 Vue `KeepAlive` 执行停用与恢复。
- 新增和编辑使用 `ProductSave`、原表单草稿及提交 hook，以及 `PermissionButton`、`CardSelect` 和 `I18nTextField`。
- 统一设备列表使用 `UnifiedDeviceResults`、原 `useUnifiedDeviceRows`、`VirtualTable` 和 `VirtualScroll`。

仅替换 HTTP、宿主身份、部署和扩展帮助上下文。夹具不会写入真实后端。权限校验和表单交互仍通过生产组件执行。

## 已覆盖交互

原七组场景保留，覆盖产品分页、搜索、分类、状态值 `0`、保留旧行的失败重试、空态、权限、新增与编辑、重复提交、失败草稿、取消，以及设备表格和卡片切换、勾选、继续加载、语言切换、响应式展示、失败重试与空态。

新增两组场景验证筛选编辑值与提交值、48 条已加载数据、540px 滚动位置在离开与返回后保持，继续分页使用 pageIndex 2 且不重复读取前两页。停用和卸载未完成的产品查询时，断言请求信号取消、HTTP 夹具计时资源释放，以及返回或重挂载只读取一次。全部九组在本机 Chrome 通过，未产生浏览器异常。

筛选状态由测试组合持有，结果组件运行真实 KeepAlive 生命周期。本夹具没有覆盖宿主路由或真实浏览器历史记录的完整返回流程。HTTP 夹具固定响应以便重复执行。真实网关、终端、桌面和上传下载仍需在有对应设备的集成环境验收。
