# MOONTRACE / 月痕

> **知乎黑客松参赛项目** · 一个跑在自己电脑上的私人 AI 秘书
> 读你允许它读的（微信只读 / 校园公文通），管你该管的（日程、任务、打卡、资料），把要紧的事整理好告诉你。
>
> 仓库：<https://github.com/losing46/moontrace>

![月痕总览](docs/images/02-dashboard.png)

---

## 这个项目是什么

月痕不是又一个聊天框。它把「私人秘书」拆成四件事：

1. **看见**：只读本地微信（选择性同步）、只读校园公文通，把新消息丢进一个可检索的档案库；
2. **记住**：人格问卷、长期记忆、会话摘要、项目资料——都存在你自己电脑的 `data/` 里；
3. **安排**：日历（CalDAV）、任务、长期打卡、时间线；
4. **陪你想**：一个可接任意 OpenAI 兼容模型的对话层，加上「月镜」（资料/委托板）和「月鸣」（按项目推进的房间）。

微信、公文通、云同步、AnySearch、TTS 都是**可选增强**。
只装 Node.js 也能跑起来看界面、用日程和任务；不填模型 Key 就进入离线模式。

---

## 评委快速开始（Windows，5 步）

> 目标：从下载到看见界面，**不超过 5 分钟**。

1. **装 Node.js 20+**：<https://nodejs.org/>（一路下一步）
2. **解压**本项目，双击 `启动\0-首次安装.cmd`
   - 它会检查 Node；Python 只给「读微信」用，没有会自动跳过，不影响核心功能
3. 双击 `启动\1-启动诺玛.cmd`
   - 会自动打开 <http://127.0.0.1:8787>
4. 在页面上**建立自己的档案**（名字 + 至少 4 位密码）
5. （可选）打开左侧 **设置 → DeepSeek**，填入你的 API Key、模型名、Base URL

完成。不填 Key 也能浏览界面、加日程、建任务、用月镜和月鸣，只是聊天会显示「离线模式」。

> 详细步骤和每一步的预期结果：[docs/01-快速开始.md](docs/01-快速开始.md)

![首次打开](docs/images/01-setup.png)

---

## 截图

| 总览 | 月镜（委托板） |
|---|---|
| ![](docs/images/02-dashboard.png) | ![](docs/images/04-moonmirror.png) |

| 对话 | 月鸣（项目房间） |
|---|---|
| ![](docs/images/03-chat.png) | ![](docs/images/05-moonring.png) |

| 日程 | 设置（模型接入） |
|---|---|
| ![](docs/images/06-agenda.png) | ![](docs/images/07-settings.png) |

> 以上截图由 `tools/demo-shots.mjs` 在临时实例里生成，**全部是模拟数据**（虚构账号「小月」、虚构任务和项目），不含任何真实聊天或个人信息。

### 3 分钟演示路径（给评委）

1. 打开 **总览**：看今天的任务、日程、打卡、记忆；
2. 点 **月镜**：把一段文字或链接“贴上”，看它变成卡片；再点「选文件」传一张图；
3. 点 **月鸣** → 打开「把毕业短片的分镜写出来」：看项目房间的对话、总结、资料页签；
4. 点 **日程**：加一条日程，回到总览看时间线；
5. 点 **设置**：填/换模型 Key，回对话发一句“我这周有什么”。

> 这条路径不需要配微信、公文通或任何 Key，就能走完。

手机端（PWA / 安装到主屏幕）：

<p align="center">
  <img src="docs/images/08-mobile-dashboard.png" width="300" alt="手机端总览">
  <img src="docs/images/09-mobile-moonmirror.png" width="300" alt="手机端月镜">
</p>

---

## 能做什么

