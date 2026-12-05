# dsh-memory-doctor

给在 DSH 里长期依赖跨会话记忆的人用：它每轮把 `MEMORY.md` / `USER.md` 注入 system prompt，并对这两份明文记忆做用量体检、瘦身归档、四层压缩、哈希链审计和记忆包迁移。数据全部留在本机 `~/.mnemon/`，运行时只用 Node 内置模块，不联网。

## 这是什么

它是一个同时带服务端和客户端的 DSH 插件，入口形态以 `package.json` 的 `main`、`exports`、`dsh` 字段和代码为准：

| 形态 | 位置 | 说明 |
|---|---|---|
| 热记忆注入 | `lib/index.js` 的 `apply(ctx)` | 经 `ctx.inject(['systemPrompt'], …)` 注册段落 `dsh-memory-doctor:hot-memory`，每轮带上 `MEMORY.md`、`USER.md` 和一段「记忆维护协议」 |
| 工具 | `lib/index.js` | `memory`、`work_item`，经 `@deepseek-ai/dsh-tools` 的 `defineTool` 注册 |
| 命令 | `lib/index.js` | `/memory`，返回纯文本体检摘要 |
| 面板 | `lib/client.js`（`dsh.client.platform` 为 `web`） | 侧栏「深鲸记忆」图标加主面板，页签：概览 / 工作项 / 运行时记忆 / 文档 / 记忆包 / 归档 / 审计 / 设置 |
| 回复按钮 | `lib/client.js` | 槽位 `conversation.chat.assistant-actions`，按钮「将这条回复存入记忆」 |
| 命令行 | `scripts/cli.mjs` | 没有 `bin` 字段，用 `node` 运行 |

```mermaid
flowchart LR
  cli["scripts/cli.mjs"] --> index["lib/index.js"]
  cli --> digest["lib/digest.js"]
  client["lib/client.js"] -->|"HTTP /dsh-memory-doctor/api"| index
  index --> compress["lib/compress.js"]
  index --> audit["lib/audit.js"]
  index --> knowledge["lib/knowledge.js"]
  index --> works["lib/works.js"]
```

适合：记忆文件接近上限、重复条目变多、要换机或共享记忆、想核对某条记忆是哪次会话写的。不适合：需要云端同步或向量检索，本插件不联网，`memory action=search` 走字面匹配加三元组包含相似度。

## 安装

前提：Node `>=18`，DSH `>=0.1.0-rc.6 <0.3.0`（`engines`）；注册工具需要 peer dependency `@deepseek-ai/dsh-tools`。

```bash
dsh plugin --profile web add dsh-memory-doctor
```

- 包内 `cordis.patch.yml`（`dsh.bundle.patch`）把 `dsh-memory-doctor` 插到当前 profile。
- 装好后侧栏出现「深鲸记忆」图标，命令 `/memory` 可用。
- 开发机可用 `bash scripts/install-local.sh`，把当前 `lib/` 和 `package.json` 装到随包载荷与用户插件目录，两处各留 `.bak-<时间>` 备份。

## 快速开始

在对话里输入 `/memory`，会得到下面这种格式的文本，首行是记忆根路径：

```text
深鲸记忆体检 · ~/.mnemon
  MEMORY.md: 1830/10240 字节（18%，6 条）
  USER.md: 260/4096 字节（6%，2 条）
  标记：无
  → 状态健康：没有明显膨胀或重复
```

想让模型记住一条结论，直接对它说：

```text
用 memory 工具把「部署前先比对线上文件」追加到 MEMORY.md
```

工具返回 `已追加 1 条（现 7 条，2010/10240 字节）`；写入前自动备份到 `archived/`，内容相同则返回 `已存在相同条目，跳过（去重）`。

不开面板时，在仓库或插件安装目录下运行：

```bash
node scripts/cli.mjs check
node scripts/cli.mjs pack export
```

`check` 先打印每个文件的用量与条目数，再输出 `结论：` 和可执行建议；`pack export` 在 `~/.mnemon/记忆包-<日期>-<标识>/` 生成带 `MANIFEST.json` 的记忆包。

## 配置

