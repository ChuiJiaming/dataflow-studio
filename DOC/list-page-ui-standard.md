# 列表页 UI 统一规范（Student Style Baseline）

## 适用范围
- `学生列表`
- `辅导员带班列表`
- `学生一卡通消费列表`
- `用户管理列表`
- `安全审计列表`
- 后续新增的所有 Dashboard 列表页

## 基准页面（唯一样式标准）
- `app/dashboard/students/page.tsx`
- `app/dashboard/students/students-filters.tsx`

后续列表页必须对齐以上两个文件的视觉结构和交互节奏，不再使用独立风格。

## 结构规范
1. 页面容器：
- 外层：`min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30`（扣除顶部 Header 与 Inset 外边距，避免轻微溢出滚动）
- 内容：`mx-auto px-4 py-6 sm:px-6 lg:px-8`
- 卡片：`rounded-xl border bg-card shadow-sm`

2. 筛选区：
- 固定顶部区域：`border-b p-4 sm:p-5`
- 标题行：`筛选条件` + `IconFilter` + 条件生效时 `已筛选` Badge
- 不使用字段 Label，全部采用 placeholder
- 关键词输入框内置搜索图标（左侧）
- 右侧仅在有筛选条件时显示红色圆形清除按钮（`X`）

3. 表格区：
- 头部：`border-b bg-muted/40`
- 列标题：`text-xs font-semibold uppercase tracking-wider text-muted-foreground`
- 行 hover：`hover:bg-muted/50`
- 空数据状态统一使用图标 + 中文提示

4. 分页区：
- 底部固定：`border-t px-4 py-4 sm:px-5`
- 文案统一：`每页展示 X 条，第 Y 页，共 Z 条`
- 左右分页按钮 + 中间页码按钮风格与学生页一致

## 交互规范
1. 筛选值变更即更新 URL 参数（replace 模式），并重置到第 1 页。
2. 文本输入采用 `useDebouncedValue(350ms)`。
3. 清除筛选必须一次性清空输入值 + URL 参数，禁止“闪烁后回填”。
4. 页面切换不能依赖 Tab 顶部导航，统一走左侧菜单路由。

## 文案规范
1. 禁止英文系统词直接出现在用户可见区域（如 `all` / `active`）。
2. 默认项统一中文（如 `全部年级`、`全部状态`）。
3. 业务字段中文优先，英文仅允许出现在原始数据值（如交易类型编码）。
4. 角色类下拉框必须显示中文角色名，不显示 `ADMIN` / `COUNSELOR` 等角色编码。

## 开发检查清单（提交前）
1. 对照 `students` 基准页面做视觉自检（结构、间距、按钮、字体级别）。
2. 验证筛选 URL、清除筛选、分页是否正常。
3. 运行 `npm run lint` 与 `npm run build`。
4. 若视觉偏离基准页面，优先回归规范而不是新增“临时样式”。

## 相关规范文档
- 表单与下拉组件规范：`DOC/form-ui-standard.md`
