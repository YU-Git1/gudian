# 骨点 项目规则（所有平台开工前必读）

> 本文件是 WorkBuddy、GPT / Codex、千问办公（QwenWork）等所有平台共享的公共约定。
> 不管在哪个平台干活，都按这里的规则来，这样多人 / 多平台改同一目录也不会乱。
> Codex 与 WorkBuddy（DeepSeek）交接时，先查[协作看板](协作看板.md)，分工和复核方式见[协作协议](协作协议.md)。

## 一、文件位置与真源

- 分享版的开发源在 `site/src/`（Vue、TypeScript、Sass，模型 v2.4，175 件）。站点协作约定见 [site/AGENTS.md](site/AGENTS.md)，开发与构建见 [site/README.md](site/README.md)。
  - `site/share/index.html` 与 `site/index.html` 由同一次构建在本地生成（`npm run release`），保持逐字节一致，**不入库**。直接修改发布页面会在下次构建发布时丢失。
- **仓库收录范围**：单仓库统一在根目录管理，git 只收录 `site/src/` 等源码、脚本、文档与界面设计稿。构建成品（`site/assets/`、`site/index.html`、`site/share/index.html`、`site/dist*/`）、`交付/` 发布包与旧归档不进 git，保留在本地磁盘。
- **文档**：`README.md`、`使用说明.md`、`更新日志.md`，改动涉及版本号 / 操作 / 界面时同步更新。
- **交付包**：`交付/骨点-v<版本>-分享版/骨点-v<版本>-分享版-发布包.zip`（包内只有 `index.html`），本地保留；当前版本上传到 GitHub Releases，不提交进 git。
  当前统一版本以 `更新日志.md` 顶部为准，最新一次版本整理见 `文档/版本整理_2026-12-22.md`。
- **只读资料**（只引用、不修改）：`建模工程/`、`文档/`、`设计素材/`、`交付/` 里已归档的旧版本。

## 二、界面默认状态规则

- 默认初始状态（每次打开 / 刷新都必须回到该状态，不读取上次会话缓存）：
  - 只显示一个头骨：脑颅 8 块、面颅 14 块、32 颗恒牙，共 54 件。
  - 默认隐藏全部肌肉（70 件）与全部软组织（51 件：眼球、牙龈、鼻软骨、外唇、外耳、眼睑、睑板、外鼻软组织、帽状腱膜、筋膜、腮腺、脂肪等）；这些由用户自行添加显示。
  - 渲染模式只默认「原色模式」，彩色模式及其他显示设置均由用户自行选择。
- 默认显隐与初始状态分别在 `site/src/model/parts.ts` 的 `defaultHidden()` 和 `site/src/atlas/state.ts` 的 `createState()`。修改默认行为时须同步更新 `使用说明.md` 和交付包。

## 三、每次收工流程（改完必须做）

1. 修改 `site/src/` 下的对应模块。在 `site/` 运行测试并验证界面。
2. **版本号只在用户说「发布」时才递增**：日常小改动只改 `site/src/` 并跑测试、必要时重新 `npm run build` 本地预览，**不递增** `site/package.json` / 锁文件版本，也不写 `changes.json` 与 `更新日志.md`、不打包 `交付/`。等用户明确说「改发布」/「发布」后，再一次性递增版本号并同步锁文件、`site/src/dialogs/changes.json`、`更新日志.md`，运行 `npm run release` 生成两个入口、`npm run verify` 核验一致性、重新打包交付包与更新文档。
3. 重新打包 `交付/骨点-v<版本>-分享版/骨点-v<版本>-分享版-发布包.zip`（旧版本包在本地保留作历史；当前版本的发布包上传到 GitHub Releases，不入库）。
4. 在仓库根目录按 `master` 分步提交（单仓库，原 `site/` 独立仓库已停用）。只提交源码、脚本、文档与设计稿；`site/assets/`、`site/index.html`、`site/share/index.html`、`site/dist*/` 和 `交付/` 均为本地生成物，不提交。提交信息写清平台与改动。
5. 需要线上展示时只发布两个 HTML 入口，保留 `/share/` 路径，不上传源码、依赖和 Git 元数据（链接以发布工具返回的 `shareLink` 为准）。

## 四、多平台协作与整理规则

- **开工先看状态**：先 `git status` 和 `git diff --stat`；有未提交改动说明上一个平台还没收工，先确认再动手。
- **单主线**：所有平台都直接在 `master` 上工作，不要另建长期分支（`codex/...`、`gpt/...` 之类），
  也不要把改动留在自己的分支上不合回来。日常收工只提交到本地。项目负责人明确授权推送后，由指定平台将仓库 `master` 推到 `origin/main` 并核对远程提交。
- **不并行改同一文件**：同一时间只让一个平台修改同一源码或生成发布入口。需要试验性改动时，先提交当前进度，
  再做小步提交，方便任何平台回退（`git log` / `git revert`）。
- **不留重复副本**：禁止在根目录或 `site/` 下生成 `backup_*.html`、`prev_*.html`、`index2.html` 之类的副本；
  过程备份统一放 `_build/ux/backup_share_before_*.html`，其它平台临时文件放 `_build/<平台名>/`。
- **临时文件统一进 `_build/`**（已被 git 忽略）：截图 / 探针脚本放 `_build/ux/`，
  整合前旧备份放 `_build/_archive/<日期>_整理/`，确认不再需要再手动清理。
- **平台专用目录不共享、不提交**：`.workbuddy/`、`.qoder-input-files/`、`.qoder-input-images/`、
  `.codex/`、`*.genie` 等已在 `.gitignore` 里忽略，不要往里存正式文件或文档。
- **版本号只在收工那一步改**：不要把 19MB 的 HTML 另存成副本再合并，直接改真源 + git 记录即可。
- **发现别人正在改**：例如 `_build/ux/light-orbit/`（Codex 的光影球面盘实验）不要动、不要覆盖，
  等对方结束或换分支；覆盖前先备份当前 `site/share/index.html` 到 `_build/ux/`。

## 其他说明
每次功能开发完成后进行主动推送
