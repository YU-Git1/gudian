# 骨点站点

用 Vue 3、TypeScript、Sass 和 Three.js r170 开发，Vite 构建。开发统一修改 `src/`。在线版按文件加载资源，离线版可在支持 WebGL 2 的浏览器中独立打开。

## Windows 双击预览

双击 [启动骨点.cmd](启动骨点.cmd) 即可在默认浏览器中查看当前 `dist/`。启动器直接运行项目已安装的 Vite 预览服务，只监听本机，不会重新构建或改写产物。请保持命令窗口打开，关闭窗口即可停止服务。

默认地址为 `http://127.0.0.1:4173/`。端口被占用时会自动换用可用端口，以窗口中的 Local 地址为准。访问同一地址下的 `/share/` 可检查分享入口。首次检出缺少依赖或在线构建时，在 `site/` 中依次运行 `npm ci`、`npm run build`。

## 本地开发

在 `site/` 内使用 Node.js 22.18 及以上版本。首次运行或锁文件变更后安装依赖。

```sh
npm ci
npm run dev
```

打开终端显示的本地地址。Vite 的开发入口是 [src/index.html](src/index.html)，修改 Vue、TypeScript 和 Sass 后会热更新。站点根目录的 `index.html`、`share/index.html` 和 `assets/` 是最近一次本地发布的快照，由脚本生成，请勿手改；它们只在本地存在，不提交到仓库。

| 命令 | 用途 |
| --- | --- |
| `npm run typecheck` | 检查 Vue 单文件组件、TypeScript 模块与构建配置 |
| `npm test` | 运行 Node 测试，覆盖模型、取景、拾取、显隐、搜索、光影与下颌运动 |
| `npm run build` | 类型检查并生成在线版 `dist/`，核验两个入口及独立资源 |
| `npm run preview` | 从 `dist/` 预览 `/` 和 `/share/` |
| `npm run build:offline` | 生成并校验独立的 `dist-offline/index.html` |
| `npm run test:browser` | 检查在线入口、资源请求、加载失败与重试、桌面及手机交互 |
| `npm run test:browser:offline` | 检查离线构建的交互和网络请求 |
| `npm run release` | 运行单元测试、两种构建和校验，随后只在本地同步发布快照 |
| `npm run verify` | 对照两种构建核验资源、许可和本地发布快照，输出两种 HTML 的 SHA-256 |

## 修改位置

| 目录或入口 | 职责 |
| --- | --- |
| [src/main.ts](src/main.ts)、[src/App.vue](src/App.vue) | 挂载应用并组合各区域 |
| [src/atlas/](src/atlas/) | 管理单次会话的响应式状态、选择、展示模式、面板和快捷键 |
| [src/catalog/](src/catalog/)、[src/inspector/](src/inspector/) | 目录搜索与分组、图谱总览、分件详情和移动端操作栏 |
| [src/components/](src/components/)、[src/dialogs/](src/dialogs/) | 舞台、视角、下颌控制、图标、设置、帮助和截图分享 |
| [src/lighting/](src/lighting/) | 全局风格的唯一交互入口，管理原色、彩色、专业三种模式和布光预设、球面投影、键盘与触摸拖动 |
| [src/scene/](src/scene/) | WebGL 生命周期、模型装配、镜头、拾取、标注、动画、材质、着色器和图像导出 |
| [src/assets/models/](src/assets/models/) | 量化网格与肌束的 `.bin` 文件及其同名 JSON 索引、175 个分件和 18 个视图层的清单 |
| [src/assets/textures/](src/assets/textures/)、[src/assets/icons/](src/assets/icons/) | 虹膜贴图、预生成骨面纹理和站点图标 |
| [src/model/](src/model/) | 资源加载、索引校验、网格解码、目录查询和显隐规则 |
| [src/styles/main.scss](src/styles/main.scss) | Sass 入口。按区域和断点加载局部样式，顺序影响层叠 |
| [vite.config.ts](vite.config.ts)、[plugins/](plugins/) | 资源路径和分包策略、分享入口生成、离线内嵌插件 |
| [tests/](tests/)、[scripts/](scripts/) | 回归测试、浏览器验证、构建校验和本地发布同步 |

