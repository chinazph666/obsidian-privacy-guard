<p align="center">
  <img src="logo.svg" alt="Privacy Guard logo" width="96" height="96">
</p>

<h1 align="center">Obsidian Privacy Guard</h1>

<p align="center">
  <a href="README.md">English</a>
</p>

Obsidian 隐私保护插件：在长时间没有操作 Obsidian 时，自动切换到一个真正的空白 Tab，收起左右侧边栏和搜索面板，并隐藏可能暴露笔记内容的界面元素，避免不小心切到 Obsidian 时泄露隐私。

<p align="center">
  <img src="docs/privacy-mode.png" alt="Privacy Guard 隐私模式界面：大号 SVG 盾牌按钮和当前 Vault 名称" width="720">
</p>

<p align="center"><em>隐私模式界面：空白 Tab 中显示大号 SVG 退出按钮和当前 Vault 名称。</em></p>

## 功能

- 监听窗口内的 `mousemove`、`mousedown`、`keydown`、`wheel`、`touchstart` 以及 Obsidian 的 `active-leaf-change`、`file-open` 事件，判断用户是否空闲。
- 默认无操作 60 秒后自动进入隐私保护模式（超时时间可配置）。
- 隐私保护模式下自动打开并激活专用空白 Tab（自定义 View 类型 `privacy-guard-blank`，不关联任何 Markdown 文件，不显示文件名或笔记内容）。
- 空白 Tab 正中间显示醒目的「退出隐私模式」按钮，按钮包含大号 SVG 盾牌图标和当前 Vault 名称，点击即可恢复之前的工作区，并能区分当前是哪个 Vault。
- 自动收起左侧边栏（文件树）、右侧边栏，并关闭搜索面板（记录其原位置和查询状态）。
- 通过 CSS 隐藏 Tab 标题栏、其他分屏窗格、其他状态栏项、弹窗 / 弹层 / 通知等可能泄露信息的界面。
- 进入保护模式后，鼠标移动、键盘操作不会自动退出，必须手动退出，避免误操作重新暴露隐私。
- 退出、回滚，或在保护模式期间关闭 Obsidian 后下次启动时，会把关闭的搜索面板按原查询和原侧边栏位置恢复，并恢复进入保护模式前的活动 Tab 和侧边栏展开状态，不会重复创建搜索标签。
- Ribbon 图标和命令面板均可操作。
- 不访问 Vault 文件系统，不读取或修改任何笔记文件，不发起网络请求。
- 界面支持中英文：自动跟随 Obsidian 语言设置（`zh*` 使用中文，其余使用英文），覆盖设置页、Ribbon 提示、命令名、状态栏、提示消息和退出按钮。
- 自带 SVG 盾牌 Logo：`logo.svg` 用于品牌展示，`src/logo.ts` 中的单色 SVG 注册为 Obsidian 图标，用于 Ribbon 按钮和空白 Tab 图标。

## 安装

构建后，将以下文件复制到你的 Vault 插件目录：

```text
<vault>/.obsidian/plugins/privacy-guard/
├── main.js
├── manifest.json
└── styles.css
```

然后在 Obsidian 的「设置 → 第三方插件」中启用 **Privacy Guard**。

### 从 GitHub Release 安装

从最新 Release 下载 `main.js`、`manifest.json` 和 `styles.css`，放到 `<vault>/.obsidian/plugins/privacy-guard/` 目录即可。

## 使用

| 操作 | 方式 |
|---|---|
| 退出保护模式 | 点击空白页中央的「退出隐私模式」按钮，或点击左侧 Ribbon 上的盾牌图标，或在命令面板执行 `Exit Privacy Mode` |
| 手动进入保护模式 | 未处于保护模式且插件已启用时，点击 Ribbon 盾牌图标 |
| 自动进入保护模式 | 无操作超过 `Idle Timeout` 秒后自动触发 |

> 如果 Obsidian 在保护模式期间被重启，恢复出的空白 Tab 仍然带有「退出隐私模式」按钮；此时点击按钮会关闭空白 Tab 并回到其他笔记 Tab。

> 当设置中关闭 `Enable Privacy Guard` 时，不进行空闲监控；此时点击 Ribbon 图标会提示插件已在设置中禁用。

## 设置

| 配置项（英文 / 中文） | 默认值 | 说明 |
|---|---|---|
| Enable Privacy Guard / 启用 Privacy Guard | `true` | 是否启用空闲监控与自动进入保护模式 |
| Idle Timeout / 空闲超时 | `60` 秒 | 无操作超时时间，范围 1–86400 秒 |
| Hide Left Sidebar / 隐藏左侧边栏 | `true` | 进入保护模式时收起左侧边栏 |
| Hide Right Sidebar / 隐藏右侧边栏 | `true` | 进入保护模式时收起右侧边栏 |
| Hide Search Panel / 隐藏搜索面板 | `true` | 进入保护模式时关闭搜索面板；退出或下次启动时按原状态恢复 |
| Restore Previous Tab / 恢复之前的标签页 | `true` | 退出时恢复进入前的活动 Tab |
| Close Blank Tab On Exit / 退出时关闭空白标签页 | `true` | 退出时关闭空白 Tab；关闭后保留空白 Tab（下次进入时复用） |
| Show Status Indicator / 显示状态栏指示器 | `true` | 在状态栏显示 Privacy Guard 状态 |