| 模块 | 说明 |
|---|---|
| **对话** | 接 OpenAI 兼容模型；支持工具调用（查日程、写任务、搜资料、读文档） |
| **日程** | 内置 CalDAV（本机 `data/caldav`），也可接 Radicale；支持 ICS 订阅 |
| **任务** | 待办、截止时间、优先级；完成情况与月镜联动 |
| **长期坚持** | 打卡习惯：连续天数、累计天数、最近 7 天 |
| **月镜** | 委托板：未完成任务 + 拖进来的文件 / 链接 / 便签，可按项目分板 |
| **月鸣** | 按项目推进的房间：当前阶段、总结、参考资料、成稿、项目资料板 |
| **档案库** | 把微信/公文通会话导出成「每会话一份摘要 + 全文」 |
| **微信（可选）** | 只读本地数据库：群聊、私聊、公众号；生成摘要与提醒 |
| **公文通（可选）** | 已登录的 Edge 会话抓取校园通知，按关键词筛掉无关项 |
| **记忆 / 人格** | 长期记忆（可置顶）、人格问卷生成语气卡 |
| **接入状态** | 微信桥、公文通、设备在线状态一屏看完 |
| **云同步（可选）** | 本机数据同步到自建云端，手机/多设备访问 |
| **手机端** | PWA（推荐）或 Android 壳（`app/`，源码 + 体验 APK） |

---

## 架构

```mermaid
flowchart LR
  U[浏览器 / 手机 PWA / Android] -->|HTTP| S[server.mjs<br/>:8787]
  S --> D[(data/<br/>本机数据)]
  S -->|OpenAI 兼容| M[模型服务<br/>DeepSeek / 本地网关]
  S -->|HTTP| W[微信桥<br/>wechat-db-sidecar.py :8791]
  W -->|只读| WX[(微信本地库)]
  S -->|CDP :9222| E[专用 Edge]
  E -->|只读| B[校园公文通]
  S -.可选.-> C[自建云端<br/>同一份 server.mjs]
  C -.设备指令/数据.-> S
```

- **本机模式（默认）**：`server.mjs` 在 `127.0.0.1:8787` 提供网页和 API，数据全在 `data/`。
- **云端模式（可选）**：同一份 `server.mjs` 部署到服务器，多账号、多设备；本机装 `cloud-sync.mjs` 把微信/公文通数据推上去。云端部署见 [docs/03-云端部署.md](docs/03-云端部署.md)。

---

## 要接哪些「模型/服务」

| 能力 | 服务 | 是否必需 | 说明 |
|---|---|---|---|
| **大脑（对话/工具调用）** | 任意 OpenAI 兼容接口 | 聊天必需 | DeepSeek 官方、OpenRouter、vLLM、本地网关（如 DSH 的 OpenAI 兼容入口）都行；不填则离线 |
| **天气** | Open-Meteo + BigDataCloud | 否 | **免 Key**；不配位置就不显示 |
| **日历** | 内置 CalDAV / Radicale | 否 | 本机默认 `data/caldav`；也可指向自己的 Radicale |
| **联网搜索** | AnySearch | 否 | 填 `ANYSEARCH_API_KEY` 即启用 |
| **知乎内容** | 知乎开放接口 | 否 | 填 `zhihuAccessSecret`；没有就只用普通搜索 |
| **语音** | 浏览器 TTS / Edge TTS | 否 | 默认用浏览器自带声音 |
| **微信** | Python 3.12 + wechatauto-replica | 否 | 只读、需要微信 4.x 登录 |
| **公文通** | Microsoft Edge | 否 | 只对深圳大学有效（需要自己的校园登录） |
| **云同步** | 自建服务器 | 否 | 不接就完全单机 |

逐项的申请、填写、验证方法：[docs/02-模型与服务接入.md](docs/02-模型与服务接入.md)

---

## 目录

