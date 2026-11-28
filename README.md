# Déjà

一个文件夹，就是素材库。

Déjà 是一个 macOS 桌面应用。它不导入、不接管、不复制你的图。你打开任意一个文件夹，它把里面的图片和视频铺成一堵墙，可以直接看、打分、贴标签、写备注，也可以按画面内容搜。所有标记都存在这个文件夹里，换台机器打开同一个文件夹，它们还在。

![](docs/screenshots/02-wall.jpg)

[![宣传片](docs/mg.gif)](docs/mg.mp4)

32 秒宣传片，1080p，带配乐，[docs/mg.mp4](docs/mg.mp4)。上面循环的是搜索那一段。片子里的匹配度和向量分布都是模型真算出来的。这一版渲染时用的还是本机 embeddinggemma-2，重跑 `make-mg-assets.mjs` 会换成 Gemini。配乐也由脚本合成。早先那条 28 秒的截图版还在 [docs/promo.mp4](docs/promo.mp4)。片子和下面所有截图都由脚本生成，可以重跑，见脚本表。

## 它解决什么

Pinterest 收藏夹、Dribbble 点赞、截图文件夹、素材盘。图一直在硬盘上，找不回来是因为只有文件名。

Déjà 把「找到那张图」压成两件事。文件夹本身就是分类，标签和备注补上文件夹说不清的部分。搜索按画面内容和关键词一起排序，说一句「蓝天下的白裙」就能翻出来。

- **文件夹就是结构**。侧栏是磁盘上的目录树，不是另一套虚拟分类。移动、改名、删除都在访达里做，标签和备注会跟着文件走。
- **不复制文件**。缩略图、主色、感知哈希、向量都在应用缓存里，原图原地不动。
- **元数据是纯文本**。标签、评分、备注写成 Markdown frontmatter，可以 diff、可以进 Git、可以用任何编辑器改。
- **语义搜索走 Gemini**。缩略图和搜索词发给 Google 的 gemini-embedding-2 生成向量，向量存在本机。没填 key 或关掉语义搜索时，没有任何东西离开这台机器。

## 截图

搜索按画面内容排序，每条带匹配度。低于最低匹配度的结果可以置暗，也可以直接隐藏。

![](docs/screenshots/04-search.jpg)

整屏预览。双击任意一张打开，方向键翻图，底部缩略图条可以点、可以拖、可以滚。

![](docs/screenshots/05-viewer.jpg)

| | |
| --- | --- |
| ![](docs/screenshots/03-similar.jpg) | ![](docs/screenshots/06-import.jpg) |
| 查找相似。用一张图去找长得像的图，近似重复排第一。 | 从浏览器拖进来就复制到当前文件夹，网页图片记下来源，可定位、可撤回。 |
| ![](docs/screenshots/07-scope.jpg) | ![](docs/screenshots/08-settings.jpg) |
| 第一次打开文件夹先选索引范围。排除只是不进索引，文件不动。 | 设置只放两类决定。窗口长什么样，图片要不要发给 Gemini。 |
| ![](docs/screenshots/09-light.jpg) | ![](docs/screenshots/01-empty.jpg) |
| 深色是默认，浅色是一套完整主题。 | 还没打开文件夹时，它只问一件事。 |

## 怎么用

打开文件夹。首次打开会问你索引哪些子目录，之后可以在侧栏的文件夹菜单里改。索引在后台跑，侧栏底部显示进度，可以暂停。

找到一张图的四条路：

| 用法 | 做法 |
| --- | --- |
| 按画面搜 | 在搜索框输入一句话，例如「傍晚的海边」 |
| 按关键词搜 | 搜索方式切到「关键词」，只匹配文件名、标签、备注 |
| 用图找图 | 选中一张，点「查找相似素材」 |
| 顺着文件夹翻 | 点侧栏的目录，面包屑会显示你在哪一层 |

按画面搜需要一个 Gemini API key，见下一节。没有 key 时搜索照常可用，只按文件名、标签、备注排序。

选中一张之后，右侧检视面板可以打分、贴标签、写备注。没有保存按钮，改动直接写进那份 Markdown。备注在停手 0.7 秒后落盘，写入时标题右侧显示「已保存」。

### 申请 Gemini API key

语义搜索用 Google 的 gemini-embedding-2 模型，key 由你自己申请，免费。

