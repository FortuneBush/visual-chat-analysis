# 聊天档案 · 可视化分析

把两个人的聊天记录（如微信导出）读成一份可视化的关系档案：消息趋势、互动节奏、语言习惯、关键时刻，以及可回放的聊天时间线。

所有解析与分析都在本机完成，聊天记录不会上传到任何服务器。

## 功能

**工作台**

- **消息总览**：消息趋势、双方互动比例、一天中的时间分布、关系信号与近期动态
- **互动节奏**：聊天日历热力图、一周作息、星期分布、回复速度、对话的开头与结尾
- **语言线索**：高频词、双方各自的专属词、情话词典、表情与消息形式统计
- **关键时刻**：自动提取值得记住的日子与里程碑
- **聊天回放**：按时间线回到当时的对话，可从其他页面跳转定位

**管理**

- **导入聊天**：从本机微信一键提取，或导入文件、粘贴文本；校对参与者身份，预览标准化记录并查看解析诊断
- **设置**：称呼、纪念日、本地档案管理，以及各项指标的计算口径说明

**其他**

- 任意分析区间筛选（含自定义起止日期），并与上一个同长度区间对比
- 导出分析报告（JSON）
- 生成纪念卡片并下载为 PNG
- 未导入数据时使用内置示例数据，便于先体验

## 从本机微信一键提取

「导入聊天」页顶部的面板可以直接读取本机微信 4.x 数据库，列出所有私聊。点「提取并分析」即可载入工作台，不用先导出文件。推荐方式**完全自给自足，无需 JunHaiChatExport**。

### 方式一：全自动（推荐，无需任何外部工具）

程序自己从运行中的微信进程里取出数据库密钥，再直接解密本机的 `db_storage`，之后每次读取都自动包含最新消息。

1. 保持微信正在运行并已登录
2. 用 `npm run dev`（或 `npm run build && npm run preview`）启动本项目并打开「导入聊天」
3. 展开面板里的「数据库密钥 · 启用实时解密」，点「自动获取密钥（从运行中的微信）」（首次约 1–2 分钟）
4. 面板徽章变为「实时」后，搜索联系人点「提取并分析」

原理与说明：

- 微信用 WCDB 把每个库的密钥以 `x'<64位key><32位salt>'` 的 ASCII 形式缓存在进程内存里；v4.1.13 起这串字符被一段 **32 字节循环异或的垫**混淆。由于每个数据库文件头 16 字节就是它的 salt（即那 32 位 salt 的明文），程序以 salt 作已知明文还原出垫、再解出 key——**不需要预先知道任何密钥**（见 [`server/wechatKeyScan.ps1`](server/wechatKeyScan.ps1)）
- 取密钥只读取微信进程内存、不写入；解密只读取数据库文件、不改动。全程本地，不联网
- 密钥只保存在本机 `~/.visual-chat-analysis/wechat-keys.json`（权限 600），绝不上传
- 每个数据库各有一把密钥，按文件自身的 16 字节 salt 查表；页式 AES-256-CBC 解密后写入本地缓存 `~/.visual-chat-analysis/decrypted/`，按源文件 mtime+size 增量更新，只重解变化的库（首次需解密全部数据库，可能几十秒，之后秒开）
- `db_storage` 位置默认自动查找（`xwechat_files/*/db_storage`），也可用环境变量 `WECHAT_DB_STORAGE` 指定
- 仅支持 Windows 上的微信 4.x（自动取密钥用 PowerShell 读进程内存）

### 方式二：手动导入密钥或读取 JunHaiChatExport 导出（可选回退）

微信没运行、或自动扫描没覆盖到某个库时，可在「数据库密钥」里展开「或手动粘贴密钥」，粘贴 `salt + 密钥`（32 位 salt、64 位 key）后点「导入密钥」。没有任何密钥时，面板会回退到读取 JunHaiChatExport 已解密的 `dist/decrypted/` 目录（自动查找 `D:/Program Files/JunHaiChatExport` 等位置，或用环境变量 `WECHAT_DECRYPTED_DIR` 指定）；此方式的数据只到上次解密时为止。

通用说明：

- 全程以只读方式读取，不会改动微信、`db_storage` 或 JunHaiChatExport 的任何文件；仅用于分析你自己设备上你自己的聊天数据
- 只支持一对一私聊，不含群聊和公众号。系统提示（撤回、拍一拍等）会被跳过；引用回复按文字处理；链接、文件、位置、名片、小程序等记为「链接」类，并附带标题
- 列表中的消息数是近似值（按各数据库的自增计数求和），提取后显示的才是实际条数
- 读取由开发 / 预览服务器中的 Vite 插件（`server/wechatExtractor.ts`）完成。用 Node 内置的 `node:sqlite` 和 zstd 解压，没有额外依赖。部署成纯静态网站后这个面板不可用，文件导入不受影响

## 设为默认档案：打开就是自己的数据

不想每次看到演示数据，可以把一份聊天导出设成这台电脑的默认档案：

```powershell
npm run set-default -- --input "D:/Program Files/JunHaiChatExport/dist/chat_某某.json"
```

之后用 `npm run dev`（或 `npm run preview`）打开网站，就会直接显示这份数据，称呼也会自动用导出文件里的名字。可选参数与快照相同：`--my-name` / `--partner-name`、`--anniversary`、`--from` / `--to`、`--me`。