组件通过 `useAtlas()` 取得本次会话。界面修改集中在组件，跨组件的交互写入对应的 `atlas` 模块，渲染器在 `scene/viewer.ts` 同步状态。网格和纹理由 Three.js 管理。更换模型时同时检查二进制文件和对应 JSON 的偏移、数量及分件 ID。两块角膜跟随眼球，不单独计入目录。

### 渲染模式与分件显隐

`lighting/light.ts` 定义模式和各自的柔光预设。`LightPanel.vue` 提供唯一的风格切换入口，`atlas/useAtlas.ts` 更新灯光与 `renderMode`。视图层、牙列摆位和分件显隐都沿用当前风格。刷新时仍使用原色模式和 54 件头骨与恒牙。

专业模式和原色模式共用网格、肌束、骨面纹理和虹膜。`scene/materials/appearance.ts` 切换材质并同步透明和投影。`scene/shaders/proTissue.ts` 使用模型自带的肌束坐标与腱权重。调光时复用与视角、几何对应的屏幕深度，张口、切层或恢复 WebGL 后重新采集。舞台、预览和 JPG 使用同一个背景色，PNG 保留透明通道。

## 两种交付方式

| 使用场景 | 取用文件 | 打开方式 |
| --- | --- | --- |
| 在线站点 | `dist/` 下的 `index.html`、`share/index.html` 和完整的 `assets/` | 从域名根路径提供静态服务，访问 `/` 或 `/share/` |
| 离线分享 | `dist-offline/index.html` | 只需这一个文件，双击即可使用 |

两个在线入口逐字节相同，均从 `/assets/` 加载资源。网格与肌束分别保存在 `models/`，骨面纹理和虹膜在 `textures/`，图标在 `icons/`。模型索引、Vue、Three.js 和业务脚本按模块输出到 `js/`，样式放在 `css/`。静态服务可长期缓存带内容哈希的文件，HTML 入口应保留重新验证能力。请勿将整个开发目录作为公开站点。

从文件管理器双击本地在线入口时，浏览器会跳转到 `dist-offline/index.html` 并保留分件参数。新检出的仓库需要先运行 `npm run build:offline`，也可直接打开交付包中的独立文件。两种构建各自更新自己的输出目录，互不覆盖。

## 发布与回归

1. 在 `package.json` 调整版本并同步锁文件，可使用 `npm version patch --no-git-tag-version`。在 [changes.json](src/dialogs/changes.json) 顶部添加同版本记录。元信息、目录、设置和帮助页共用该版本。
2. 运行 `npm run release` 和 `npm run verify`。校验通过后，本地发布脚本先同步资源，再更新两个入口，最后清理上一版引用的旧哈希文件。
3. 分别运行 `npm run test:browser` 和 `npm run test:browser:offline`。脚本使用 Chrome 或 Edge 的临时配置和本机回环地址。可通过 `CHROME_PATH` 指定浏览器。
4. 双击 `dist-offline/index.html` 验证离线使用。刷新后仅有 8 块脑颅、14 块面颅和 32 颗恒牙，默认原色、1/3 侧视角。涉及触屏或分享的修改还应检查手机横竖屏、图片背景和系统分享菜单。
5. 把 `dist-offline/index.html` 放入交付压缩包根目录，包内只留这一个文件。在完整项目中按上级约定同步更新日志、使用说明和交付包，保留旧版本。

站点源码与文档由根目录的 Git 仓库统一管理。远程部署需要单独授权。若托管平台限定只能上传两个 HTML，可把同一份离线文件放到两个路径，此时模型随页面一起加载。

## 模型与许可

模型 v2.4 供艺用解剖和造型参考。颅骨与部分恒牙改编自 [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html)，© The Database Center for Life Science，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。补建和调整说明见图谱内的「数据来源」。在线版的 Vue 和 Three.js 许可见 [assets/licenses.md](assets/licenses.md)，离线版内嵌许可。