| 名称 | 类型 | 默认值 | 作用 |
|---|---|---|---|
| `MEMORY_DOCTOR_HOME` | 环境变量 | `~/.mnemon` | 记忆根目录；`runtime/` 下是 `MEMORY.md`、`USER.md`、`memories.json`、`archived/` |
| `MEMORY_DOCTOR_LAYERS` | 环境变量 | `~/.mnemon/layers` | 自持层目录（`knowledge.md`），放在宿主运行时目录之外，不进注入 |
| `MEMORY_DOCTOR_INJECT` | 环境变量 | 未设置 | 只认 `0` 和 `1`：`0` 关闭每轮注入，`1` 开启，优先于 `doctor.json` |
| `MEMORY_DOCTOR_AUTO_COMPACT` | 环境变量 | 未设置 | `off` / `manual` / `0` / `false` / `no` 为手动，`auto` / `on` / `1` / `true` / `yes` 为自动 |
| `MD_DEBUG` | 环境变量 | 未设置 | 设置后，压缩归档写入自持层出错时打印 `[sink-err]` |
| `inject` | `doctor.json` 字段，布尔 | `true` | 每轮注入开关；面板「设置」里的开关和概览的「切回对方」都写这里 |
| `自动压缩` | `doctor.json` 字段，`auto` 或 `manual` | `auto` | `manual` 时到 80% 只提醒、不自动压 |
| `忽略` | `doctor.json` 字段，字符串数组 | `[]` | 不再参与体检标记的条目指纹，「忽略」按钮写入，「全部恢复」清掉 |

`doctor.json` 在记忆根下，由 `写配置()` 合并写入，写法如下：

```json
{
  "inject": true,
  "自动压缩": "manual",
  "忽略": []
}
```

导出函数和命令行可调的参数：

| 名称 | 出现在 | 默认值 | 作用 |
|---|---|---|---|
| `预算` | `热记忆文本({ 预算 })` | `6000` | 注入正文占用的字符数上限，超出截断并提示归档 |
| `目标百分比` | `体检({ 目标百分比 })`、`check --目标=0.7` | `0.7` | 「再归档几条即可达标」的目标线 |
| `近重复阈值` | `体检({ 近重复阈值 })` | `0.9` | 近重复门槛；较短一方不足 30 字时按 0.95 |
| `阈值` / `摘要阈值` / `落盘线` | `自动压缩({ … })` | `0.8` / `0.9` / `4000` | 压缩触发线、L4 摘要线、L2 落盘字节数 |
| `摘要器` | `自动压缩({ 摘要器 })` | `null` | 传入函数才会跑 L4，插件自身不发 LLM 请求 |

文件上限（`MEMORY.md` 10240 字节、`USER.md` 4096 字节）和常驻预算 8192 字节（两文件合计）是代码常量，没有对应配置项。

## 它能做什么

### 工具 `memory`

| action | 作用 | 关键参数 |
|---|---|---|
| `read` / `stats` | 返回两个文件的用量、标记与建议 | `target` |
| `append` | 追加一条：自动去重、写前备份、到 80% 按模式压缩、超上限拒绝 | `content`、`target` |
| `replace` | 按 `old_text` 定位到单条后替换 | `old_text`、`content` |
| `remove` | 按 `old_text` 归档一条到 `archived/`，不删除 | `old_text` |
| `search` | 搜 `MEMORY.md`、`USER.md` 和自持层，每条带命中方式（直接命中 / 精确符号 / 字面命中 / 联想命中）和理由 | `query` |
| `compact` | 跑四层压缩；`dry_run=true` 只预览；`undo=true` 撤销上一次压缩，要带 `confirm=true` | `dry_run`、`undo`、`confirm` |
| `audit` | 看账本概要与近 8 条记录；带 `old_text` / `content` / `query` 时查单条来龙去脉 | |
| `deep` | 把细节写进自持层 `layers/knowledge.md`，不碰 `MEMORY.md`；此时 `old_text` 当标题 | `content`、`old_text` |
| `sink` | 把长条目下沉到自持层，原位留 `〔按需 指纹〕摘要…` 索引行；`undo=true` 撤回 | `old_text`、`undo`、`confirm` |

`target` 取 `memory`（默认）或 `user`。

### 工具 `work_item`

| action | 作用 |
|---|---|
| `create` | 新建工作项；`mode=observe` 只记录不动手，`auto` 可动手 |
| `list` | 按阶段 / 模式列出，`limit` 默认 20 |
| `update` | 改标题、范围、授权依据、计划动作、链接 |
| `claim` | 指定执行者；待开工的顺带进入 `working` |
| `move` | 换阶段，非法迁移被拒 |
| `confirm` | 人工确认「观察 → 执行」 |
| `close` | 结项（`done` / `stopped` / `failed`）；`lesson` 自动追加到 `MEMORY.md` |

阶段取值 `open` / `working` / `awaiting-person` / `awaiting-review` / `done` / `stopped` / `failed`，存在 `~/.mnemon/work-items.json`。

### 四层压缩