```
moontrace/
├─ 启动/                 Windows 双击脚本（0 安装检查 / 1 启动 / 2 公文通登录 / 5 采集 / 8 微信桥 / 9 关采集浏览器）
├─ server.mjs            后端本体（Node.js，端口 8787）
├─ public/               网页界面（PWA）
├─ persona.md            人格内核
├─ config.example.json   配置模板（复制成 config.json 再填）
├─ cloud-sync.mjs        可选：本机 → 云端同步
├─ account-device.mjs    可选：设备绑定
├─ wechat-db-sidecar.py  可选：微信本地库只读接口（8791）
├─ wecom/                可选：公文通 / 微信采集脚本
├─ archive/              可选：会话档案工具
├─ scripts/              可选：文件传输助手看门狗
├─ app/                  Android 壳源码 + 体验 APK
├─ tests/                Node 自带测试（权限 / 多账号）
├─ docs/                 说明书 + 截图
├─ deploy/               云端部署示例（systemd / nginx）
└─ tools/                开发工具（含演示截图生成器）
```

---

## 文档

1. [快速开始（Windows，5 步）](docs/01-快速开始.md)
2. [模型与服务接入](docs/02-模型与服务接入.md) — 大脑、天气、日历、搜索、知乎、微信、公文通、TTS、云同步
3. [云端部署](docs/03-云端部署.md) — Ubuntu + systemd + nginx + HTTPS（可选 Radicale）
4. [手机端](docs/04-手机端.md) — PWA / APK / 可选日历 App
5. [常见问题](docs/05-常见问题.md)
6. [开发与测试](docs/06-开发与测试.md)

---

## 隐私与安全

- **数据默认不出本机**：聊天档案、任务、记忆、日历都在 `data/`，不进 Git（见 `.gitignore`）。
- **微信只读**：不发送、不修改、不导出图片/语音；解密副本用完即弃。
- **仓库里没有任何真实 Key**：`config.json` 被忽略，示例值全为空；`data/`、登录态、聊天导出都不入库。
- **演示站只作展示**：<https://norma.fanyiwww.com> 是作者的演示部署，**不开放注册**，请勿在上面填真实隐私；正式使用请自己部署。
- 如果部署到公网：务必改掉默认密码策略、限制注册、开启 HTTPS，并定期备份 `data/`。

---

## 已知限制

- **Windows 优先**：一键脚本是 `.cmd`；服务端本身可在 Linux 跑（云端模式），但没有 Linux 一键脚本。
- **微信读取依赖版本**：微信升级后 `wechatauto` 的偏移可能失效，需要等库更新。
- **公文通只覆盖深圳大学**：其他学校需要改 `wecom/collect.py` 的选择器。
- **图片/语音/视频**：微信侧暂不导出媒体；月镜里可手动上传文件。
- **撤回消息**：拿不到。
- **手机原生日历双向同步**：未打通，推荐 Calino/PWA（见手机端文档）。
- **演示 APK 绑定演示站**：自建服务器需要用源码改 `BASE` 重新打包，或直接用 PWA。

---

## 开发与测试

```powershell
node --check server.mjs
node --test tests/user-isolation.test.mjs
node --test tests/accounts.integration.test.mjs
```

演示截图（临时实例 + 模拟数据，不会动你的 `data/`）：

```powershell
node tools/demo-shots.mjs
```

更多（目录、环境变量、数据格式）：[docs/06-开发与测试.md](docs/06-开发与测试.md)

---

## 比赛信息

- 赛事：**知乎黑客松**
- 参赛形态：完整可运行项目（本机端 + 可选云端 + 手机端）
- 在线演示：<https://norma.fanyiwww.com>（**仅演示，不开放注册**）
- 演示数据：`tools/demo-shots.mjs` 生成，全部虚构

## 致谢

- 天气：Open-Meteo、BigDataCloud、Photon
- 日历：CalDAV 协议 / Radicale（可选）
- 模型：DeepSeek 及所有 OpenAI 兼容服务
- 微信读取：wechatauto-replica（PyPI）

## 许可

本仓库用于知乎黑客松展示与评审。未附带开源许可证时，默认保留所有权利；
如需在比赛之外复用，请先联系作者。
