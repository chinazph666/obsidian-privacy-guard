<p align="center">
  <img src="logo.svg" alt="Privacy Guard logo" width="96" height="96">
</p>

<h1 align="center">Obsidian Privacy Guard</h1>

<p align="center">
  <a href="README.zh-CN.md">简体中文</a>
</p>

An Obsidian plugin that switches to a real blank tab, collapses both sidebars and closes the search panel after a period of inactivity, and hides UI elements that could expose note content. It prevents your notes from being visible if you accidentally switch back to Obsidian.

<p align="center">
  <img src="docs/privacy-mode.png" alt="Privacy Guard privacy mode screen with a large SVG shield button and the current vault name" width="720">
</p>

<p align="center"><em>Privacy mode: a blank tab with an SVG exit button and the current vault name.</em></p>

## Features

- Tracks window events (`mousemove`, `mousedown`, `keydown`, `wheel`, `touchstart`) and Obsidian workspace events (`active-leaf-change`, `file-open`) to detect whether you are idle.
- Enters privacy mode after 60 seconds of inactivity by default (timeout is configurable).
- Opens and activates a dedicated blank tab in privacy mode (custom view type `privacy-guard-blank`, not bound to any Markdown file, showing no file name or note content).
- Shows a prominent **Exit Privacy Mode** button in the center of the blank tab with a large SVG shield icon and the current vault name, so you can restore your previous workspace and tell which vault is protected.
- Collapses the left sidebar (file explorer) and right sidebar, and closes search panes (recording where each was open).
- Uses CSS to hide the tab header, other split panes, other status bar items, popups / modals / notifications and similar elements that could leak information.
- Once privacy mode is active, mouse or keyboard activity does not exit it; you must exit manually, which prevents accidental re-exposure.
- On exit, rollback, or the next launch after Obsidian was closed during privacy mode, restores closed search panes with their previous query and original sidebar, and restores the active tab and sidebar state from before privacy mode without creating duplicate search tabs.
- Available from both the ribbon icon and the command palette.
- Does not access the vault file system, read or modify any note file, or make network requests.
- UI supports English and Chinese: follows the Obsidian language setting (`zh*` uses Chinese, otherwise English), covering settings, ribbon tooltip, command name, status bar, notices and the exit button.
- Bundled SVG shield logo: `logo.svg` is used for branding, and the monochrome SVG in `src/logo.ts` is registered as an Obsidian icon for the ribbon button and blank tab icon.

## Installation

After building, copy the following files into your vault's plugin directory:

```text
<vault>/.obsidian/plugins/privacy-guard/
├── main.js
├── manifest.json
└── styles.css
```

Then enable **Privacy Guard** in Obsidian under **Settings → Community plugins**.

### From a GitHub release

Download `main.js`, `manifest.json` and `styles.css` from the latest release and place them in `<vault>/.obsidian/plugins/privacy-guard/`.

## Usage

| Action | How |
|---|---|
| Exit privacy mode | Click the **Exit Privacy Mode** button in the center of the blank page, click the shield icon in the ribbon, or run `Exit Privacy Mode` from the command palette |
| Enter privacy mode manually | When not in privacy mode and the plugin is enabled, click the ribbon shield icon |
| Enter privacy mode automatically | Triggered after no activity for `Idle Timeout` seconds |

> If Obsidian is restarted while privacy mode is active, the restored blank tab still has the **Exit Privacy Mode** button; clicking it closes the blank tab and returns to the other note tabs.

> When `Enable Privacy Guard` is turned off in settings, idle monitoring is disabled; clicking the ribbon icon shows a notice that the plugin is disabled in settings.

## Settings

| Setting (English / Chinese) | Default | Description |
|---|---|---|
| Enable Privacy Guard / 启用 Privacy Guard | `true` | Enable idle monitoring and automatic privacy mode |
| Idle Timeout / 空闲超时 | `60` seconds | Inactivity timeout, range 1–86400 seconds |
| Hide Left Sidebar / 隐藏左侧边栏 | `true` | Collapse the left sidebar when entering privacy mode |
| Hide Right Sidebar / 隐藏右侧边栏 | `true` | Collapse the right sidebar when entering privacy mode |
| Hide Search Panel / 隐藏搜索面板 | `true` | Close open search panes when entering privacy mode; they are restored with their previous state on exit or the next launch |
| Restore Previous Tab / 恢复之前的标签页 | `true` | Restore the active tab from before privacy mode on exit |
| Close Blank Tab On Exit / 退出时关闭空白标签页 | `true` | Close the blank tab on exit; when off, the blank tab is kept and reused next time |
| Show Status Indicator / 显示状态栏指示器 | `true` | Show the Privacy Guard status in the status bar |