| 层 | 触发条件 | 做什么 | 怎么恢复 |
|---|---|---|---|
| L1 无损折叠 | 条目内有连续重复行 ≥3 且确实省字节 | 折成一行 `⟦dsh-fold-N-<指纹>⟧` 标记 | `逆变换.json` 的 L1 记录加 `还原折叠()` |
| L2 落盘 | 单条 > 4000 字节 | 全文存 `落盘/条目-N.md`，正文留头 480 字节、尾 160 字节、路径和 SHA256 | 读落盘文件；`校验压缩()` 核对 SHA256 |
| L3 软压力 | 70% 只提醒，80% 起驱逐 | 按优先级移出：临时/进度类 → 已落盘/已归档指针 → 超长条目压成首句（至少留 3 条） | `归档条目.md` 和存档里的压缩前全量 |
| L4 LLM 摘要 | 前三层后仍 ≥90% 且调用方传了 `摘要器` | 摘要上限为上限的 15%，末尾 1 条保留原文 | `摘要前-MEMORY.md` |

每次触发都在 `~/.mnemon/runtime/archived/自动压缩-<时间>/` 留下压缩前全量、`memories.json`、`谱系.json`、`逆变换.json`、`层快照/0-原始.md` 到 `4-摘要.md` 和 `压缩报告.md` / `.json`（前后对比、各层条数、5 组抽样对照）。预览（`dry_run=true`、`compress preview`）不建存档、不写文件、不记账；撤销（`undo=true`、`compress undo --yes`）回滚上一次还没撤销的压缩，并写 `撤销.json`。

### 审计账本

`append`、`replace`、`remove`、`compact`、`undo-compact`、`sink`、`unsink`、`deep-write` 各记一条到 `~/.mnemon/runtime/archived/审计.jsonl`，字段含条目指纹（规范化后 SHA256 前 16 位）、前后 SHA256、字节数、会话 id、依据、备注。记录靠 `prev` 和 `hash` 串成哈希链，改一行或删一行都会断链，`校验链()` 会指出断点；单卷 800 条滚存为 `审计-0001.jsonl`，链跨卷继续。账本只存元数据，不存正文。

### 体检与瘦身

- 标记：`重复`、`近重复`、`低信息量`（不到 40 字节）、`可归档(临时/进度类)`（开头 40 字内含临时/进度词）、`含相对时间词`。
- 顶部结论按「目标 70% × 上限」算缺口，形如 `再归档 K 条（约 X 字节）即可把 MEMORY.md 降到 N%`；已到 80% 时改为建议立刻归档。
- 具体建议类型：`合并`、`跨文件相似`、`临时/进度`、`低信息量`、`膨胀`（仅体积偏大，不代表内容该删），每条带「文件 #序号」和理由。
- 瘦身：按序号归档，先存 `.bak` 备份再写 `.归档.md`，可在「归档」页恢复，恢复前另存 `.恢复前.bak`；同类备份只留 20 份。
- 清理预案写到 `~/.mnemon/清理预案/清理预案-<时间>.md`，只列待核对项，不执行。
- 瘦身候选按字节降序列出前 5 条不小于 200 字节的条目和预计可省字节，只给建议。

### 记忆包

- 导出 `~/.mnemon/记忆包-<日期>-<标识>/`：`MEMORY.md`、`USER.md`、`memories.json`、`archived/` 全量、`doctor.json`、`documents/`，加 `MANIFEST.json`（每文件 sha256、字节、条目数）。自持层 `layers/` 不在导出范围内。
- 导入先逐文件校验，不一致零写入；默认 dry-run，确认后落盘并先把现有记忆整份备份到 `archived/导入前备份-<时间>`；同名不同内容另存为 `.导入-<时间>`。

### 会话提炼 digest

`node scripts/cli.mjs digest` 读 `~/.dsh/sessions` 下的会话日志，产出「会话提炼草稿」：主题分布、反复提到的路径与包名、问过 2 次以上的问题、未完成待办、`[候选]` 记忆条目。只读、不写记忆、不调用模型，宿主注入的运行时样板会被剔除。

### 面板页签