1. 打开 [Google AI Studio 的 API key 页面](https://aistudio.google.com/apikey)，用 Google 账号登录。
2. 点「Create API key」，拷贝生成的 key。
3. 回到 Déjà，按 `⌘,` 打开设置。在「语义搜索」下把 key 粘进「Gemini API key」，点「保存」。

保存时 Déjà 会拿这把 key 试一次，提示「可用」就好了。设置里的「去 AI Studio 申请」也会打开同一个页面。key 存在 macOS 钥匙串里，不写进任何文件，界面上只显示末四位。

几件需要知道的事。

- **免费层够个人素材库用**。额度按 Google Cloud 项目计算，每天太平洋时间零点重置，具体数字在 AI Studio 的项目额度页。额度用完时侧栏会说明，索引暂停，额度恢复后自动继续。
- **免费层的数据条款**。免费层下 Google 可能用发送的内容改进其产品。不想这样，就给项目绑定结算账号走付费层（价格见 [Gemini API 定价](https://ai.google.dev/gemini-api/docs/pricing)），或者关掉语义搜索。
- **地区**。Gemini API 只在部分地区开放。所在网络不在开放地区时，侧栏会提示，换网络后自动继续。Déjà 走 macOS 的系统代理设置。

### 快捷键

| 按键 | 作用 |
| --- | --- |
| `⌘F` 或 `/` | 聚焦搜索框 |
| `1`–`5` / `0` | 给当前素材打星 / 清除评分（焦点不在输入框时） |
| `↑` `↓` `←` `→` | 在素材墙里移动选择；预览打开时翻图 |
| `Home` / `End` | 跳到第一张 / 最后一张 |
| `Enter` 或 `Space` | 打开整屏预览 |
| `Esc` | 清空搜索、退出相似素材、关闭预览 |
| `⌘C` / `⌥⌘C` | 拷贝选中的文件 / 拷贝路径（墙上和预览里都可用） |
| `⌘⌫` | 移到废纸篓；在预览里删除后停在下一张 |
| `⌘,` | 设置 |

### 让 Agent 用这个素材库

设置里打开「允许本机 Agent 访问」，Déjà 会在 `http://127.0.0.1:5178/mcp` 提供一个 MCP 服务（Streamable HTTP）。设置页可以直接拷贝添加命令：

```bash
claude mcp add --transport http deja http://127.0.0.1:5178/mcp
```

工具有五个，`vault_info`、`search_assets`、`get_asset`（附缩略图）、`find_similar`、`update_asset`（改标签、评分、备注）。没有删除或移动文件的工具。服务只监听本机，Host 或 Origin 不是本机的请求会被拒绝。它跑在应用进程里，和窗口共用同一个索引和同一把 Gemini key，所以应用要开着，并且打开了文件夹。

关闭窗口不会退出。应用回到菜单栏继续盯着文件夹，从菜单栏图标可以叫回窗口、打开最近的文件夹，或者退出。

## 数据放在哪里

原图、视频、目录结构都在你自己的文件夹里，Déjà 只往里多加一个隐藏目录。

```
你的素材库/
├── 插画/
│   └── 场景/巨树村.jpg
├── 摄影/
│   └── 花/紫花丛.jpg
└── .deja/
    ├── scope.json                 索引范围，{"excluded": ["摄影/人像"]}
    └── meta/
        └── 插画/场景/巨树村.jpg.md   ← 与该文件同名，加 .md
```

`.deja/meta` 里的一篇：

```markdown
---
tags: [树, 奇幻, 场景]
rating: 5
source: https://www.pinterest.com/pin/61537473.../
---

树屋的层次可以照这个排，别做成一整块绿色。
```

frontmatter 三个键，`tags`、`rating`、`source`。第二个 `---` 之后的正文就是备注，可以为空。在访达里移动或改名一张图，下次扫描时会按大小和修改时间认出它，把这篇 Markdown 搬到新路径。删掉 `.deja` 不会动到一张图，只是标签、评分和备注没了。

应用自己的缓存另存一处（macOS 上是 `~/Library/Application Support/Deja`），放缩略图、索引缓存和一个 sqlite-vec 向量库。向量库记着生成它的模型和维度（`gemini-embedding-2@768`），换了模型就整库重建。缓存可以随时删，删掉之后重新索引。Gemini API key 不在这里，在登录钥匙串里，服务名 `com.retry.deja.gemini`。

## 怎么跑起来

需要 macOS、Node 20.19 或更新（vite 8 的要求）、Rust 工具链。语义搜索另外需要一个 Gemini API key，在应用的设置里填。

```bash
npm install                 # 顺带装好 git commit-msg 钩子
npm run tauri dev           # 桌面窗口，热更新
```

浏览器里调界面时，前端和 Rust 后端各起一个。后端把同一份 dispatch 暴露成 HTTP，前端在 5173 上把 `/api` 代理过去。

```bash
npm run e2e:api &           # 127.0.0.1:5177
npm run dev                 # 127.0.0.1:5173
```

桌面窗口是正常路径。浏览器模式没有文件选择器和系统集成，输入路径打开文件夹。

钥匙串里的 key 按数据目录区分。`npm run e2e:api` 用 `.e2e-data`，它的 key 和正式应用的互不影响。e2e 后端启动时关掉语义搜索，所以端到端测试不联网。要在浏览器模式里试语义搜索，在设置里打开它并填一把 key。

### 脚本

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | vite 开发服务器 |
| `npm run build` | 类型检查加前端构建 |
| `npm run tauri` | Tauri CLI（`npm run tauri dev` / `build`） |
| `npm run test:unit` | 前端纯函数单测（`node --test`） |
| `npm run test:rust` | Rust 后端单测 |
| `npm run e2e` | 编译 `deja-e2e` 后台，用 Playwright 驱动真实后端跑端到端 |
| `npm run fixtures` | 从 `DEJA_FIXTURES_SOURCE` 生成测试素材库 `public/vault` |
| `npm run demo` | 从 `DEJA_DEMO_SOURCE` 生成演示素材库 `demo/素材库` |
| `npm run shots` | 在演示库上截 README 用的图，写到 `.shots/`。搜索那张要 `GEMINI_API_KEY` |
| `npm run readme` | 把 `.shots/` 的截图压成 `docs/screenshots/*.jpg` |
| `npm run promo` | 逐帧渲染截图版宣传动画，输出 `docs/promo.mp4` |
| `node scripts/make-mg-assets.mjs` | 从 `DEJA_VAULT`（默认 `~/Documents/Deja Vault`）取图，用 Gemini（`GEMINI_API_KEY`）算匹配度和二维分布，写到 `promo/.vault/` |
| `npm run mg` | 合成配乐，逐帧渲染宣传片，输出 `docs/mg.mp4` 和 `docs/mg.gif` |
| `npm run media` | 上面三步一起跑 |

## 测试

三层，各自证明不同的事。

- **单测**（`npm run test:unit`）覆盖纯函数，落位、筛选、范围树、空态文案、索引状态。
- **Rust 测试**（`npm run test:rust`）覆盖元数据读写、索引范围、导入、检索排序、向量库、Gemini 客户端（请求体、错误分类、熔断）。
- **端到端**（`npm run e2e`）用 Playwright 打开真实页面，后面是真 Rust 后端（`src-tauri/src/bin/e2e_server.rs` 把同一份 dispatch 暴露成 HTTP），所以测的是应用，不是替身。素材来自 `npm run fixtures` 生成的 12 张图，拖放、相似、预览、范围、设置都有用例。后端以关闭语义搜索的状态启动，整套不联网。

截图和宣传动画不是手截的。`e2e/shots.spec.ts` 打开演示库、等索引完成、走到各个状态再截图；`promo/promo.html` 是一条时间线，页面里的 `window.__render(t)` 是 t 的纯函数，`scripts/make-promo.mjs` 逐帧求值后把 PNG 直接送进 ffmpeg。同一份输入，任何时候重跑都是同一段片子。`promo/mg.html` 同理，它的图和分数来自 `promo/.vault/`，这个目录取自本地素材库，不进仓库，所以重跑宣传片需要先在自己的库上跑一遍 `make-mg-assets.mjs`。

## 目录

```
src/              前端。按功能切：browse、wall、inspector、viewer、scope、import、settings
src/app/          会话状态与会话机（单 store，reducer 决定哪些事件在哪个阶段被接受）
src-tauri/src/    后端。scan 扫描、thumb 缩略图、color 主色、meta Markdown、scope 范围、
                  search 排序、vectors sqlite-vec、model Gemini 客户端、keychain API key、
                  import 导入、tray 菜单栏
e2e/              Playwright 用例；shots.spec.ts 产图
scripts/          素材库、截图、宣传动画的生成脚本
promo/            宣传动画的时间线页面；mg.html 是带配乐的宣传片
docs/             README 的截图和宣传动画
design/           globals.css、图标
DESIGN.md         设计语言：颜色、字阶、间距、组件差异、动效规则
```

## 边界

诚实说明，不打算藏。

- **只做过 macOS**。菜单栏图标、红绿灯位置、`titleBarStyle: Overlay` 都是 macOS 的写法。
- **语义搜索要联网，要一把 Gemini API key**。没有 key、key 无效、额度用完或连不上时，搜索按关键词排序，侧栏会说明原因，能用了以后自动继续。
- **音频不索引**。视频能扫、能预览、能播，音频文件不进素材墙。
- **新库首次索引受网速和额度限制**。一次请求嵌入 8 张缩略图，实测 11 张图 7.7 秒。图多的库第一次要多等一会儿，之后只算新增的图。
- **没有自己的云**。没有账号、没有同步、没有遥测。唯一的外部服务是语义搜索用的 Gemini。备份就是把文件夹拷走。

## 设计

界面按 [DESIGN.md](DESIGN.md) 来。深色是默认，颜色走 shadcn 的语义名，深浅只靠明度台阶，阴影全部清零，翡翠绿只留给一个主按钮、焦点和成功状态。

## 许可

代码以 [MIT](LICENSE) 发布。仓库里的演示图片（截图、`docs/promo.mp4`、`docs/mg.mp4` 里出现的图）来自个人收藏，版权归原作者，仅用于展示，不在 MIT 许可之内。