- 数据写在 `local/default-archive.json`，已被 git 忽略，也不会进入 `npm run build` 的产物，只由本机的开发 / 预览服务器提供
- 优先级：在浏览器里手动导入的档案 > 默认档案 > 演示数据。在「设置」里删除导入的档案后，会回到默认档案
- 有了新消息，重新导出后再跑一次这条命令即可更新；删除 `local/default-archive.json` 则恢复为演示数据

## 分享给对方：离线网页快照与 PDF

想把分析结果发给另一半，在 TA 自己的电脑上看：

```powershell
npm run snapshot -- --input "D:/Program Files/JunHaiChatExport/dist/chat_某某.json" --pdf
```

会在 `exports/`（已被 git 忽略）生成两个文件：

- **`<我>与<TA>的聊天档案.html`**：单个文件，应用和数据都在里面。双击用浏览器打开即可，不需要联网、不需要安装；所有交互（切换分析区间、日/周/月、点词搜索、聊天回放、纪念卡片）都和本地网页一样，只是去掉了导入与设置
- **`<我>与<TA>的聊天档案.pdf`**：封面 + 总览、互动节奏、语言线索、关键时刻，排版与网页一致，适合直接阅读或打印（PDF 不能交互）。由本机 Edge / Chrome 无界面打印生成

常用参数：`--my-name` / `--partner-name` 改称呼，`--anniversary YYYY-MM-DD` 开启纪念日，`--from` / `--to` 设定默认分析区间（PDF 也按这个区间），`--me <发送者名>` 在无法自动识别时指定「我」。

> 快照包含完整的聊天内容（回放和搜索要用），只发给聊天的另一方，不要公开传播。

也可以在任意页面地址后加 `#/print`，用浏览器「打印 → 另存为 PDF」得到同样的版式（勾选「背景图形」）。

## 支持的导入格式

格式根据文件扩展名与内容自动识别。

| 格式 | 说明 |
| --- | --- |
| **TXT 文本** | 每条消息以 `2024-03-01 08:12:33 昵称: 内容` 开头，或 `昵称 2024-03-01 08:12:33` 后接内容行；支持多行消息 |
| **CSV / TSV** | 需含表头。可识别的列名包括 `StrTime` / `datetime` / `日期` + `时间`、`sender` / `发送者` / `NickName` / `Remark`、`StrContent` / `content` / `内容`、`IsSender` / `isMe`、`Type` / `消息类型` |
| **JSON** | 消息数组，或 `{ "messages" \| "data" \| "items" \| "records": [...] }`；字段名与 CSV 类似（如 `timestamp`、`sender`、`content`、`isMe`、`type`） |

发送者身份优先由 `IsSender` / `isMe` 字段判断；没有时会根据「我 / 对方 / 女朋友」等称呼推断，导入后也可以手动校对。微信消息类型码（图片、语音、视频、表情、链接、系统消息）会被自动识别。

## 快速开始

需要 Node.js 18 或更高版本；使用微信一键提取需要 Node.js 24 或更高版本（依赖内置的 `node:sqlite` 与 zstd）。

```bash
npm install
npm run dev       # 启动开发服务器
npm run build     # 类型检查并构建到 dist/
npm run preview   # 本地预览构建结果
```

## 技术栈

- React 18 + TypeScript
- Vite 6
- Recharts（图表，单独拆分为 `charts` chunk）
- lucide-react（图标）
- 中文分词使用浏览器内置的 `Intl.Segmenter`

## 项目结构

```
src/
├── App.tsx               # 应用外壳、导航、分析区间与页面路由
├── pages/                # 各分析页与设置页
├── components/           # 导入工作区、微信提取面板、热力图、纪念卡片等组件
├── lib/
│   ├── importer.ts       # TXT / CSV / JSON 解析与格式识别
│   ├── analytics.ts      # 统计指标与分词
│   ├── insights.ts       # 关系信号与关键时刻
│   ├── storage.ts        # IndexedDB / localStorage 持久化与文件下载
│   ├── wechatBridge.ts   # 调用本机微信提取接口
│   ├── time.ts           # 日期时间解析
│   └── format.ts         # 数字与文本格式化
├── data/demo.ts          # 示例数据
└── types.ts              # 共享类型定义
server/
├── wechatKeyScan.ps1     # 从运行中的微信进程内存提取数据库密钥（salt 作已知明文还原混淆垫）
├── wechatDecryptor.ts    # 密钥管理、自动取密钥、页式 AES 解密：把 db_storage 解密到本地缓存
└── wechatExtractor.ts    # Vite 插件：解密/读取微信数据库，提供 /api/wechat 本机接口
```

## 数据与隐私

- 导入的聊天记录保存在浏览器的 IndexedDB 中，称呼与纪念日等设置保存在 localStorage 中
- 应用不会发起任何网络请求上传数据。微信一键提取只请求本机开发服务器上的 `/api/wechat` 接口；该接口拒绝来自其他网站的跨站请求
- 数据库密钥与解密缓存都保存在本机用户目录 `~/.visual-chat-analysis/`，不进入仓库，也不会上传
- 可在「设置 → 本地档案」中删除已保存的数据（不影响原始导出文件）
