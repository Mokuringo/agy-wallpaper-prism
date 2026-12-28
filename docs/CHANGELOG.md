# Changelog · 更新日志 (`agy-wallpaper-prism`)

**语言 / Language**: [简体中文](#简体中文更新日志) · [English](#english-changelog) · [返回 README](../README.md) · [文档索引](./README.md)

---

## 简体中文更新日志

### `v2.6.0` (2026-12-28) — Antigravity `v2.36`–`v2.43` 兼容性升级与官方 `/theme` 无缝共存

- **清理非标准 Sidecar 权限声明（`sidecars/prism_studio/sidecar.json`）**：移除残留的非标准 `"agent_permissions": { "allows_user_interactions": false }`，避免 Antigravity `v2.42+` 误触发 **Needs Review** 暂停启用。
- **官方 `/theme` (`v2.43.0+`) 共存与 `host-native` 真透传（`src/host/wallpaper-inject.js`, `src/host/index.mjs`, `src/host/inspector-inject.js`, `src/host/panel-inject.js`）**：
  - Prism `#agy-prism-stage` 动态壁纸就绪时，以纯 CSS + 几何守卫非破坏抑制 `#root` 内原生主题壁纸 `<img>` 防止双图叠加，关闭皮肤或清空壁纸时自动还原。
  - 修复 `colorScheme: 'host-native'` 不再用 `!important` 覆盖原生/自定义主题的 `--primary`、`--link`、`--sidebar`、`--card`、`--border`、`--popover`、`--muted-foreground`，且 `syncSidecarIframes()` 在 `host-native` 下跳过向同级 Sidecar 广播硬编码色板。
  - 收紧 `SOLID_POPOVERS` `.surface-glass` 通配规则，保护 Home 磨砂问候胶囊、悬浮回顶按钮与折叠态 Floating Composer；在 `wallpaper-inject.js` 与 `panel-inject.js` 补齐 `data-agy-theme` / `theme-light` / `data-theme` 极性检测与监听。
  - 修复 `v2.43.1` 实测视觉问题：消除侧栏/浏览器面板展开时由同级工作区样式（如 `ag-ws-host-workspace-styles`）及分屏标题条覆盖导致的顶栏纯黑横条（保持 `#agy-prism-css` 位于 `<head>` 末尾并透明化 `@container/titlebar`、`[data-side-panel-strip]`、`[data-main-content-header]`、`[data-tiling-pane]` 顶栏与 `[data-testid="window-controls-reserve"]`）；消除 `body[data-agy-theme]` `.agy-row-actions::before` 矩形遮底并适配快速置顶扩展容器的侧栏悬浮渐隐遮罩（避免标题被过早虚化裁半）；统一 Floating Composer `.surface-composer` 透明毛玻璃层。
- **最大化侧栏 Floating Composer 适配（`src/studio-ui/styles.css`, `src/studio-ui/styles/editor.css`, `src/host/panel-inject.js`, `sidecars/prism_studio/cdp-bridge.mjs`）**：
  - 为 `>=840px` 宽屏/最大化侧栏补充底部安全留白（`>=84px`），避让底部居中的 Floating Composer 胶囊；在 `panel-inject.js`（`NON_MAIN_COMPOSER_SEL`、`positionTriggersAndSheet`）与 `<= 6,144 B` 微引导中排除 Floating Composer / 非主输入槽位挂载并自动避让角标。
- **Studio 色彩解析、新 DOM 加固、Enhanced File Viewer 与前瞻更新白名单（`src/studio-ui/{app,optics,state}.mjs`, `src/engine/tar-safe.mjs`, `scripts/pack-release.mjs`, `sidecars/prism_studio/cdp-bridge.mjs`, `skills/wallpaper-prism/SKILL.md`, `README.md`）**：
  - 升级 Studio `parseCssColorToRgb` / `inferPolarityFromCssVars` 支持 `#rgb`、`#rrggbb`、`rgb()`、`rgba()`、`oklch()`，并使 `host-native` 真正继承宿主 `theme-change` 色板变量。
  - 加固 `v2.38` Composer 雪霜装饰排除、`v2.39`/`v2.40` 重设计侧栏与 Plugins / Automations 页面、浅色模式 Diff Gutter 与 `v2.43` Enhanced File Viewer（CSV/TSV/SVG/HTML）预览可读性；`selectHubTargets` 防御性排除 `antigravity-file://` 与 `ui://`。
  - 前瞻放宽 `tar-safe.mjs` 与 `pack-release.mjs` 的 `ALLOWED_PLUGIN_JSON_KEYS` 至官方 15 键（含 `$schema`、`skills`、`license`、`keywords`、`extensions`），同时 `v2.6.0` 自身 `plugin.json` 严守传统 10 键以保障 `v2.5.2` 一键无缝自更新；同步文档 **Plugins (Customizations)** 术语与 `/theme` 共存说明。

### `v2.5.2` (2026-12-23) — 修复 NTFS Junction / 符号链接下 ESM 主入口误判（PR `#27`）

- **社区贡献致谢**：诚挚感谢 [`@Mokuringo`](https://github.com/Mokuringo) 精准定位并贡献高质量 **PR `#27`**。
- **ESM 主入口路径规范化（PR `#27`，`src/engine/is-main-entry.mjs`, `sidecars/prism_studio/main.mjs`, `scripts/build.mjs`, `scripts/install-local.mjs`, `scripts/pack-release.mjs`, `test/cdp-browser.mjs`）**：
  - 修复当 `%USERPROFILE%\.gemini` 等祖先目录为 Windows NTFS Junction 或符号链接时，Node.js 的 `import.meta.url` 展开真实路径而 `resolve(process.argv[1])` 保留逻辑路径导致 `isMainEntry()` 误判为 `false`、Sidecar 未启动 HTTP 服务即退出（`exited prematurely before becoming ready`）的问题。
  - 新增统一 `isMainEntry(importMetaUrl, argv1)`：优先保留零 I/O URL 快速比对，未命中时通过 `realpathSync.native`（带 `realpathSync` 回退）展开真实路径并在 Windows 下忽略大小写比对，全仓 5 处主入口判定全部收敛。
- **回归测试与验证（`test/junction-symlink-regressions.mjs`, `test/verify-all.mjs`, `package.json`）**：
  - 新增 `test/junction-symlink-regressions.mjs`（3 项回归测试，覆盖单元测试、祖先 Junction/Symlink 下真实拉起 Sidecar 验证 `/api/healthz` 200 与模块 `import` 惰性）并接入 `npm test` 与 `verify-all.mjs` 语法/SHA-256 校验清单。

### `v2.5.1` (2026-12-21) — Web 壁纸音频与实时属性稳定化（PR `#25`）、Scene `visible.user` 动态属性联动与历史缓存一键清理（Issue `#26`）

- **社区贡献与反馈致谢**：诚挚感谢 [`@asekia`](https://github.com/asekia) 贡献高质量 **PR `#25`**，并感谢 [`@LoongPhoenix520`](https://github.com/LoongPhoenix520) 详细定位 **Issue `#26`** 及提出历史缓存清理建议。
- **Web 壁纸音频与实时属性稳定化（PR `#25` 及后续加固，`src/host/wallpaper-inject.js`, `src/engine/runtime/web-audio-watchdog.mjs`, `src/engine/runtime/web-shim.mjs`, `src/studio-ui/app.mjs`）**：
  - 保留背景 Web iframe 预加载并在开场 overlay（Web / scene-live）存活期间临时静音、开场移除后按主控状态恢复；有声 Web 壁纸改走 loopback HTTP 路由避免 `plugin://` 媒体通道卡死。
  - 属性变更通过 `props` 消息增量派发（未加载完暂存补发），不再重挂载 iframe；属性面板点击「应用」后立即关闭抽屉给出响应反馈。
  - 新增 HTML `<audio>` 停滞恢复看门狗，并在 `loadedmetadata` 恢复回调内补齐二次状态复查（防止加载窗口内静音/隐藏后误拉起播放）。
- **Scene 类壁纸声明式 `visible.user` 动态属性联动与历史缓存一键清理（Issue `#26`，`src/engine/pkg-scene.mjs`, `src/engine/scene-puppet.mjs`, `src/engine/media-server.mjs`, `src/engine/index.mjs`, `sidecars/prism_studio/main.mjs`, `src/studio-ui/tabs/system.mjs`）**：
  - 新增 `evaluateSceneVisible()` 与 `computeScenePropsHash()`，在 `inspectSceneManifestLayers()`、`inspectSceneContainerInternal()` 与 `parseSceneGraph()` 中对 `visible.user`（对象 `{ name, condition }` 条件与布尔属性直绑，含父节点继承）求值。
  - 多视频 Scene 容器改为优先选取当前可见图层引用的 `.tex`/`.mp4`（不再盲选体积最大条目），并按视频条目与属性哈希隔离磁盘及内存缓存；媒体服务 `/scene-video`、`/mse-fmp4`、`/scene-image`、`/scene-bundle`、`/scene-tex`、`/scene-live`、`/video-stage` 均接入 `runtimeContext.wireProps` 与 `?pv=<hash>` 查询参数，自然触发宿主端 `mediaKey` 无缝重载（注：依赖原生 SceneScript API 的 `visible.script` 交互脚本不在本次声明式支持范围内）。
  - 在 `Host & System` 缓存目录设置旁新增带 inline 二次确认的「清理历史缓存（保留当前使用壁纸）」按钮及 `POST /api/cache/clear` 接口，一键释放非当前生效壁纸与非当前场景的解包缓存。

### `v2.5.0` (2026-12-17) — 多图层 Scene 合成、MDLV/MDLS/MDLA WebGL2 骨骼动画（Issue `#24`）与 Web 壁纸音频控制（PR `#23`）

- **社区贡献与反馈致谢**：诚挚感谢 [`@ccbbd445`](https://github.com/ccbbd445) 贡献 **PR `#23`** 并深度定位 **Issue `#24`**。
- **Web 壁纸音量与静音控制接入（PR `#23`，`src/engine/runtime/web-shim.mjs`, `src/engine/media-server.mjs`）**：
  - 将 Quick Prism 与 Studio 的静音/音量配置（`audioConfig` 与 `we-lifecycle`）接入 Web 壁纸运行时，拦截离屏 `HTMLMediaElement.prototype.play()`，保留作者原生静音设置且严格隔离 `/scene-live/` 路径。
  - 后续加固：补齐 `volume != null && volume !== ''` 判空避免空值被转成 `0` 覆盖默认音量；在 `trackedMediaRefs` 达到 256 项时自动压缩清理已失效 `WeakRef`。
- **多图层 Scene 合成与 MDLV/MDLS/MDLA 实时 WebGL2 骨骼动画（Issue `#24`，`src/engine/scene-puppet.mjs`, `src/engine/pkg-scene.mjs`, `src/engine/media-server.mjs`, `src/engine/runtime/web-shim.mjs`）**：
  - **多图层场景图与第 0 帧蒙皮合成**：新增 `parseSceneGraph()` 与 `compositeSceneToRgba()`，解析 `general.orthogonalprojection`、传播父子变换与可见性（最长 32 层）、跳过 `models/util/*` 工具层与含 `engine.timeOfDay` 的夜间滤镜脚本层，支持 `normal`/`translucent`/`additive`/`multiply`/`screen` 混合与第 0 帧骨骼深度排序光栅化（含 TEX 内嵌 PNG 解码）；对纯自定义着色器或无正交投影场景自动保持原有单贴图 / `preview.jpg` 回退（兼容 `S3-08`）。
  - **WebGL2 GPU 实时骨骼动画**：新增 `parseMdlPuppet()`（支持 `MDLV0013..0023`、`MDLS0002..0004`、`MDLA0002..0006`、`loop`/`mirror`/`single` 及动态深度轨道）与 `evaluatePuppetPose()`（非叠加装配层 + 叠加摆动层混合）；在 `media-server.mjs` 新增 `/scene-bundle/<token>` 与 `/scene-tex/<token>/<idx>` 路由，并在 `/scene-live/<token>` 中通过 WebGL2 `RGBA32F` 骨骼矩阵纹理（`texelFetch` GPU Linear Blend Skinning）与逐帧深度排序驱动实时动画，异常时无缝回退至 `#stage-bg`。
- **回归测试与版本同步（`test/verify-all.mjs`）**：
  - 新增 `S2-13`（Web 壁纸音频控制）与 `S2-14`（多图层合成、`timeOfDay` 跳过、`MDLV0023/MDLS0004/MDLA0006` 解析与 `/scene-bundle`/`/scene-tex`/`/scene-live` 路由）回归套件，全量 **66/66 PASS**。
  - 全仓 8 处版本锚点、文档与纯 LF `sidecars/prism_studio/index.html` 同步升级至 `v2.5.0`。

### `v2.4.4` (2026-12-10) — 修复 Settings 等弹窗/浮层内粘性头部深色块（Issue `#22`）

- **社区反馈致谢**：诚挚感谢 [`@a135309`](https://github.com/a135309) 反馈并精准定位 **Issue `#22`**。
- **修复 Settings 等弹窗/浮层内粘性头部深色块（Issue `#22`，`src/host/wallpaper-inject.js`, `src/host/index.mjs`）**：
  - **问题根因**：Settings 弹窗（`.settings-modal-container`）等弹窗/浮层内的 `.sticky.bg-sidebar` / `.sticky.bg-background`（如左上角「搜索设置」吸顶头）此前未挂接弹窗后代排除，导致被 `SB_STICKY_B`（Static `sbStickyGlobalB`）命中并绘制深色 `--prism-surface-sticky-sidebar` `::before` 伪元素色块。
  - **零特异性双端统一守卫**：在 Live（`src/host/wallpaper-inject.js`）与 Static（`src/host/index.mjs`）以零特异性组合 `:where(${DIALOG_DESCENDANT_EXCLUDE}):not(:where([aria-modal="true"] *, [data-radix-dialog-content] *, [data-base-ui-portal] *, dialog *))` 复用既有 10 项 `DIALOG_DESCENDANT_EXCLUDE` 并补齐 4 类标准弹窗/门户选择器（合计覆盖 **14 类**弹窗/门户/浮层容器，`+(0, 0, 0)` 特异性增量），统一守卫 `SB_STICKY_A`（`sbStickyA`）、`SB_STICKY_B`（`sbStickyGlobalB`）与 `SB_STICKY_SIDEBAR_B`（`sbStickySidebarB`），一并避免弹窗内嵌套 `<aside data-side-panel-body>` 误命中。
  - **保留主内容区与侧栏对齐**：未将 `SB_STICKY_B` 限死到 `LEFT_SB_SCOPE`，完整保留 `#v234-cust-sticky-bar` 等主内容区非弹窗吸顶栏的玻璃防透字 `::before` 背板；侧栏 4 套样式（`capsule` / `underline` / `accordion` / `tree`）及 `balanced` / `native` 保持 Live 与 Static 1:1 对齐；`buildHostMicroBootstrap` 保持 **`+0 B`** 增量（`<= 6,144 B`）。
- **回归测试与版本同步（`test/verify-all.mjs`）**：
  - 补强 `test/verify-all.mjs` 套件 **`S3-03`** Live & Static 回归断言，验证 Settings 弹窗与独立弹窗/门户粘性后代 `::before` `content === "none"` 且与同弹窗非粘性兄弟背景色一致（非透明），并覆盖 `accordion` / `underline` / `tree` 下 Branch B 覆写清除。
  - 全仓版本锚点、文档与确定性纯 LF `sidecars/prism_studio/index.html` 同步升级至 `v2.4.4`。

### `v2.4.3` (2026-12-09) — Linux/macOS 跨平台 CDP 支持、4K60 MSE 关键帧安全驱逐、Scene/Web/Quick Prism/侧栏体验与 Sidecar 隔离加固

- **社区贡献者致谢**：诚挚感谢 [`@SparkBubble`](https://github.com/SparkBubble)（PR `#17`）、[`@zmzwynzj`](https://github.com/zmzwynzj)（PR `#16`、`#21`）与 [`@hongfeng-nex`](https://github.com/hongfeng-nex)（PR `#18`、`#19`、`#20`）在本周期贡献的 6 项高质量 PR；以下变更已全部完成跨平台/无头 Chromium 深度加固并合入本版本。
- **Linux / macOS 完整跨平台 CDP 发现、无损启动器与跨平台 UI/CLI（PR `#17`，`47b7d03` → `197e013` → `136cb84`）**：
  - **跨平台 `DevToolsActivePort` 与宿主发现（`D3`）**：支持 `AGY_BROWSER_ACTIVE_PORT_FILE`、`AGY_PROFILE_DIR`、`ANTIGRAVITY_USER_DATA_DIR`、Windows `%APPDATA%`、macOS `~/Library/Application Support` 与 Linux `$XDG_CONFIG_HOME` / `~/.config` / Flatpak / Snap 路径按新近度自动发现，严格保持 `profileDir` 隔离与默认 `9222` 端口守卫；扩展 `resolveAntigravityExe()` 覆盖 macOS/Linux 安装路径并新增 `resolveMacAntigravityAppBundle()`。
  - **无损启动器**：Linux 按 FreeDesktop XDG 规范生成用户级覆写 `~/.local/share/applications/*.desktop`（免 `sudo`、保留引号/字段码与 `[Desktop Action *]`、不改系统文件）；macOS 生成零依赖原生 `.app` 启动器 `~/Applications/Antigravity (Prism Glass).app`（`LSUIElement=true`、不破坏宿主代码签名、带标记安全卸载）。
  - **跨平台 Studio UI / CLI 与快捷键防护（`D7`, `D19`）**：原生 CDP 连通时展示柔和的 `NATIVE CDP READY` 状态与平台启动指引，双语 `i18n` 扩充至 **`516` 键**（`516 === 516`）；修复 `CdpSession.close()` 挂起 Promise 与回调生命周期（`D19`）；微引导与 `panel-inject.js` 采用 `e.code` 支持 macOS `⌥⌘W` / `⌥⌘⇧R`（紧急恢复 `⌥⌘⇧R` 位于 `<= 6,144 B` 微引导），并在 `.monaco-editor` 内为 Vim 用户防护 `4× Esc`（`D7`）；加固提交 `136cb84` 补齐 ReDoS 修复、启动器护栏、8 字段状态刷新与跨平台单测 **`S2-11`**。
- **4K60 MSE 驱逐按视频关键帧对齐与长 GOP / 配额恢复（PR `#21`，`e5927cd` → `acdb9b4` → `e3512d4`）**：
  - 新增无拷贝流式 ISOBMFF 解析器 `createMseKeyframeIndex` 将高码率 MSE 滚动驱逐边界严格对齐至视频关键帧，避免切段解码失真或黑屏。
  - 加固提交 `e3512d4` 完善驱逐边界判定、流中配额耗尽（`QuotaExceededError`）回退、长 GOP 恢复、非连续缓冲裁切、过期 `onVideoError` 守卫、`isMseHeadEvicted()` GC 驱逐循环重挂载及 9 组回归测试。
- **Scene 多层透明 `.tex` 过滤与 `web`/`scene` `plugin://` 探测回退（PR `#16` `f32c2ad` → `7ffde4c` → `a4031d9`；PR `#18` `3741735` → `ef4d0da` → `ac41bd8`；交叉 E2E `daff200`）**：
  - **PR `#16`**：自定义着色器多层 Scene 壁纸识别并跳过半透明覆盖层 `.tex`，优先提取不透明背景 `.tex` 或优雅回退高清预览图；`a4031d9` 加固 PNG 边界校验、延迟编码、负缓存与 Linux 路径处理。
  - **PR `#18`**：挂载 `web`/`scene` 壁纸 iframe 前执行 `350ms` `HEAD` 探测避免空白错误页顶掉原壁纸；`ac41bd8` 加固 `alivePluginOrigins` 跨类型防毒化、过期 iframe 事件防取消新探测定时器、冷启动 `__prismProbing` 防重入与 `S3-08` 回归；`daff200` 新增 PR `#16` + `#18` 交叉 E2E 验证。
- **Quick Prism 壁纸库滚动位置保留与原地激活更新（PR `#19`，`20a78f7` → `19df331` → `981db64`）**：
  - 在 `Ctrl+Alt+W` Quick Prism 浮窗内切换壁纸时保留列表滚动位置并原地更新激活卡片，不再跳回顶部；`981db64` 补齐 `close()` 缩略图观察器重置、`structSig` 结构签名防漏刷与回归测试。
- **侧栏 `capsule + balanced` 粘性分组标题 3px 底部呼吸间距及作用域加固（PR `#20`，`c5585f0` + 收口加固）**：
  - 严格限定左侧栏作用域与共享 `buildStickySelectors`，保护非侧栏 `.sticky.bg-background` 工具栏与 `accordion`/`underline`/`tree` 样式，实现 Live 与 `static-css` 1:1 同步对齐。
  - 合入收口加固将宿主 `padding-bottom: 3px`、`::before` inset 与 `.group/section-header` 压缩规则统一门控至 `capsule + balanced`（消除 `capsule + native` 下固定 `24px` 槽位含 `20×20px` 原生按钮的 `+3px` 纵向溢出，以及自动高度行 `+3px` 高度膨胀如 `20px -> 23px` 的回归），移除无效 `.nav-section-label` 选择器，复用单次 `buildStickySelectors` 实例，并在无头 Chromium 套件 **`S3-03`** 补齐 Live/Static、`capsule + native`、Branch B 独占探针与三类非胶囊样式完整覆盖。
- **Sidecar `dataDir` 继承防呆与遗留版本漂移修复（`sidecars/prism_studio/main.mjs`, `src/host/index.mjs`, `test/verify-all.mjs`）**：
  - 新增纯函数 `extractRequestedDataDir()` 与导出 `resolvePrismStudioDataDir()`：当 `createPrismStudioServer()` 传入自定义 `options.engine` 且省略/空白 `options.dataDir` 时，自动继承 `options.engine.store.dataDir`（兜底 `options.engine.dataDir`），显式 `options.dataDir` 保持最高优先级，默认无 `engine` 启动路径 100% 不变；同步暴露返回值 `dataDir` 字段并新增隔离诱饵回归单测 **`S2-12`**，杜绝测试或诊断脚本误接管宿主在线 Sidecar。
  - 修正 `src/host/index.mjs` 遗留静态注释常量 `VERSION` 漂移（`2.4.0 -> 2.4.3`），全仓版本号、确定性 `index.html` 构建产物及文档同步升级至 `v2.4.3`。

### `v2.4.2` — 输入栏 `#agy-prism-pill` 重挂载恢复、多窗格活跃跟随与零空转观测加固

- **致谢 [`@zmzwynzj`](https://github.com/zmzwynzj)（PR `#15`）**：感谢指出面板关闭态下 React 重建输入栏导致 `#agy-prism-pill` / `#agy-prism-pill-css` 丢失与多窗格输入栏跟随问题并提出初始修复方向；本版本基于该方向完成了全链路工程加固与自动化回归验证。
- **统一过滤槽位解析与多窗格活跃跟随（`src/host/panel-inject.js`）**：
  - `resolvePillHostSlot()` 直接查询 `.agy-composer-footer`（不再强依赖 `> div:first-child`），并按「活跃对话窗格 > 新建对话输入栏 > 主输入栏兜底 > 非活跃对话窗格」优先级选择目标槽位；所有 4 个 legacy 兜底选择器均纳入同一套 `isEligiblePillSlot()` 校验，彻底阻止误挂到离屏 `#ide-workbench-probe`（`left: -9999px`）或 `nonMain`（侧栏 / 问题标签 / 子代理 / 语音坞）输入栏。
  - 仅在 `window.innerWidth > 0 && window.innerHeight > 0` 时执行视口相交裁剪，防止最小化/零视口（`0×0`）窗口误删或错移已有胶囊；并增加 `closestSafe()` / `matchesSafe()` / `querySelectorAllSafe()` 保护兼容 `MockNode` VM 环境。
  - `PILL_CSS` 补充 `flex:0 0 auto;min-width:0;box-sizing:border-box;` 防止窄输入栏内胶囊被压缩。
- **零空转恢复状态机与过滤型 `MutationObserver`（`src/host/panel-inject.js`）**：
  - `mountInlinePill()` 在确认 `hostSlot` 存在后才注入 `#agy-prism-pill-css`，并在无槽位视图自动清理残留样式；`isPillStale()` 在 Home / 无槽位视图保持 `false`（`0` 样式空转），同时在 `triggerMode === 'pill'` 重新挂回含胶囊的缓存脱离 footer 时准确隐藏兜底角标。
  - 新增 `syncPillRecovery()` 与微任务合并 `schedulePillRecovery()`：恢复完成后通过 `domObserver.takeRecords()` 消费自产变更消除重复触发，且在 Quick Prism 浮窗打开期间（`ui.open === true`）绝不重算移动 `els.sheet`；同步升级 `syncHousekeepTimer()` 与 `ingestState()` 对齐兜底角标显隐。
  - `domObserver` 监听 `doc.body`（`childList` / `subtree` / `attributes: ['data-pane-unfocused', 'hidden', 'aria-hidden']`）与 `doc.head`（`childList`），并通过 `isMutationRelevantForPill()` 过滤 Prism 自身 UI 及流式对话文本/节点增量（流式输出期 `0` 次强制 `getBoundingClientRect()` 布局读取），搭配捕获级 `focusin` / `pointerdown` 监听与 `destroy()` 微任务防复活清理。
- **自动化回归测试覆盖（`test/verify-all.mjs`）**：强化 `panel.js` 加载后所有 `#agy-prism-pill` 位置与可视区断言，新增无头 Chromium E2E 套件 **`S3-13`** 完整覆盖 lazy-stub 交接、面板关/开双态 footer 重挂载与 `els.sheet` 零位移、`#agy-prism-pill-css` 丢失自愈、多窗格 `data-pane-unfocused`/`hidden`/`aria-hidden` 切换与 `nonMain`/离屏排除、Home 无槽位零空转、缓存脱离 footer 重挂隐藏角标、`0×0` 零视口防护、120 批异步流式输出 `0` 布局读取压力测试及 `destroy()` 防复活。

### `v2.4.1` — 可选自定义开场动画（支持 Wallpaper 动态壁纸与自定义视频）及文档全面翻新

- **新特性：可选自定义开场动画（Opening Animation，默认关闭）**
  - **配置 Schema 与双语 i18n（`src/shared/schema.mjs`, `src/shared/i18n.mjs`）**：新增 12 项 `intro*` 配置键（`introEnabled: false` 默认关闭、`introSourceMode: 'wallpaper' | 'custom'`、`introWallpaperId`、`introCustomVideoPath`、`introCustomVideoName`、`introDurationSec` `0..30s`、`introFadeOutMs` `200..2000ms`、`introMuted`、`introVolume`、`introSkippable`、`introFit`、`introShowProgress`），并新增 32 组中英 100% 对等 `intro.*` 词条。
  - **独立存储与完整流媒体管线（`src/engine/{store,media-server,index}.mjs`, `sidecars/prism_studio/{main,cdp-bridge}.mjs`, `src/host/index.mjs`）**：新增 `<dataDir>/intro/` 独立视频存储（`saveIntroVideo` / `removeIntroVideo`，支持 `MP4/WebM/MOV/MKV/M4V/OGV` 最大 `512 MiB`，SHA-256 去重且绝不污染壁纸库）；在 `media-server.mjs` 新增抗 `syncLibrary()` 重置的 `registerIntroFile()`，并通过 `buildClientSkinPayload` 复用完整回环 `HTTP 206`、`fetch+blob` 与 `/mse-fmp4/` 流媒体通道；新增受鉴权接口 `POST /api/intro/upload`、`POST /api/intro/clear`、`POST /api/intro/preview` 及宿主 RPC `intro.preview`。
  - **宿主微内核全屏开场叠加层（`src/host/wallpaper-inject.js`）**：对 `buildHostMicroBootstrap`（`<= 6,144 B`）保持 **`0 B` 增量**；新增 `#agy-prism-intro-overlay`（`data-browser-occluder="true"` 与防汉化隔离，支持视频、`Scene`、`Web` 与图片开场），通过 `window.__agyPrismIntroPlayed` 保证每会话仅自动播放一次，内建 `4.5s` 首帧解码 Fail-Open 看门狗、自动静音防浏览器拦截降级、底部进度条与可跳过胶囊（点击 / `Esc` / `Space` / `Enter`），并支持工作台一键实时预览（`introPreviewNonce`）与软停用 / `Ctrl+Alt+Shift+R` 即时清理。
  - **Studio 工作台播放页开场动画配置面板（`src/studio-ui/{tabs/playback,app,state}.mjs`, `styles.css`）**：在「播放」标签页顶部新增 **「🎬 开场动画」** 专属面板，支持一键开关、在「Wallpaper 动态壁纸」（含动态壁纸网格筛选与「选用当前壁纸」快捷按钮）与「自定义视频」（一键上传与移除）间自由切换、快捷时长与全部播放参数调节，以及 **「▶ 立即在宿主窗口预览」**。
- **文档全面翻新**：同步升级 [`README.md`](../README.md)、[`docs/README.md`](./README.md)、[`docs/CHANGELOG.md`](./CHANGELOG.md)、[`docs/dsh-parity-spec.md`](./dsh-parity-spec.md) 与 [`skills/wallpaper-prism/SKILL.md`](../skills/wallpaper-prism/SKILL.md) 至 `v2.4.1`（严格保留 `D1` 冻结基线 `docs/AI_HANDOFF.md` 零改动）。

### `v2.4.0` — 12 区域对话气泡与控件玻璃化、默认无毛玻璃、4K60 MSE 零闪烁流控与 Scene 高清 `.tex` 解码

- **新特性：12 区域对话气泡与宿主控件玻璃化体系（默认无毛玻璃）**
  - 将 `REGION_IDS` 从 8 个扩展至 **12 个区域**（`src/shared/schema.mjs`）：新增 `userBubble`（用户消息气泡）、`assistantBubble`（AI 回复与任务卡）、`codeBlock`（代码块与表格）及 `controls`（按钮、输入框、分段切换、标签页、滚动条滑块与浮动胶囊），与原有 8 个区域统一归档。
  - **默认无毛玻璃与 `Crisp Glass`（`crisp`）预设**：`ZERO_BLUR_BY_DEFAULT_REGIONS`（`card`、`userBubble`、`assistantBubble`、`codeBlock`、`controls`）默认 `style: 'none'` / `blur: 0`，移除隐藏 `chipBlurPx` 自动模糊并收紧 `.surface-glass` 浮窗白名单；原有 7 个外框/浮窗区域保持 `glassBlur: 16`，新增 5 号预设 **`清透无雾 / Crisp Glass`（`crisp`）** 实现全区域 `0px` 零模糊。
  - **5 种玻璃材质风格与 9 项光学属性**：全面支持 `GLASS_STYLES`（`none` / `frosted` / `crystal` / `tinted` / `solid` + `auto`）、`saturation`（`50..220%`）与 `elevation`（`0..2×`，`F-02` 零透明度归零防护阻止透明正文产生幽灵阴影）；`REGION_OPTICAL_KEYS` 扩充至 9 项，`i18n.mjs` 扩充至 463 组中英双语词条。
  - **宿主 live & `static-css` 双引擎 `1:1` 对齐与防叠框守卫**：实现 `F-03` `body[data-agy-theme]` `(0,4,1)+` 控件高优先级规则、`F-04` 外层 `<pre>` 镂空单框渲染与语法保留 + `planner-response-text` 模糊时自动抑制内部代码块嵌套 `backdrop-filter` + `SOLID_POPOVERS` `.surface-glass` 精细排除、`F-06` 驼峰排版/连字符表面变量命名规范，以及 `.agy-takeover-frame` / `[data-testid="artifact-card"]` 卡片归属精确隔离。
  - **Studio UI、双形态可视化编辑器、拾取器与 Quick Prism 全端联动**：新增共享 `renderRegionStyleRow` / `renderRegionOpticalControlsHtml`（`controls.mjs`）、`F-05` 将 `codeReadabilityMode` 移入 `codeBlock` 并保留 `elevation` 浮点精度、Quick Prism 5 列预设 + 行内风格循环胶囊 + 9 键重置，以及 `inspector-inject.js` 12 区域实时拾取器（`0 B` 微引导增量，守卫 `#hub-interactive-btn -> composer`）。
- **流媒体、Scene 高清提取与窄屏修复（合入 PR `#12` `235df43`、PR `#13` `4e918fb` 与 `F-01` 加固）**
  - 感谢 **`@zmzwynzj`** 贡献 **PR `#12`**（`c88183c`）与 **PR `#13`**（`64229de`）：
    - **Priority 0 MSE 与 4K60 保护**：静音大/长视频（`>= 100 MiB` 或 `>= 90s`）直连 `/mse-fmp4/` 释放宿主流通道；支持 `alignMseInitialPts` HEVC 初始 PTS 对齐、`48/64/80 MiB` 字节感知前瞻驱逐、`<2s` 与暂停态 `QuotaExceededError` 无封面闪烁恢复、零黑屏同源循环重挂载（`abortWrapNetworkControllers` + `isSameMediaRemount` `cut`），以及 `vidSeekStallCount` `seeking` 死锁自愈。
    - **`F-01` 解静音无缝重挂载与流控扩容**：`mediaKey` 编码大视频音频状态以实现解除静音自动重挂载，并将 `sidecars/prism_studio/main.mjs` `MAX_CONCURRENT_STREAM_PROXIES` 提至 `4`（含 TCP RST 驱逐与 `10s` 背压清理）。
    - **零依赖 Scene 高清 `.tex` 与 `web` 适配**：`src/engine/pkg-scene.mjs` 纯 Node 标准库解码 `TEXB0001..0004`（LZ4 + `PNG/JPEG/WebP` + `RGBA8888/DXT1/3/5` -> `/scene-image/`），`web` 壁纸注入 `<base href>` / `viewport` / 随机文件与媒体监听 Shim 并支持 AC 下 `2×` DPR 与 `1:1` 清晰渲染。
    - **`<840px` 窄屏工作台统一滚动**：修复窄侧栏下 `.prism-workspace` 统一滚动、粘性 `.prism-tabs-bar`（`scroll-margin-top: 56px`）、第 27 项后虚拟滚动与 `0×0` `#app` Soft Sleep 检测。
- **文档与测试升级**：同步 [`README.md`](../README.md)、[`SKILL.md`](../skills/wallpaper-prism/SKILL.md)、[`CHANGELOG.md`](./CHANGELOG.md) 与 [`dsh-parity-spec.md`](./dsh-parity-spec.md) 至 `v2.4.0`，并在 `test/verify-all.mjs` 新增 `S3-08`（PR `#12` + `F-01`）、PR `#13` 4K60 MSE 检查与 `S3-09` / `S3-10` E2E 套件。

### `v2.3.0` — 实时宿主区域拾取器、单实例围栏、无上限视频播放与双语文档

- **新特性：`#14 阶段二` CDP 真实宿主窗口点击拾取区域检查器**
  - 新增 `src/host/inspector-inject.js` 与受鉴权路由 `GET /host/<capToken>/inspector.js`、`POST /api/inspector/pick`、`POST /api/inspector/cancel` 及 RPC `inspector.picked` / `inspector.cancelled`。
  - 通过 `cdp-bridge.mjs :: startInspectorPick` / `cancelInspectorPick`（`evaluateTargetEphemeral`）按需挂载，**对 `buildHostMicroBootstrap`（`<= 6,144 B`）保持 `0 B` 增量**，同时兼容 `gentle-auto` 实时模式、`static-css` 纯静态模式与 `manual` / 停用皮肤状态。
  - 纯结构化 Antigravity `2.35.1` 几何命中测试（支持全部 8 个区域：`topbar`、`wco`、`sidebar`、`workspace`、`card`、`composer`、`rightPane`、`popover`，零文本匹配，兼容 `Antigravity-Chinese-Localization`），支持 `Esc`（优先于关闭编辑器弹窗）、右键取消与 45 秒超时，并在 Aux Pane 与 Popout IDE 双通道 SSE 实时聚焦检查器。
- **稳定性（PR `#11`，合并于 `88a6a0a`）：Sidecar 单实例所有权围栏与孤儿自退出**
  - 感谢 **`@zmzwynzj`** 贡献 **PR `#11`**（[`6b745b0`](https://github.com/zmzwynzj) `fix(sidecar,cdp): fence superseded sidecar instances and exit when orphaned`）：在 `server_info.json` 写入前移原子 `instanceId` 围栏、通过 `cdp-bridge.mjs :: yieldOwnership` 终止被接管实例 `600ms` SSE 重连抢占死循环，并在受管父进程消失时安全退出（`process.exit(0)`）。
  - 融合 `v2.2.0` 身份验证 `/api/shutdown` 接管、`install-local.mjs` 开关状态保活（`6fcef57`）、`DEV_WATCH_ENABLED` 生产轮询门禁（`P1`）与同 PID 端口/注册表防误删守卫（`P2`）。
- **媒体播放优化（`bb06577`）：解除 `fetch+blob` 内存上限并强化降级**
  - 将 `MAX_BLOB_MEDIA_BYTES` 设为 `Infinity`（`BLOB_FETCH_TIMEOUT_MS = 60000`），保障高码率直连视频播放与原生音频；非 `404` 失败或超时自动降级为 `MediaSource` `/mse-fmp4/` 或静态封面，`404`/`403`/`410` 严格保持 Fail-Open。
- **文档重构**：全面升级中英双语 [`README.md`](../README.md) 与 `v2.3.0` [`SKILL.md`](../skills/wallpaper-prism/SKILL.md)，新增 [`docs/README.md`](./README.md) 与 [`docs/CHANGELOG.md`](./CHANGELOG.md)，同步 [`docs/dsh-parity-spec.md`](./dsh-parity-spec.md) 至 `v2.3.0`。

### `v2.2.0` (`eca001d`) — 统一 8 区域架构、第一阶段可视化编辑器、4 套纯 CSS 侧栏与冷启动休眠

- **静默自动保存与独立命名配置快照（`#1`, `#2`, `D4`）**：`POST /api/config` 与阻塞式 CDP 推送解耦、`keepalive` 页面隐藏刷新、行内 `#prism-autosave-indicator` 状态提示；完整快照支持新建/覆盖/重命名/复制/导入导出与可选壁纸绑定，并实现非破坏性软停用（`<50ms` 无损切回）。
- **动态壁纸活性与三级资源优化（`#8`, `#11`, `#12`, `D6`）**：修复 `eco` 预设粘滞暂停、`probeMseVideoMime` 尾部 `moov`/HEVC/AV1 检测与 MSE 驱逐重建；工作台 21:9 预览默认静态优先省电，壁纸库支持悬停动态缩略图与 `>=30` 项虚拟化；实施 Layer B `COLD_DORMANT` / `SOFT_SLEEP` / `DEEP_SLEEP` 冷启动休眠、`MAX_STUDIO_SSE = 4`（`2 aux + 2 popout`）分区限流、嵌套模糊透明度剔除、`160×160` 静态噪点贴图及低 GPU 亚克力模式。
- **统一 8 区域 Schema、光学独立、WCO 与单载体输入框（`#3`, `#4`, `#5`, `#7`）**：确立 `topbar`、`wco`、`sidebar`、`workspace`、`card`、`composer`、`rightPane`、`popover` 8 区域结构，支持 `workspace`/`rightPane`/`wco`（`D18` `z-index: 0`）独立调参、透明度-边框/高光/阴影 0% 渐隐联动、4 层扁平单载体 Composer。
- **4 套纯 CSS 侧栏样式与中文汉化共存（`#6`, `#9`, `#10`, `#15`, `D5`）**：提供 `capsule`、`underline`、`accordion`、`tree` 四套零 DOM 变异列表风格、`11..15px` 均衡字号及 4 层 `Antigravity-Chinese-Localization` 兼容。
- **极简左侧栏与第一阶段双形态可视化区域编辑器（`#13`, `#14`, `D2`, `D3`, `D7`, `D8`）**：侧栏内嵌画布弹窗 + 独立浏览器 Popout IDE（`/?mode=visual-editor`）、11 项区域属性、8 套 CJK 安全字体与 WCAG AA `>= 4.5:1` 反锚点护栏；将 `src/studio-ui/` 模块化为 L0–L6 零依赖确定性构建。

### `v2.1.0` (`ded7824`) — 零抖动光学预设、2.35.1 顶栏胶囊、一键自更新与中英双语

- 解决 **Issue `#10`**（`@yuezhu114`）：光学场景预设（`crystal`/`islands`/`focus`/`eco`）与布局几何解耦，新增边缘柔化 `.agy-prism-blur-veil`。
- 合入 **`@zmzwynzj`** 的 **PR `#8`**（`00521cc`，页脚重挂载保活 `#agy-prism-pill`）与 **PR `#9`**（`f298c8d`，`deadPluginOrigins` TTL 与 `wake()` 活跃 SSE 快路径）。
- 新增 Antigravity `2.35.1` 紧凑顶栏（`pills`/`bar`）、`hideWelcomeLogo`、`0..64px` 模糊范围、7 组件 `surfaceTints`、全双语 UI（`zh`/`en`）以及基于 `semver.mjs` + `tar-safe.mjs` + `updater.mjs` 的 GitHub Release 一键自更新与 `.github/workflows/release.yml` 自动化发布流。

### `v2.0.6`–`v2.0.8` (`ba0b6de`, `8e51651`, `8e58e26`) — 跨协议流媒体、OOPIF 音频时钟与三端主开关

- 合入 **`@zmzwynzj`** 的 **PR `#6`**（`be354e7`）与 **PR `#7`**（`0c67d36` / `fa1f877`）：新增 `/video-stage/` 跨源 OOPIF 流式视频、Web Audio `GainNode` 音频时钟路由与 `Studio/Host` SSE 分区限流防止 6-socket 池饥饿。
- 新增 `MediaSource` `/mse-fmp4/` 零转码大视频流、HTTPS 图像零卡顿加载与三端 1 键主开关。

### `v2.0.1`–`v2.0.5` (`f836800`..`64bb724`) — 透明窗口控制、递归扫描、旧版迁移与交接手册

- 合入 **`@zmzwynzj`** 的 **PR `#3`**（`12a00a3`/`6b3a000`：抽屉事件防穿透、本地视频缩略图、快捷浮窗筛选分页）与 **PR `#5`**（`a949f96`：旧版 `~/.agy-wallpaper-prism` 自动无损迁移与 `DevToolsActivePort` 发现）。
- 新增 `customFolders` 深度 4 递归扫描（`82839c0`）、`v2.0.2` 默认透明 WCO 窗口按钮（`c55e43a`）、`v2.0.3` 侧栏悬停标题渐隐遮罩（`0f365fd`）、`v2.0.4` 修复 Issue `#4` 与暗/亮热力图对比度、以及 `v2.0.5` 初始 `docs/AI_HANDOFF.md`（`7ec0686`）。

### `v2.0.0` (`0cf1f1b`) & `v1.1.0` (`c81b44e`)

- **`v2.0.0`**：引入 Zero-Enable Ephemeral CDP、Antigravity `2.34.0` `[data-browser-hole]` GPU 镂空（含 **`@CarbonAnime`** PR `#2` `e382b23`）、两阶段 `fsync` Boot Canary 与普通快捷方式无中断自启（Fix `#1`）。
- **`v1.1.0`**：Wallpaper Prism 首个公开版本发布。

---

## English Changelog

### `v2.6.0` (2026-12-28) — Antigravity `v2.36`–`v2.43` Compatibility & Official `/theme` Coexistence

- **Remove Non-Standard Sidecar Permissions (`sidecars/prism_studio/sidecar.json`)**: Removes the legacy non-standard `"agent_permissions": { "allows_user_interactions": false }` block so Antigravity `v2.42+` never pauses the plugin in **Needs Review**.
- **Official `/theme` (`v2.43.0+`) Coexistence & True `host-native` Passthrough (`src/host/wallpaper-inject.js`, `src/host/index.mjs`, `src/host/inspector-inject.js`, `src/host/panel-inject.js`)**:
  - Non-destructively suppresses native theme wallpaper `<img>` elements inside `#root` while Prism's `#agy-prism-stage` dynamic wallpaper is active and decoded, restoring them cleanly whenever Prism is disabled or wallpaper is cleared.
  - Fixes `colorScheme: 'host-native'` in Live and Static engines to stop overwriting native/custom theme CSS variables (`--primary`, `--link`, `--sidebar`, `--card`, `--border`, `--popover`, `--muted-foreground`), and skips broadcasting hardcoded palette overrides in `syncSidecarIframes()` when `host-native` is active.
  - Tightens `SOLID_POPOVERS` `.surface-glass` wildcard selectors so Home frosted greeting pills, floating scroll-to-top buttons, and collapsed Floating Composer pills stay frosted rather than turning opaque; adds `data-agy-theme` / `theme-light` / `data-theme` polarity detection and `MutationObserver` support across `wallpaper-inject.js` and `panel-inject.js`.
  - Fixes live `v2.43.1` visual glitches: prevents opaque black top header strips when the side/browser pane opens (keeping `#agy-prism-css` at the tail of `<head>` and hollowing `@container/titlebar`, `[data-side-panel-strip]`, `[data-main-content-header]`, tiling pane header strips, and `[data-testid="window-controls-reserve"]` against late-injected sibling styles); suppresses host `body[data-agy-theme] .agy-row-actions::before` rectangular backing boxes and prevents double title fade-masking on flex-expanding quick-pin sidebar rows; flattens Floating Composer `.surface-composer` into a single frosted glass layer.
- **Maximized Side Panel Floating Composer (`v2.36.0+`) Adaptation (`src/studio-ui/styles.css`, `src/studio-ui/styles/editor.css`, `src/host/panel-inject.js`, `sidecars/prism_studio/cdp-bridge.mjs`)**:
  - Adds safe bottom clearance (`>=84px` at `>=840px`) across Studio scroll containers, drawer footers, Visual Editor hints/inspector, and toast stacks; excludes Floating Composer & non-main composer slots in `panel-inject.js` (`NON_MAIN_COMPOSER_SEL`, `positionTriggersAndSheet`) and the `<= 6,144 B` micro-loader.
- **Studio Color Parsing, New Host DOM, Enhanced File Viewer & Forward-Compat Allowlist (`src/studio-ui/{app,optics,state}.mjs`, `src/engine/tar-safe.mjs`, `scripts/pack-release.mjs`, `sidecars/prism_studio/cdp-bridge.mjs`, `skills/wallpaper-prism/SKILL.md`, `README.md`)**:
  - Upgrades Studio `parseCssColorToRgb` / `inferPolarityFromCssVars` to support `#rgb`, `#rrggbb`, `rgb()`, `rgba()`, and `oklch()`, and wires `host-native` to inherit host `theme-change` CSS variables cleanly.
  - Hardens `v2.38` seasonal snow/frost Composer exclusions, `v2.39`/`v2.40` redesigned sidebar & Plugins/Automations pages, light-mode diff gutters, `v2.43` Enhanced File Viewer (CSV/TSV/SVG/HTML) readability, and `selectHubTargets` defensive exclusions for `antigravity-file://` and `ui://`.
  - Widens `ALLOWED_PLUGIN_JSON_KEYS` in `tar-safe.mjs` and `pack-release.mjs` to Antigravity's official 15-field schema (`$schema`, `skills`, `license`, `keywords`, `extensions`) while keeping `v2.6.0`'s own `plugin.json` within the legacy 10 keys for seamless `v2.5.2` 1-click self-update; updates docs to **Plugins (Customizations)** terminology and documents `/theme` coexistence.

### `v2.5.2` (2026-12-23) — Resolve NTFS Junctions & Symlinks in ESM Main-Entry Checks (PR `#27`)

- **Community Credits**: Special thanks to [`@Mokuringo`](https://github.com/Mokuringo) for diagnosing and contributing **PR `#27`**.
- **Canonical ESM Main-Entry Detection (PR `#27`, `src/engine/is-main-entry.mjs`, `sidecars/prism_studio/main.mjs`, `scripts/build.mjs`, `scripts/install-local.mjs`, `scripts/pack-release.mjs`, `test/cdp-browser.mjs`)**:
  - Fixes Sidecar premature exit (`sidecar agy-wallpaper-prism/prism_studio exited prematurely before becoming ready`) when an ancestor directory such as `%USERPROFILE%\.gemini` is an NTFS Junction or symlink, where Node.js expands `import.meta.url` to the real path while `resolve(process.argv[1])` keeps the logical path.
  - Introduces shared `isMainEntry(importMetaUrl, argv1)` with a zero-I/O URL fast path followed by `realpathSync.native` (with `realpathSync` fallback) and Windows case-insensitive comparison across all 5 ESM CLI/sidecar entrypoints.
- **Regression Coverage (`test/junction-symlink-regressions.mjs`, `test/verify-all.mjs`, `package.json`)**:
  - Adds `test/junction-symlink-regressions.mjs` (3 tests verifying direct/junction/symlink matching, live Sidecar `/api/healthz` HTTP 200 under an ancestor junction/symlink, and inertness when imported) and registers the new files in `npm test` and `verify-all.mjs`.

### `v2.5.1` (2026-12-21) — Web Wallpaper Audio & Live Properties Stabilization (PR `#25`), Scene `visible.user` Dynamic Properties & Historical Cache Prune (Issue `#26`)

- **Community Credits**: Special thanks to [`@asekia`](https://github.com/asekia) for contributing **PR `#25`** and to [`@LoongPhoenix520`](https://github.com/LoongPhoenix520) for thoroughly diagnosing **Issue `#26`** and suggesting the historical cache cleanup button.
- **Web Wallpaper Audio & Live Properties Stabilization (PR `#25` + hardening, `src/host/wallpaper-inject.js`, `src/engine/runtime/web-audio-watchdog.mjs`, `src/engine/runtime/web-shim.mjs`, `src/studio-ui/app.mjs`)**:
  - Preserves background Web iframe preloading while muting its audio during active Web / `scene-live` intro overlays and restoring master audio once disposed; routes audible Web wallpapers via direct loopback HTTP to prevent `plugin://` audio stalls.
  - Dispatches incremental `props` updates (queuing pending patches until iframe load) without remounting the iframe, and closes the property drawer immediately on Apply.
  - Adds an HTML `<audio>` stall-recovery watchdog, hardened with a second audio/visibility guard inside `loadedmetadata` so muted/hidden tracks are never unexpectedly resumed.
- **Declarative Scene `visible.user` Dynamic Properties & Historical Cache Prune (Issue `#26`, `src/engine/pkg-scene.mjs`, `src/engine/scene-puppet.mjs`, `src/engine/media-server.mjs`, `src/engine/index.mjs`, `sidecars/prism_studio/main.mjs`, `src/studio-ui/tabs/system.mjs`)**:
  - Adds `evaluateSceneVisible()` and `computeScenePropsHash()`, wiring `visible.user` evaluation (`{ name, condition }` bindings, direct boolean bindings, and parent visibility inheritance) into `inspectSceneManifestLayers()`, `inspectSceneContainerInternal()`, and `parseSceneGraph()`.
  - Prefers visible-layer `.tex`/`.mp4` videos over blindly selecting the largest entry, isolates disk/in-memory caches by selected video entry and props hash, and appends `?pv=<hash>` across `/scene-video`, `/mse-fmp4`, `/scene-image`, `/scene-bundle`, `/scene-tex`, `/scene-live`, and `/video-stage` so `wallpaper-inject.js` seamlessly reloads on property changes (native SceneScript `visible.script` remains out of scope).
  - Adds an inline-confirmed **Clear Historical Cache (Keep Active Wallpaper)** button under `Host & System` backed by `POST /api/cache/clear`.

### `v2.5.0` (2026-12-17) — Multi-Layer Scene Compositing, MDLV/MDLS/MDLA WebGL2 Puppet Animation (Issue `#24`) & Web Wallpaper Audio Control (PR `#23`)

- **Community Credits**: Special thanks to [`@ccbbd445`](https://github.com/ccbbd445) for contributing **PR `#23`** and thoroughly investigating **Issue `#24`**.
- **Web Wallpaper Volume & Mute Control (PR `#23`, `src/engine/runtime/web-shim.mjs`, `src/engine/media-server.mjs`)**:
  - Wired Quick Prism and Studio mute/volume settings (`audioConfig` and `we-lifecycle`) into Web wallpapers with detached `HTMLMediaElement.prototype.play()` interception, author-mute preservation, and `/scene-live/` isolation.
  - Follow-up hardening: guarded `volume != null && volume !== ''` to prevent null/empty values from coercing to `0`, and added automatic dead `WeakRef` compaction when `trackedMediaRefs` reaches 256 entries.
- **Multi-Layer Scene Compositing & MDLV/MDLS/MDLA WebGL2 Puppet Animation (Issue `#24`, `src/engine/scene-puppet.mjs`, `src/engine/pkg-scene.mjs`, `src/engine/media-server.mjs`, `src/engine/runtime/web-shim.mjs`)**:
  - **Multi-Layer Scene Graph & Frame-0 Skinned Compositing**: Added `parseSceneGraph()` and `compositeSceneToRgba()` to parse `general.orthogonalprojection`, propagate parent-child transforms and visibility (up to 32 levels), skip `models/util/*` utility layers and `engine.timeOfDay` night-filter alpha scripts, blend `normal`/`translucent`/`additive`/`multiply`/`screen` layers, and rasterize Frame-0 skinned `.mdl` puppets sorted by bone depth (including PNG-inside-TEX decoding), while preserving single-texture / `preview.jpg` fallback for custom-shader-only or unprojected scenes (`S3-08` parity).
  - **Real-Time WebGL2 GPU Skinning**: Added `parseMdlPuppet()` (`MDLV0013..0023`, `MDLS0002..0004`, `MDLA0002..0006`, `loop`/`mirror`/`single`, dynamic depth tracks) and `evaluatePuppetPose()` (non-additive base + additive sway layer blending), exposed `/scene-bundle/<token>` and `/scene-tex/<token>/<idx>` in `media-server.mjs`, and added a WebGL2 `RGBA32F` bone-matrix texture (`texelFetch` GPU Linear Blend Skinning) renderer in `/scene-live/<token>` with per-frame depth sorting and seamless `#stage-bg` fallback.
- **Regression Coverage & Version Sync (`test/verify-all.mjs`)**:
  - Added **`S2-13`** (Web wallpaper audio control) and **`S2-14`** (multi-layer compositing, `timeOfDay` skip, `MDLV0023/MDLS0004/MDLA0006` parsing, and `/scene-bundle`/`/scene-tex`/`/scene-live` routes); full verification suite passes **66 / 66**.
  - Synchronized all 8 version anchors, documentation, and deterministic pure-LF `sidecars/prism_studio/index.html` to `v2.5.0`.

### `v2.4.4` (2026-12-10) — Fix Dark Sticky-Header Patch Inside Settings & Dialog/Popover Overlays (Issue `#22`)

- **Community Credits**: Special thanks to [`@a135309`](https://github.com/a135309) for reporting and accurately pinpointing **Issue `#22`**.
- **Exclude Dialog & Popover Descendants from Sticky Header Backdrops (Issue `#22`, `src/host/wallpaper-inject.js`, `src/host/index.mjs`)**:
  - **Root Cause**: `.sticky.bg-sidebar` and `.sticky.bg-background` elements inside dialogs and overlays such as the Settings modal (`.settings-modal-container`, e.g., the sticky "Search settings" header) previously lacked a dialog-descendant exclusion, causing `SB_STICKY_B` (Static `sbStickyGlobalB`) to paint a dark `--prism-surface-sticky-sidebar` `::before` pseudo-element backdrop over them.
  - **Zero-Specificity Live & Static Guard**: Guarded `SB_STICKY_A` (`sbStickyA`), `SB_STICKY_B` (`sbStickyGlobalB`), and `SB_STICKY_SIDEBAR_B` (`sbStickySidebarB`) uniformly across Live (`src/host/wallpaper-inject.js`) and Static (`src/host/index.mjs`) using `:where(${DIALOG_DESCENDANT_EXCLUDE}):not(:where([aria-modal="true"] *, [data-radix-dialog-content] *, [data-base-ui-portal] *, dialog *))`, reusing the 10 existing `DIALOG_DESCENDANT_EXCLUDE` entries plus 4 standard modal/portal selectors (**14** dialog/portal/popover container classes total, `+(0, 0, 0)` specificity delta), and covering nested `<aside data-side-panel-body>` elements inside dialogs.
  - **Main-Content & Sidebar Parity Preserved**: Keeps `SB_STICKY_B` active outside dialogs instead of confining it strictly to `LEFT_SB_SCOPE`, preserving the translucent anti-bleed `::before` backdrop on non-dialog main-content sticky bars such as `#v234-cust-sticky-bar`; maintains 1:1 Live/Static parity across all 4 sidebar styles (`capsule` / `underline` / `accordion` / `tree`) as well as `balanced` and `native` modes, with **`+0 B`** delta to `buildHostMicroBootstrap` (`<= 6,144 B`).
- **Regression Coverage & Version Sync (`test/verify-all.mjs`)**:
  - Expanded suite **`S3-03`** Live & Static regression assertions in `test/verify-all.mjs` to verify sticky descendants inside the Settings modal and standalone dialog/portal overlays resolve `::before` `content === "none"` and match their non-sticky sibling `backgroundColor` (non-transparent), plus Branch B override clearing under `accordion` / `underline` / `tree`.
  - Synchronized all version anchors, documentation, and deterministic pure-LF `sidecars/prism_studio/index.html` to `v2.4.4`.

### `v2.4.3` (2026-12-09) — Linux/macOS CDP Support, Keyframe-Safe 4K60 MSE Eviction, Scene/Web/Quick Prism/Sidebar Polish & Sidecar Isolation Hardening

- **Community Credits**: Special thanks to [`@SparkBubble`](https://github.com/SparkBubble) (PR `#17`), [`@zmzwynzj`](https://github.com/zmzwynzj) (PR `#16`, `#21`), and [`@hongfeng-nex`](https://github.com/hongfeng-nex) (PR `#18`, `#19`, `#20`) for six high-impact PRs in this release cycle, each paired with cross-platform and Headless Chromium hardening.
- **Full Linux & macOS CDP Discovery, Non-Destructive Launchers & Cross-Platform UI/CLI (PR `#17`, `47b7d03` → `197e013` → `136cb84`)**:
  - **Cross-Platform `DevToolsActivePort` & Host Discovery (`D3`)**: Auto-discovers `DevToolsActivePort` across `AGY_BROWSER_ACTIVE_PORT_FILE`, `AGY_PROFILE_DIR`, `ANTIGRAVITY_USER_DATA_DIR`, Windows `%APPDATA%`, macOS `~/Library/Application Support`, and Linux `$XDG_CONFIG_HOME` / `~/.config` / Flatpak / Snap ordered by recency, preserving `profileDir` isolation and the `9222` guardrail; expands `resolveAntigravityExe()` for macOS/Linux and adds `resolveMacAntigravityAppBundle()`.
  - **Non-Destructive Launchers**: Writes user-level FreeDesktop XDG overrides (`~/.local/share/applications/*.desktop`, no `sudo`, preserving quotes/field codes/`[Desktop Action *]`) on Linux and generates a zero-dependency `~/Applications/Antigravity (Prism Glass).app` launcher (`LSUIElement=true`, preserving `/Applications/Antigravity.app` code signature with safe marker-verified removal) on macOS.
  - **Cross-Platform Studio UI / CLI & Shortcut Guards (`D7`, `D19`)**: Displays a calm `NATIVE CDP READY` state and platform-accurate launcher guidance when native CDP is active, expanding bilingual `i18n` to **`516` paired keys** (`516 === 516`); fixes `CdpSession.close()` pending-promise/handler cleanup (`D19`); uses `e.code` for macOS `⌥⌘W` / `⌥⌘⇧R` across micro-bootstrap (`<= 6,144 B`, handling both) and `panel-inject.js` (`⌥⌘W`) while guarding `4× Esc` inside `.monaco-editor` for Vim users (`D7`); hardening commit `136cb84` fixes ReDoS, tightens launcher guardrails & 8-field state refresh, and adds cross-platform suite **`S2-11`**.
- **Keyframe-Aligned 4K60 MSE Eviction & Long-GOP / Quota Recovery (PR `#21`, `e5927cd` → `acdb9b4` → `e3512d4`)**:
  - Adds a zero-copy streaming ISOBMFF parser (`createMseKeyframeIndex`) to align MSE buffer eviction boundaries strictly to video keyframes, preventing decoder corruption and black frames during long high-bitrate playback.
  - Hardening commit `e3512d4` strengthens eviction boundaries, mid-stream `QuotaExceededError` fallback, long-GOP recovery, discontinuous buffer trimming, stale `onVideoError` guards, `isMseHeadEvicted()` GC-eviction loop remount, and 9 regression tests.
- **Scene Transparent `.tex` Filtering & `web`/`scene` `plugin://` Probe Fallback (PR `#16` `f32c2ad` → `7ffde4c` → `a4031d9`; PR `#18` `3741735` → `ef4d0da` → `ac41bd8`; Cross-PR E2E `daff200`)**:
  - **PR `#16`**: Rejects semi-transparent overlay `.tex` assets in custom-shader multi-layer scenes, preferring opaque background `.tex` or falling back cleanly to the HD preview image; `a4031d9` hardens PNG bounds checks, deferred encoding, negative caching, and Linux paths.
  - **PR `#18`**: Runs a `350ms` `HEAD` probe before mounting `web`/`scene` wallpaper iframes so blank error frames never displace an active wallpaper; `ac41bd8` prevents cross-type `alivePluginOrigins` poisoning, guards stale iframe events from canceling fresh probe timers, prevents cold-start `__prismProbing` re-entrancy, and expands `S3-08`; `daff200` adds cross-PR `#16 + #18` E2E verification.
- **Quick Prism Library Scroll Preservation & In-Place Active Card Update (PR `#19`, `20a78f7` → `19df331` → `981db64`)**:
  - Preserves wallpaper library scroll offset and updates the active card in place inside the `Ctrl+Alt+W` Quick Prism popover instead of jumping back to the top; `981db64` hardens `close()` thumbnail-observer teardown, `structSig` structural hashing, and regression tests.
- **Sidebar `capsule + balanced` 3px Sticky Header Breathing Gap & Scoping Hardening (PR `#20`, `c5585f0` + Follow-Up Hardening)**:
  - Scopes the 3px bottom breathing gap strictly to left-sidebar sticky headers via shared `buildStickySelectors`, preserving non-sidebar `.sticky.bg-background` toolbars and `accordion`/`underline`/`tree` styles with 1:1 Live/`static-css` parity.
  - Follow-up hardening gates the 3px padding-bottom, `::before` inset, and `.group/section-header` compacting rules strictly to `capsule + balanced` (eliminating a `+3px` vertical overflow in fixed `24px` `capsule + native` slots housing `20×20px` native buttons and `+3px` height inflation on auto-height rows such as `20px -> 23px`), drops dead `.nav-section-label` CSS rules, reuses a single `buildStickySelectors` instance, and expands Headless Chromium suite **`S3-03`** across Live & Static, `capsule + native`, an exclusive Branch B probe, and all non-capsule sidebar styles.
- **Sidecar `dataDir` Inheritance Guard & Legacy Version Drift Fix (`sidecars/prism_studio/main.mjs`, `src/host/index.mjs`, `test/verify-all.mjs`)**:
  - Added pure helper `extractRequestedDataDir()` and exported `resolvePrismStudioDataDir()`: when `createPrismStudioServer()` receives a custom `options.engine` with omitted or whitespace `options.dataDir`, it automatically inherits `options.engine.store.dataDir` (falling back to `options.engine.dataDir`), while explicit `options.dataDir` retains top priority and default no-engine startups remain 100% unchanged; also exposes `dataDir` on the returned server handle and adds isolated decoy regression test **`S2-12`** to prevent test/diagnostic callers from taking over a live host Sidecar.
  - Fixed legacy `VERSION` constant drift in `src/host/index.mjs` (`2.4.0 -> 2.4.3`) and synchronized all version anchors, deterministic `index.html`, and docs to `v2.4.3`.

### `v2.4.2` — Composer `#agy-prism-pill` Remount Recovery, Active Multi-Pane Following & Zero-Churn Observer Hardening

- **Credits [`@zmzwynzj`](https://github.com/zmzwynzj) (PR `#15`)**: Thank you for surfacing the closed-popover `.agy-composer-footer` remount loss & multi-pane composer following issue and proposing the initial direction; `v2.4.2` ships the hardened, zero-churn implementation with full headless E2E coverage.
- **Unified Filtered Slot Resolution & Multi-Pane Following (`src/host/panel-inject.js`)**:
  - `resolvePillHostSlot()` queries `.agy-composer-footer` directly (removing fragile `> div:first-child` assumptions) and prioritizes active conversation panes > new composer > main fallback > unfocused conversation panes. All 4 legacy fallback selectors pass through the same `isEligiblePillSlot()` filter, eliminating offscreen `#ide-workbench-probe` (`left: -9999px`) and `nonMain` (side-panel / side-question / subagent / voice-dock) misplacements.
  - Guards viewport intersection checks with `window.innerWidth > 0 && window.innerHeight > 0` so minimized `0×0` windows never drop or relocate the pill; adds safe `closest`/`matches`/`querySelectorAll` wrappers for VM `MockNode` compatibility and `flex:0 0 auto;min-width:0;box-sizing:border-box;` in `PILL_CSS`.
- **Zero-Churn Recovery & Filtered `MutationObserver` (`src/host/panel-inject.js`)**:
  - `mountInlinePill()` resolves `hostSlot` before injecting `#agy-prism-pill-css` and cleans up orphaned pill stylesheets when no slot exists; `isPillStale()` returns `false` on Home / no-slot views (`0` style/layout churn) and detects stale fallback corner orbs when cached detached footers containing `#agy-prism-pill` re-attach under `triggerMode === 'pill'`.
  - Added `syncPillRecovery()` and microtask-coalesced `schedulePillRecovery()` that drain self-mutations via `domObserver.takeRecords()`, preserve `els.sheet` geometry while `ui.open === true`, and align `syncHousekeepTimer()` and `ingestState()` with fallback orb visibility.
  - `domObserver` watches `doc.body` (`childList`, `subtree`, `attributes: ['data-pane-unfocused', 'hidden', 'aria-hidden']`) and `doc.head` (`childList`) with `isMutationRelevantForPill()` filtering out Prism-owned UI and unrelated streaming prose mutations (`0` forced `getBoundingClientRect()` layout reads during streaming), paired with capture `focusin`/`pointerdown` listeners and safe `destroy()` cancellation.
- **Regression Test Coverage (`test/verify-all.mjs`)**: Strengthened post-`panel.js` checks to assert `.agy-composer-footer #agy-prism-pill` containment and on-screen visibility, and added Headless Chromium E2E suite **`S3-13`** covering lazy-stub handoff, closed/open footer remount with `0` sheet moves, pill CSS recovery, multi-pane `data-pane-unfocused`/`hidden`/`aria-hidden` switching, `nonMain` & offscreen exclusion, Home `!slot` zero-churn, cached detached footer fallback-orb hide, `0×0` zero-viewport guard, 120-tick async streaming zero-layout-read stress test, and pending-microtask `destroy()` safety.

### `v2.4.1` — Optional Customizable Opening Animation (Wallpaper Engine & Custom Video) & Documentation Refresh

- **New Feature: Optional Customizable Opening Animation (Disabled by Default)**
  - **Schema & Bilingual i18n (`src/shared/schema.mjs`, `src/shared/i18n.mjs`)**: Added 12 `intro*` configuration keys (`introEnabled: false` by default, `introSourceMode: 'wallpaper' | 'custom'`, `introWallpaperId`, `introCustomVideoPath`, `introCustomVideoName`, `introDurationSec` `0..30s`, `introFadeOutMs` `200..2000ms`, `introMuted`, `introVolume`, `introSkippable`, `introFit`, `introShowProgress`) and 32 paired `zh`/`en` `intro.*` i18n keys.
  - **Dedicated Storage & Full Streaming Pipeline (`src/engine/{store,media-server,index}.mjs`, `sidecars/prism_studio/{main,cdp-bridge}.mjs`, `src/host/index.mjs`)**: Added `<dataDir>/intro/` video storage (`saveIntroVideo` / `removeIntroVideo` for `MP4/WebM/MOV/MKV/M4V/OGV` up to `512 MiB`, SHA-256 deduplicated without cluttering the wallpaper library); added `mediaServer.registerIntroFile()` resilient across `syncLibrary()` scans; enriched `introItem` in `buildClientSkinPayload` with full loopback `HTTP 206` / `fetch+blob` / `/mse-fmp4/` URLs; added authenticated `POST /api/intro/upload`, `POST /api/intro/clear`, `POST /api/intro/preview`, and RPC `intro.preview`.
  - **Host Fullscreen Intro Overlay (`src/host/wallpaper-inject.js`)**: Zero bytes (`0 B`) added to `buildHostMicroBootstrap <= 6,144 B`. Renders `#agy-prism-intro-overlay` (`data-browser-occluder="true"` + CN-L10n isolation, supporting video, `scene`, `web`, and image items) once per window session (`window.__agyPrismIntroPlayed`), with a `4.5s` Fail-Open decode watchdog, automatic muted autoplay fallback, bottom progress bar & skippable pill (click / `Esc` / `Space` / `Enter`), live on-demand preview (`introPreviewNonce`), and instant teardown on soft-disable or `Ctrl+Alt+Shift+R`.
  - **Studio Playback Tab Opening Animation Panel (`src/studio-ui/{tabs/playback,app,state}.mjs`, `styles.css`)**: Added the **Opening Animation** section at the top of the Playback tab with default-OFF toggle, Wallpaper Engine / Library dynamic wallpaper picker (+ **Use Active Wallpaper** shortcut), Custom Video upload/clear controls, quick duration presets, fade/fit/audio/skip options, and **Preview Intro in Host Window**.
- **Documentation Refresh**: Updated [`README.md`](../README.md), [`docs/README.md`](./README.md), [`docs/CHANGELOG.md`](./CHANGELOG.md), [`docs/dsh-parity-spec.md`](./dsh-parity-spec.md), and [`skills/wallpaper-prism/SKILL.md`](../skills/wallpaper-prism/SKILL.md) to `v2.4.1` while keeping the `D1`-frozen [`docs/AI_HANDOFF.md`](./AI_HANDOFF.md) strictly untouched.

### `v2.4.0` — 12-Region Chat Bubbles & Controls Glassmorphism, Zero-Blur Default, 4K60 MSE Non-Blanking Streaming & Scene HD `.tex`

- **New Feature: 12-Region Chat Bubbles & Host Controls Glassmorphism (Default NO Frosted Glass)**
  - Expanded `REGION_IDS` from 8 to **12 regions** (`src/shared/schema.mjs`): added `userBubble` (user chat bubbles), `assistantBubble` (assistant prose, step rows, and turn cards), `codeBlock` (code block cards and Markdown tables), and `controls` (buttons, inputs, segmented toggles, tabs, overlay scrollbars, and floating pills) alongside the 8 existing regions.
  - **Zero-Blur Default & `Crisp Glass` (`crisp`) Preset**: `ZERO_BLUR_BY_DEFAULT_REGIONS` (`card`, `userBubble`, `assistantBubble`, `codeBlock`, `controls`) default to `style: 'none'` / `blur: 0`, retiring hidden `chipBlurPx` auto-blur and tightening non-popover `.surface-glass` exclusions. The 7 shell/overlay regions preserve `DEFAULT_CONFIG.glassBlur = 16`, while a new 5th scene preset **`Crisp Glass` (`crisp`)** sets `0px` blur everywhere.
  - **5 `GLASS_STYLES` & 9 Optical Properties**: Added `style` (`none` / `frosted` / `crystal` / `tinted` / `solid` + `auto`), `saturation` (`50..220%`), and `elevation` (`0..2×`, guarded by `F-02` zero-alpha shadow return so transparent prose emits zero phantom drop shadows); expanded `REGION_OPTICAL_KEYS` to 9 keys and `src/shared/i18n.mjs` to `463` paired `zh`/`en` entries.
  - **1:1 Live & `static-css` Host Parity (`F-03`, `F-04`, `F-06`)**: Added `body[data-agy-theme]` `(0,4,1)+` `!important` control rules (`F-03`), outer `<pre>` hollowing for single-box code cards with syntax `<span>` color preservation and nested `--prism-code-backdrop: none` suppression inside blurred `[data-testid="planner-response-text"]` (`F-04`), extended `SOLID_POPOVERS` `.surface-glass` exclusions, `F-06` camelCase typography vs kebab-case surface variables, and separated `.agy-takeover-card` (`card`) vs `[data-testid="artifact-card"]` (`assistantBubble`).
  - **Studio UI, Dual-Form Visual Editor, Picker & Quick Prism Alignment (`F-05`)**: Shared L3 `renderRegionStyleRow` / `renderRegionOpticalControlsHtml` in `src/studio-ui/controls.mjs`, `codeReadabilityMode` moved to `codeBlock`, float `elevation` slider precision in `app.mjs`, responsive `<720px` Modal + clickable 12-region mockups across Modal/Popout/21:9 Preview, Quick Prism 5-column presets + inline Glass Style cycler + 9-key resets, and `inspector-inject.js` 12-region Live Picker (`0 B` micro-bootstrap delta, `#hub-interactive-btn -> composer` preserved).
- **Media Streaming, Scene HD `.tex` & Narrow Studio Scroll (PR `#12` `235df43`, PR `#13` `4e918fb` & `F-01` Hardening)**
  - Credits **`@zmzwynzj`** for **PR `#12`** (`c88183c`) and **PR `#13`** (`64229de`):
    - **Priority 0 MSE & Byte-Aware 4K60 Protection**: Routes large/long muted videos (`>= 100 MiB` or `>= 90s`) via `/mse-fmp4/` to keep `plugin://` free for Studio UI; adds `alignMseInitialPts()` HEVC non-zero PTS alignment, byte-aware `48/64/80 MiB` lead capping & early rolling eviction (`<12s`), bounded `<2s` / paused `QuotaExceededError` recovery without poster flashes, non-blanking same-media loop remount (`abortWrapNetworkControllers` + `isSameMediaRemount` `cut`), and `vidSeekStallCount` deadlock self-healing.
    - **`F-01` Unmute Auto-Remount & Concurrency Cap (`4`)**: Encodes `mseAudioMode` (`a1`/`a0`) in `mediaKey` for seamless unmute remounts onto audio-capable streams, and raises `MAX_CONCURRENT_STREAM_PROXIES` to `4` in `sidecars/prism_studio/main.mjs` (with TCP RST eviction & `10s` stall cleanup).
    - **Zero-Dep Scene HD `.tex` & Web Adaptation**: Pure-Node `TEXB0001..0004` decoder (`PNG/JPEG/WebP/RGBA8888/DXT1/3/5` -> `/scene-image/<token>`) in `src/engine/pkg-scene.mjs`, `<base href>` / viewport / WE API shims for `/media-proxy/web/`, `2×` DPR on AC power, and crisp `1:1` `--prism-media-transform: none`.
    - **Narrow `<840px` Unified Studio Scroll**: Unified `.prism-workspace` scrolling with sticky `.prism-tabs-bar` (`scroll-margin-top: 56px` accordion clearance), fixed virtual library scrolling past item 27, and `0×0` `#app` Soft Sleep detection.
- **Docs & Verification**: Updated [`README.md`](../README.md), [`SKILL.md`](../skills/wallpaper-prism/SKILL.md), [`CHANGELOG.md`](./CHANGELOG.md), and [`dsh-parity-spec.md`](./dsh-parity-spec.md) to `v2.4.0`, and expanded `test/verify-all.mjs` with `S3-08` (PR `#12` + `F-01`), PR `#13` 4K60 MSE verification, and `S3-09` / `S3-10` E2E suites.

### `v2.3.0` — Live Host Region Picker, Single-Instance Fencing, Uncapped Blob Playback & Bilingual Docs

- **New Feature: `#14 Phase 2` CDP Live Host Window Click-to-Pick Region Inspector**
  - Added `src/host/inspector-inject.js`, `GET /host/<capToken>/inspector.js`, strict `POST /api/inspector/pick` & `POST /api/inspector/cancel`, and RPC `inspector.picked` / `inspector.cancelled`.
  - Mounted on demand via `cdp-bridge.mjs :: startInspectorPick` / `cancelInspectorPick` (`evaluateTargetEphemeral`) with **`0 B` delta to `buildHostMicroBootstrap` (`<= 6,144 B`)**, supporting `gentle-auto`, `static-css`, `manual`, and `skinEnabled: false` states.
  - Strictly structural Antigravity `2.35.1` geometric hit-testing across all 8 regions (`topbar`, `wco`, `sidebar`, `workspace`, `card`, `composer`, `rightPane`, `popover`), zero text selectors, `<html>`-only `data-agy-prism-inspector="picking"`, `Esc` (prioritized ahead of closing the editor modal) / right-click / 45s timeout cancel, and dual-channel SSE focus sync across Aux Pane and Popout IDE.
- **Reliability (PR `#11`, merged in `88a6a0a`): Superseded Sidecar Fencing & Orphan Exit**
  - Credits **`@zmzwynzj`** for **PR `#11`** (`6b745b0`: `fix(sidecar,cdp): fence superseded sidecar instances and exit when orphaned`) introducing atomic `instanceId` fencing in `server_info.json`, `yieldOwnership` to break `600ms` SSE reconnect hijack loops, and managed parent-PID orphan exit (`process.exit(0)`).
  - Integrated with `v2.2.0` `/api/shutdown` takeover, `install-local.mjs` ON/OFF state preservation (`6fcef57`), `DEV_WATCH_ENABLED` production polling gate (`P1`), and same-PID port/registry guards (`P2`).
- **Media Playback (`bb06577`): Uncapped `fetch+blob` + MSE/Poster Fallback**
  - Set `MAX_BLOB_MEDIA_BYTES = Infinity` (`BLOB_FETCH_TIMEOUT_MS = 60000`) to restore direct looped playback with native audio, falling back automatically to `MediaSource` `/mse-fmp4/` or static poster on non-404 failures/timeouts while preserving Fail-Open behavior on `404`/`403`/`410`.
- **Documentation Overhaul**: Bilingual CN/EN [`README.md`](../README.md), refreshed `v2.3.0` [`SKILL.md`](../skills/wallpaper-prism/SKILL.md), new [`docs/README.md`](./README.md) & [`docs/CHANGELOG.md`](./CHANGELOG.md), and `v2.3.0` sync on [`docs/dsh-parity-spec.md`](./dsh-parity-spec.md).

### `v2.2.0` (`eca001d`) — Unified 8-Region Schema, Phase 1 Visual Editor, 4 CSS Sidebars & Dormancy

- **Silent Autosave & Named Profile Snapshots (`#1`, `#2`, `D4`)**: Decoupled `POST /api/config` + `keepalive` unload flush, inline `#prism-autosave-indicator`, named snapshot CRUD with optional `includeWallpaper` binding, and `<50ms` non-destructive soft-disable.
- **Media Liveness & Tier 1/2/3 Resource Optimization (`#8`, `#11`, `#12`, `D6`)**: Sticky `eco` pause fix, tail-`moov`/HEVC/AV1 `probeMseVideoMime` & MSE eviction recovery, static-first 21:9 preview, hover library thumbs + virtualization (`>=30`), Layer B `COLD_DORMANT`/`SOFT_SLEEP`/`DEEP_SLEEP`, `MAX_STUDIO_SSE = 4`, nested blur alpha culling, static noise tile, and low-GPU acrylic mode.
- **Unified 8-Region Schema, Optical Independence, WCO & Flattened Composer (`#3`, `#4`, `#5`, `#7`)**: Independent `workspace`/`rightPane`/`wco` (`D18` `z-index: 0`), opacity-linked `0%` border/sheen/shadow fade, and 4-layer Composer flattening.
- **4 Pure-CSS Sidebar Styles & CN L10n Compatibility (`#6`, `#9`, `#10`, `#15`, `D5`)**: `capsule`, `underline`, `accordion`, `tree` with zero DOM mutations, balanced `11..15px` typography, and 4-layer `Antigravity-Chinese-Localization` isolation.
- **Minimal Rail & Phase 1 Dual-Form Visual Region Editor (`#13`, `#14`, `D2`, `D3`, `D7`, `D8`)**: In-sidebar pan/zoom canvas + browser Popout IDE (`/?mode=visual-editor`), 11-property inspector, 8 CJK-safe font presets, WCAG AA `>= 4.5:1` guardrails, and modular L0–L6 `src/studio-ui/` zero-dep ESM build.

### `v2.1.0` (`ded7824`) — Zero-Jitter Optical Presets, 2.35.1 Topbar, 1-Click Updater & CN/EN i18n

- Resolved **Issue `#10`** (`@yuezhu114`) with geometry-decoupled optical scene presets and edge-clamped `.agy-prism-blur-veil`.
- Merged **`@zmzwynzj`**'s **PR `#8`** (`00521cc`) & **PR `#9`** (`f298c8d`) for `#agy-prism-pill` remount persistence and `deadPluginOrigins` TTL / `wake()` fast-path.
- Added Antigravity `2.35.1` compact topbar (`pills`/`bar`), `hideWelcomeLogo`, `0..64px` blur, 7-component `surfaceTints`, bilingual UI (`zh`/`en`), `semver.mjs` + `tar-safe.mjs` + `updater.mjs` 1-click GitHub Release updater, and `.github/workflows/release.yml`.

### `v2.0.6`–`v2.0.8` (`ba0b6de`, `8e51651`, `8e58e26`) — Cross-Scheme Streaming, OOPIF Audio & 3-Point Toggle

- Merged **`@zmzwynzj`**'s **PR `#6`** (`be354e7`) & **PR `#7`** (`0c67d36` / `fa1f877`) adding `/video-stage/` OOPIF playback, Web Audio `GainNode` audio-clock routing, and Studio/Host SSE caps.
- Added `MediaSource` `/mse-fmp4/` streaming, zero-stall HTTPS images, and 3-point 1-click master toggle.

### `v2.0.1`–`v2.0.5` (`f836800`..`64bb724`) — Transparent WCO, Recursive Scan, Migration & Handoff

- Merged **`@zmzwynzj`**'s **PR `#3`** (`12a00a3`/`6b3a000`) & **PR `#5`** (`a949f96`), plus depth-4 `customFolders` scanning (`82839c0`), transparent WCO controls (`c55e43a`), sidebar hover mask (`0f365fd`), `2.34.0` light-mode fixes (`dd80a87`), and initial `docs/AI_HANDOFF.md` (`7ec0686`).

### `v2.0.0` (`0cf1f1b`) & `v1.1.0` (`c81b44e`)

- **`v2.0.0`**: Zero-Enable Ephemeral CDP, `[data-browser-hole]` GPU cutout (including **`@CarbonAnime`** PR `#2` `e382b23`), two-phase `fsync` Boot Canary, and normal-shortcut auto-load (`Fixes #1`).
- **`v1.1.0`**: Initial public release of Wallpaper Prism.