| 页签 | 内容 |
|---|---|
| 概览 | 系统状态、存储域、记忆来源与共存提示、与上次体检对比、用量（每 2 秒采样的实时曲线，滚动 3 分钟；历次体检快照，保留 30 条） |
| 工作项 | 新建、认领、开始、待评审、继续、重试、结项、停止 |
| 运行时记忆 | 条目列表与详情，筛选 全部 / 工作记忆 / 用户画像 / 可归档 / 重复，勾选归档、忽略 |
| 文档 | 只读浏览 `~/.mnemon/documents/` 下的 `.md` |
| 记忆包 | 导出、校验并预览、确认导入（会先备份） |
| 归档 | 压缩核对卡、备份与归档文件列表、恢复 |
| 审计 | 哈希链状态、预览压缩、撤销上次压缩、切换压缩模式 |
| 设置 | 热记忆注入开关、存储路径、已忽略条目、导出诊断报告到 `~/.mnemon/报告/诊断-<日期>.md` |

### 命令行

```bash
node scripts/cli.mjs check --目标=0.7
node scripts/cli.mjs plan
node scripts/cli.mjs pack export
node scripts/cli.mjs pack verify <包目录>
node scripts/cli.mjs pack import <包目录> --apply
node scripts/cli.mjs report --last
node scripts/cli.mjs compress preview --file=USER.md
node scripts/cli.mjs compress undo --yes
node scripts/cli.mjs compress manual
node scripts/cli.mjs deep add <内容>
node scripts/cli.mjs deep search <关键词>
node scripts/cli.mjs sink <条目片段>
node scripts/cli.mjs audit <关键词>
node scripts/cli.mjs digest --workspace <关键词> --limit 50 --since 2026-10-01 --out 草稿.md
```

## 常见问题

**装好了，怎么确认热记忆注入已生效？**
默认开启。看「概览 → 系统状态 → 记忆引擎」卡片：显示「已接管注入」即生效；「未注入（只做体检）」表示被 `MEMORY_DOCTOR_INJECT=0` 或 `doctor.json` 的 `"inject": false` 关掉了，可在「设置」页切换。两个记忆文件都没有内容时注入文本为空，不占预算。

**追加记忆时报「会超上限」怎么办？**
`MEMORY.md` 上限 10240 字节、`USER.md` 4096 字节。先在「运行时记忆」归档旧条目，或让模型执行 `memory action=compact`，也可以把这条写短一点。

**不想到 80% 就被自动压缩，怎么拦截？**
`doctor.json` 写 `{ "自动压缩": "manual" }`，或设 `MEMORY_DOCTOR_AUTO_COMPACT=off`，面板「审计」页也有「切成手动（拦截）」按钮。之后写入仍成功，只是附带「手动模式已拦截：本次未压缩」。先 `memory action=compact dry_run=true` 预览，确认后再跑不带 `dry_run` 的 `compact`；压完不满意用 `compact undo=true confirm=true` 撤销，撤销过的存档不会再次被撤销。

**`memory action=sink` 返回「宿主层只读」？**
`~/.mnemon/runtime/memories.json` 存在即表示宿主托管这份记忆，宿主会从它重新物化 `MEMORY.md`，原地下沉会被写回，所以插件直接拒绝。改用 `memory action=deep` 把细节写进自持层 `~/.mnemon/layers/knowledge.md`，不进每轮注入，`search` 仍能查到；已有长条目按体检的「瘦身候选」在宿主侧改写。条目太短也会被拒，提示「省不下来」。

**记忆包导入为什么没有写入？**
导入默认 dry-run，只打印预览；核对后加 `--apply`，或在面板点「确认导入（会先备份）」。`MANIFEST.json` 校验不通过时零写入，报「记忆包校验未通过，未做任何写入」；缺清单时报「不是有效的记忆包（缺 MANIFEST.json / manifest.json）」。

**digest 草稿里写着「内容可能不全」？**
会话日志是 zstd 多帧追加流，机器上没有 `zstd` 命令时只能解出开头一帧。默认读 `~/.dsh/sessions`，可用 `--root` 换目录，`--workspace`、`--since`、`--limit` 缩小范围。

**侧栏没有「深鲸记忆」，或面板提示「部分功能暂不可用」？**
客户端加载出错会降级成空插件，并在控制台打印 `[深鲸记忆] 客户层加载失败，已降级为空插件（不影响界面）`；宿主没有 `slots` 服务时打印 `[深鲸记忆] 宿主没有 slots 服务，已跳过面板注册（界面不受影响）`。面板某个接口失败只让该区块降级，其余页签照常。改过面板后可运行 `npm run preflight` 模拟宿主加载、激活、渲染。

**`memory` 工具没有出现？**
工具依赖 `@deepseek-ai/dsh-tools` 的 `defineTool`；宿主没有 `tools` 服务或该包时静默跳过，面板和体检不受影响。

## 许可

MIT（`package.json` 的 `license` 字段；`LICENSE` 的版权方为温州深鲸智能科技有限公司）。
