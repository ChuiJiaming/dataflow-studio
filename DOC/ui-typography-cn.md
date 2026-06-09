# 中文字体与排版规范（Dashboard）

## 1. 目标

统一后台中文界面的字体与排版口径，保证：

- 可读性稳定（长表格、表单、统计数据）
- 视觉风格一致（标题、正文、按钮、表格）
- 不依赖在线字体（全部离线可用）

## 2. 字体策略（系统字体优先）

- 中文主字体：系统字体栈（不强绑在线或离线中文字体）
- macOS 优先：`PingFang SC` / `Hiragino Sans GB`
- Windows 优先：`Microsoft YaHei UI` / `Microsoft YaHei`
- 兜底：`Noto Sans CJK SC` / `Source Han Sans SC` / `sans-serif`
- 等宽字体：`SFNSMono`（本地文件）用于代码、ID、日志

## 3. 字体 Token 规范

- `--font-ui-sans`: 全局 UI 字体栈（中文主字体）
- `--font-ui-mono`: 等宽字体栈（日志/代码/编号）
- 所有页面通过 `font-sans` 统一继承，禁止页面内私自改主字体

## 4. 排版基线

- 正文字号：`14px`~`16px`（由组件体系控制）
- 全局行高：`1.6`
- 全局字距：`0.01em`（中文密集页面更易读）
- 表格数字：`font-variant-numeric: tabular-nums`（数值纵向对齐）

## 5. 标题与内容约束

- 标题建议字重：`500` / `700`，避免过细字重
- 正文建议字重：`400`
- 避免英文三连点 `...`，统一用省略号 `…`
- 过长文案必须截断或换行（`truncate` / `break-words`）

## 6. 当前项目落地

已在代码中落地以下设置：

- `app/layout.tsx`：不再绑定中文 `localFont`，使用系统字体栈
- `app/globals.css`：统一字体 token 与全局排版参数

## 7. 参考规范

- W3C Chinese Layout Requirements (CLReq): <https://www.w3.org/TR/clreq/>
- Vercel Web Interface Guidelines（Typography/Content/Accessibility）: <https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md>
- WCAG 2.2（文本可读性与可访问性基线）: <https://www.w3.org/TR/WCAG22/>