配置保存在插件自己的 `data.json` 中（由 Obsidian `loadData` / `saveData` 管理），重启 Obsidian 后自动恢复。保护模式期间还会在同一文件写入内部字段 `pendingSearchRestore`，用于重启后恢复被关闭的搜索面板，恢复完成后自动清除。

## 工作流程

```mermaid
flowchart TD
    A[插件启用 / 布局就绪] --> B{Enable Privacy Guard?}
    B -- 是 --> C[ActivityMonitor 开始监听]
    C --> D[用户活动重置 setTimeout 空闲计时]
    D --> E{空闲超时?}
    E -- 否 --> D
    E -- 是 --> F[PrivacyManager.enterPrivacyMode]
    F --> G[暂停 ActivityMonitor]
    G --> H[记录当前活动 Leaf / ViewState / 侧边栏状态]
    H --> I[创建或复用 BlankView 空白 Tab 并激活]
    I --> J[收起左右侧边栏]
    J --> K[关闭搜索面板]
    K --> L[添加 body 类隐藏 Tab 栏/其他窗格/状态栏项/浮层]
    L --> M[保护模式生效]
    M --> N[用户点击 Ribbon 或执行 Exit Privacy Mode]
    N --> O[恢复之前的活动 Leaf]
    O --> P[恢复侧边栏状态]
    P --> Q[按配置关闭或保留空白 Tab]
    Q --> R[移除 body 类, 恢复 ActivityMonitor 计时]
```

## 隐私边界

本插件主要解决 Obsidian 界面意外暴露隐私的问题，**不能替代操作系统锁屏**。它无法：

- 阻止别人通过系统菜单重新打开笔记；
- 阻止别人通过快捷键打开文件；
- 隐藏操作系统通知；
- 防止截图、屏幕录制或系统级窗口切换；
- 隐藏独立的 Obsidian 弹出窗口（popout window）；
- 防止路过的人点击空白页中央的「退出隐私模式」按钮——该按钮为了可发现性对任何能操作电脑的人可见，本插件不是访问控制工具。

## 兼容性

- 最低 Obsidian 版本：`1.13.0`（见 `manifest.json` 和 `versions.json`）。
- 支持桌面端和移动端（`isDesktopOnly: false`）。

## 开发

```bash
npm install
npm run dev        # esbuild watch，生成 main.js
npm run build      # tsc 类型检查 + esbuild 生产构建
npm run typecheck  # 仅类型检查
npm test           # Vitest 单元测试（jsdom + Obsidian API mock）
```

### 目录结构

```text
logo.svg                    # 品牌 SVG Logo（盾牌 + 闭眼）
docs/privacy-mode.png       # 隐私模式空白页界面截图
src/
├── main.ts                 # 插件入口与生命周期、图标注册、命令/Ribbon/状态栏集成
├── settings.ts             # 设置清洗与声明式设置定义
├── activity-monitor.ts     # 用户活动监听与空闲计时器
├── privacy-manager.ts      # 进入/退出隐私模式的协调与失败回滚
├── blank-view.ts           # 空白 Tab 的自定义 ItemView（居中退出按钮）
├── workspace-manager.ts    # 工作区快照、空白 Tab、侧边栏、搜索面板、界面隐藏
├── i18n.ts                 # 中英文词条与语言检测
├── logo.ts                 # Obsidian 单色图标 SVG 与图标 ID
└── types.ts                # 类型、默认设置与常量
tests/
├── mocks/obsidian.ts       # 测试用 obsidian 模块替身
├── helpers/fake-workspace.ts
├── activity-monitor.test.ts
├── blank-view.test.ts
├── settings.test.ts
├── i18n.test.ts
├── workspace-manager.test.ts
├── privacy-manager.test.ts
└── main.test.ts
```

### 测试覆盖点

- 空闲计时：不提前触发、超时触发、各类 DOM / 工作区事件重置计时、高频事件节流、暂停/恢复、停止清理监听、重启、动态超时。
- 空白视图：独立 View Type、不显示标题、渲染带 Vault 名称的居中 SVG「退出隐私模式」按钮、不包含敏感内容、点击触发退出回调、关闭时清理内容。
- 工作区管理：快照与恢复、空白 Tab 创建/复用/关闭、侧边栏按配置收起并恢复、搜索面板按原侧边栏/主区域位置和查询恢复、不重复创建搜索标签、原 Tab 被关闭时按 ViewState 重建。
- 隐私协调：自动与手动进入、退出、已激活时幂等、保护模式下活动不退出、失败回滚、并发进入/退出、卸载清理。
- 国际化：中英文词条键集合一致且非空；使用 Obsidian 的 `getLanguage()` 检测语言。
- 插件集成：默认设置与持久化设置加载、无头图标注册、Ribbon / 命令面板、中英文界面、禁用与启用、状态栏指示、超时设置变更、模拟重启、卸载清理；测试中 `app.vault` 只暴露 `getName()`，验证插件不触碰 Vault 文件。

## License

[MIT](LICENSE)