Settings are stored in the plugin's own `data.json` (managed by Obsidian `loadData` / `saveData`) and restored automatically after restarting Obsidian. While privacy mode is active, the same file also holds an internal `pendingSearchRestore` field so closed search panes can be restored after a restart; it is cleared once restoration completes.

## How it works

```mermaid
flowchart TD
    A[Plugin enabled / layout ready] --> B{Enable Privacy Guard?}
    B -- Yes --> C[ActivityMonitor starts listening]
    C --> D[User activity resets setTimeout idle timer]
    D --> E{Idle timeout?}
    E -- No --> D
    E -- Yes --> F[PrivacyManager.enterPrivacyMode]
    F --> G[Pause ActivityMonitor]
    G --> H[Record active Leaf / ViewState / sidebar state]
    H --> I[Create or reuse BlankView tab and activate it]
    I --> J[Collapse left and right sidebars]
    J --> K[Close search panel]
    K --> L[Add body class to hide tab bar / other panes / status bar items / popups]
    L --> M[Privacy mode active]
    M --> N[User clicks ribbon or runs Exit Privacy Mode]
    N --> O[Restore previous active Leaf]
    O --> P[Restore sidebar state]
    P --> Q[Close or keep blank tab per settings]
    Q --> R[Remove body class, resume ActivityMonitor timer]
```

## Privacy boundaries

This plugin addresses accidental exposure of privacy through the Obsidian UI. **It is not a replacement for OS screen lock.** It cannot:

- Prevent someone from reopening notes through the system menu;
- Prevent someone from opening files through keyboard shortcuts;
- Hide OS notifications;
- Prevent screenshots, screen recording, or OS-level window switching;
- Hide separate Obsidian popout windows;
- Prevent a passerby from clicking the **Exit Privacy Mode** button in the center of the blank page — for discoverability the button is visible to anyone who can operate the computer, so this plugin is not an access control tool.

## Compatibility

- Minimum Obsidian version: `1.13.0` (see `manifest.json` and `versions.json`).
- Works on desktop and mobile (`isDesktopOnly: false`).

## Development

```bash
npm install
npm run dev        # esbuild watch, generates main.js
npm run build      # tsc type check + esbuild production build
npm run typecheck  # type check only
npm test           # Vitest unit tests (jsdom + Obsidian API mock)
```

### Project structure

```text
logo.svg                    # Brand SVG logo (shield + closed eye)
docs/privacy-mode.png       # Screenshot of the privacy mode blank view
src/
├── main.ts                 # Plugin entry and lifecycle, icon registration, command/ribbon/status bar integration
├── settings.ts             # Settings normalization and declarative settings definitions
├── activity-monitor.ts     # User activity listeners and idle timer
├── privacy-manager.ts      # Coordination and rollback for entering/exiting privacy mode
├── blank-view.ts           # Custom ItemView for the blank tab (centered exit button)
├── workspace-manager.ts    # Workspace snapshot, blank tab, sidebars, search panel, UI hiding
├── i18n.ts                 # English/Chinese strings and language detection
├── logo.ts                 # Obsidian monochrome icon SVG and icon ID
└── types.ts                # Types, default settings and constants
tests/
├── mocks/obsidian.ts       # Obsidian module stub for tests
├── helpers/fake-workspace.ts
├── activity-monitor.test.ts
├── blank-view.test.ts
├── settings.test.ts
├── i18n.test.ts
├── workspace-manager.test.ts
├── privacy-manager.test.ts
└── main.test.ts
```

### Test coverage

- Idle timing: no early trigger, timeout trigger, DOM / workspace events reset the timer, high-frequency event throttling, pause/resume, stop cleans up listeners, restart, dynamic timeout.
- Blank view: separate view type, no title, renders the centered SVG exit button with the vault name, contains no sensitive content, click triggers exit callback, cleans content on close.
- Workspace management: snapshot and restore, blank tab create/reuse/close, sidebars collapsed and restored per settings, search panes recorded and restored to their original sidebar/main container with their query, no duplicate search tabs, original tab rebuilt from ViewState if it was closed.
- Privacy coordination: auto and manual enter, exit, idempotent when already active, activity in privacy mode does not exit, rollback on failure, concurrent enter/exit, cleanup on unload.
- i18n: English and Chinese key sets match and are non-empty; language detection uses Obsidian's `getLanguage()`.
- Plugin integration: default and persisted settings loading, headless icon registration, ribbon / command palette, English and Chinese UI, disable and enable, status bar indicator, timeout change, simulated restart, unload cleanup; test `app.vault` only exposes `getName()`, verifying the plugin never touches vault files.

## License

[MIT](LICENSE)
