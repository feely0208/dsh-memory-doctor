// 深鲸记忆体检（dsh-memory-doctor）
// ------------------------------------------------------------------
// 定位：**不重造记忆引擎**，而是在「明文记忆」这套已经好用的底座上，补它没做的三件事：
//   ① 体检：膨胀 / 重复 / 低信息量 / 该归档的条目，一次说清
//   ② 瘦身：按建议归档（先备份、可回滚，绝不删）
//   ③ 记忆包：导出/导入（换机、团队共享、留档）
//
// 底座路径（默认）：~/.mnemon/runtime/{MEMORY.md,USER.md,memories.json,archived/}
// 全部本地明文，不联网、不上传。零依赖（只用 node 内置）。
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, copyFileSync, renameSync, unlinkSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as 压缩 from './compress.js';
import * as 审计 from './audit.js';
import * as 知识 from './knowledge.js';
import {
  阶段们, 阶段中文, 模式中文, 允许迁移,
  注入记忆写入器, 建工作项, 更新工作项, 移阶段, 确认工作项, 结项工作项, 认领工作项,
  列工作项, 统计工作项, 找工作项, 读工作项, 工作项路径,
} from './works.js';
// 工作项模块只负责「现在」，结项时的教训回写到记忆模块（单向依赖，靠注入避免循环 import）
注入记忆写入器((参) => 写记忆(参));
export {
  阶段们, 阶段中文, 模式中文, 允许迁移,
  建工作项, 更新工作项, 移阶段, 确认工作项, 结项工作项, 认领工作项, 列工作项, 统计工作项, 找工作项, 读工作项,
};
export { 折叠重复行, 还原折叠, 落盘超大, 校验落盘, 软压力量级, 摘要预算, 截断到预算 } from './compress.js';
export { 条目指纹, 校验链, 找记录, 账本概要 } from './audit.js';

const ROUTE = '/dsh-memory-doctor';
const 包根 = join(dirname(fileURLToPath(import.meta.url)), '..');

// 记忆上限（与运行时记忆协议一致）
export const 上限 = { 'MEMORY.md': 10240, 'USER.md': 4096 };

export function 记忆家() {
  return process.env.MEMORY_DOCTOR_HOME || join(homedir(), '.mnemon');
}
export function 运行时目录() {
  return join(记忆家(), 'runtime');
}

/** 读一个记忆文件（不存在则空） */
export function 读文件(名) {
  const p = join(运行时目录(), 名);
  if (!existsSync(p)) return '';
  return readFileSync(p, 'utf8');
}

/** 按独立的 § 行拆条目（运行时记忆格式） */
export function 拆条目(文本) {
  const 行 = 文本.split('\n');
  const 条目 = [];
  let 当前 = [];
  const 收 = () => {
    const t = 当前.join('\n').trim();
    if (t) 条目.push(t);
    当前 = [];
  };
  for (const l of 行) {
    if (l.trim() === '§') { 收(); continue; }
    当前.push(l);
  }
  收();
  return 条目;
}

const 字节 = (s) => Buffer.byteLength(s, 'utf8');
const 归一 = (s) => s.toLowerCase().replace(/[\s\u3000，。、；：！？,.;:!?（）()【】\[\]"'“”‘’·|—\-_/\\]/g, '');

/** 近重复相似度：字符三元组「包含关系」（交集 ÷ 较短一方），短规则不会被长段落稀释 */
function 相似(a, b) {
  return 压缩.包含相似度(压缩.三元组集(a), 压缩.三元组集(b));
}

// 归档词：只标“真·临时/进度”语义。⚠️ “一次性”曾在「掘金/知乎一次性占位」上误报，已移除。
const 归档词 = /(临时|暂存|进度|今天|昨天|刚才|正在|TODO|待办|下一步|回头|稍后)/i;
// 只看开头 40 字："…归档临时/阶段性条目…" 这种规则说明不该被当成临时条目（2026-10-26 误报）
const 是临时条目 = (t) => 归档词.test(String(t || '').slice(0, 40));

/**
 * 缺口计划：按「目标百分比 × 上限」算还差多少，再按字节降序取最少条目覆盖缺口。
 * 纯函数，面板与 CLI 共用；K 就是「再归档几条就够了」的那个数。
 */
export function 缺口计划({ 用量 = 0, 上限 = 1, 目标 = 压缩.软压力线.提醒, 候选们 = [] } = {}) {
  const 比 = Number(目标);
  const 目标比例 = Number.isFinite(比) && 比 > 0 && 比 < 1 ? 比 : 压缩.软压力线.提醒;
  const 目标字节 = Math.floor(上限 * 目标比例);
  const 缺口字节 = Math.max(0, 用量 - 目标字节);
  const 排序 = (候选们 || [])
    .map((x) => ({ ...x, 字节: Math.max(0, Number(x && x.字节) || 0) }))
    .filter((x) => x.字节 > 0)
    .sort((a, b) => b.字节 - a.字节);
  let K = 0, 合计 = 0;
  if (缺口字节 > 0) {
    for (const c of 排序) {
      if (合计 >= 缺口字节) break;
      K++; 合计 += c.字节;
    }
  }
  const 归档后字节 = Math.max(0, 用量 - 合计);
  return {
    达标: 缺口字节 === 0,
    目标百分比: Math.round(目标比例 * 100),
    目标字节, 缺口字节,
    K, 合计字节: 合计,
    足够: 缺口字节 === 0 || 合计 >= 缺口字节,
    用量, 上限,
    归档后字节, 归档后百分比: 上限 > 0 ? Math.round((归档后字节 / 上限) * 100) : 0,
    条目: 排序.slice(0, K),
  };
}

/** 体检：对 MEMORY.md / USER.md 各做一遍 */
export function 体检(选项 = {}) {
  const 近重复阈值 = 选项.近重复阈值 ?? 0.9;
  const 目标百分比 = Number.isFinite(Number(选项.目标百分比))
    && Number(选项.目标百分比) > 0 && Number(选项.目标百分比) < 1
    ? Number(选项.目标百分比) : 压缩.软压力线.提醒;
  const 忽略 = new Set(读忽略());
  const 结果 = { 家目录: 记忆家(), 文件: {}, 条目: [], 建议: [], 摘要: {} };

  for (const 名 of ['MEMORY.md', 'USER.md']) {
    const 文本 = 读文件(名);
    const 条目们 = 拆条目(文本);
    const 大小 = 字节(文本);
    const 限 = 上限[名];
    const 档 = {
      大小, 上限: 限, 余量: 限 - 大小, 百分比: Math.round((大小 / 限) * 100),
      条目数: 条目们.length, 最长条目字节: 条目们.reduce((m, t) => Math.max(m, 字节(t)), 0),
    };
    结果.文件[名] = 档;

    条目们.forEach((t, i) => {
      const e = {
        文件: 名, 序号: i + 1, 字节: 字节(t),
        摘要: t.replace(/\s+/g, ' ').slice(0, 60),
        全文: t,
        指纹: 条目指纹值(名, t),
        标记: [],
      };
      // 用户点过「忽略」的条目不再参与标记/建议（0.5.8）
      if (忽略.has(e.指纹)) { e.已忽略 = true; 结果.条目.push(e); return; }
      if (字节(t) < 40) e.标记.push('低信息量');
      if (是临时条目(t)) e.标记.push('可归档(临时/进度类)');
      结果.条目.push(e);
    });
  }

  // 重复 / 近重复（同一文件内 + 跨文件）
  const 全部 = 结果.条目.map((e, idx) => ({ e, idx, 归一: 归一((e.文件 === 'MEMORY.md' ? 读文件('MEMORY.md') : 读文件('USER.md'))) }));
  // 为省比较成本：用每条自己的文本重算
  const 文本们 = [];
  for (const e of 结果.条目) {
    const 源 = e.文件 === 'MEMORY.md' ? 读文件('MEMORY.md') : 读文件('USER.md');
    const 条 = 拆条目(源)[e.序号 - 1] || '';
    文本们.push({ e, 原文: 条, 归: 归一(条) });
  }
  const 标记重复 = (i, 类) => { if (!文本们[i].e.标记.includes(类)) 文本们[i].e.标记.push(类); };
  // 记下「哪两条、像到什么程度」，后面给可核对的合并建议（只报结论等于没做）
  const 重复对 = [];
  for (let i = 0; i < 文本们.length; i++) {
    for (let j = i + 1; j < 文本们.length; j++) {
      // 被忽略的条目不参与重复比对（否则忽略一条，另一条仍被标重复）
      if (文本们[i].e.已忽略 || 文本们[j].e.已忽略) continue;
      if (文本们[i].归 && 文本们[i].归 === 文本们[j].归) {
        标记重复(i, '重复'); 标记重复(j, '重复');
        重复对.push({ 类型: '重复', 相似度: 1, a: 文本们[i].e, b: 文本们[j].e, 原文A: 文本们[i].原文, 原文B: 文本们[j].原文 });
        continue;
      }
      // 短规则（14 字起）也能被长段落包含：短的一方门槛更高（0.95），防通用短句误报
      const 短长 = Math.min(文本们[i].归.length, 文本们[j].归.length);
      if (短长 >= 14) {
        const 分 = 相似(文本们[i].归, 文本们[j].归);
        if (分 >= (短长 < 30 ? Math.max(近重复阈值, 0.95) : 近重复阈值)) {
          标记重复(i, '近重复'); 标记重复(j, '近重复');
          重复对.push({ 类型: '近重复', 相似度: Math.round(分 * 100) / 100, 判据: '包含相似度（交集÷较短方）', a: 文本们[i].e, b: 文本们[j].e, 原文A: 文本们[i].原文, 原文B: 文本们[j].原文 });
        }
      }
    }
  }

  // 0.6.8：合并建议去冗余（MMR 思路）
  // 同一个簇里 4 条相似会产出 4 条建议，用户看到的就是「一堆重复的重复」。
  // 这里先把重复对按「相似度 × 信息差」排序，再贪心挑互不重叠的边：
  //   · 一条只出现在一条建议里（不重复提同一条）
  //   · 平行边（A~B、A~C）合并成「保留最全的一条，归档其余」
  // 这不是把建议变少，而是把「同一件事」只说一遍。
  const 去冗余 = ((对们) => {
    const 排序 = [...对们].map((p) => {
      const 长A = 字节(p.原文A), 长B = 字节(p.原文B);
      const 信息差 = Math.abs(长A - 长B) / Math.max(1, Math.max(长A, 长B)); // 越接近 0 越像「真重复」
      return { ...p, 价值: (p.相似度 || 0) * 0.7 + (1 - 信息差) * 0.3 };
    }).sort((a, b) => b.价值 - a.价值);
    const 已用 = new Set();
    const 出 = [];
    for (const p of 排序) {
      const ka = `${p.a.文件}#${p.a.序号}`, kb = `${p.b.文件}#${p.b.序号}`;
      if (已用.has(ka) || 已用.has(kb)) continue;
      已用.add(ka); 已用.add(kb);
      出.push(p);
    }
    return 出;
  })(重复对);
  // 被折叠掉的建议仍然可见（改了哪几条、为什么没单列），不让用户以为漏查了
  const 折叠数 = 重复对.length - 去冗余.length;

  // 汇总
  const 标记计数 = {};
  for (const e of 结果.条目) for (const m of e.标记) 标记计数[m] = (标记计数[m] || 0) + 1;
  // 0.6.9：常驻层预算（MEMORY + USER 合计）与「相对时间词」标记
  const 常驻用量 = 结果.文件['MEMORY.md'].大小 + 结果.文件['USER.md'].大小;
  const 预算 = 知识.预算判定(常驻用量);
  结果.常驻 = { 用量: 常驻用量, 预算: 知识.常驻预算, 百分比: 预算.百分比, 级别: 预算.级别, 说明: 预算.说明 };
  // 按需层概况（面板卡片用）：条数、字节、最近 5 条
  const 按需条 = 析知识();
  结果.按需 = {
    条数: 按需条.length,
    字节: 字节(读按需记忆()),
    最近: 按需条.slice(-5).reverse().map((x) => ({ 指纹: x.指纹, 摘要: x.正文.replace(/\s+/g, ' ').slice(0, 50) })),
    路径: 知识路径(),
  };
  for (const e of 结果.条目) {
    if (知识.含相对时间词(e.全文)) e.标记.push('含相对时间词');
  }
  结果.摘要 = {
    总条目: 结果.条目.length,
    标记计数,
    MEMORY百分比: 结果.文件['MEMORY.md'].百分比,
    USER百分比: 结果.文件['USER.md'].百分比,
  };
  // 建议分级（0.5.8）：只有「真需要动作」进 警告（面板才弹黄条），其余进 提示（体检页里看）
  const 警告 = [];
  const 提示 = [];
  for (const 名 of ['MEMORY.md', 'USER.md']) {
    const 档 = 结果.文件[名];
    const 压力 = 压缩.软压力量级(档.大小, 档.上限);
    if (档.百分比 > 100) 警告.push(`${名} 已超上限（${档.百分比}%）→ 写入会被拒绝，需要先归档/压缩`);
    else if (压力.级别 === '驱逐') 提示.push(`${名} ${压力.提示}；写入前会自动跑四层压缩（原文与逆变换进 archived/，可回滚）`);
    else if (压力.级别 === '提醒') 提示.push(`${名} ${压力.提示}`);
  }
  if (标记计数['重复']) 警告.push(`发现完全重复 ${标记计数['重复']} 条 → 建议合并`);
  if (标记计数['近重复']) 提示.push(`近重复 ${标记计数['近重复']} 条 → 可考虑合并`);
  if (标记计数['低信息量']) 提示.push(`低信息量 ${标记计数['低信息量']} 条（<40 字节）→ 可合并或删`);
  if (标记计数['可归档(临时/进度类)']) 提示.push(`临时/进度类 ${标记计数['可归档(临时/进度类)']} 条 → 可归档到 archived/`);
  if (标记计数['含相对时间词']) 提示.push(`常驻层 ${标记计数['含相对时间词']} 条带「今天/昨天/刚才」这类相对时间词 → 这类内容下周就过期，且每轮都占 token；建议改写或下沉（memory action=sink）`);
  if (预算.级别 !== 'ok') {
    提示.push(预算.说明 + (宿主托管()
      ? '（宿主层只读：新细节用 memory action=deep 写自持层；已有条目要在宿主侧自己改写）'
      : '（下沉命令：memory action=sink old_text=…）'));
  }
  // 0.6.10 瘦身候选：只给建议，不动宿主（宿主会重新物化，原地下沉无效）
  结果.瘦身候选 = 结果.条目
    .filter((e) => e.字节 >= 200)
    .sort((a, b) => b.字节 - a.字节)
    .slice(0, 5)
    .map((e) => ({
      文件: e.文件, 序号: e.序号, 字节: e.字节, 指纹: e.指纹,
      摘要: e.摘要,
      预计省下: Math.max(0, e.字节 - 110),
      做法: '在宿主侧改写为一行结论，细节用 memory action=deep 存自持层',
    }));
  if (结果.瘦身候选.length) 提示.push(`瘦身候选 ${结果.瘦身候选.length} 条（最长的 ${结果.瘦身候选[0].字节} 字节，改写约可省 ${结果.瘦身候选[0].预计省下} 字节；明细见体检的 瘦身候选）`);
  结果.警告 = 警告;
  结果.提示 = 提示;
  结果.合并建议折叠 = 折叠数;
  结果.建议 = 警告.length || 提示.length ? [...警告, ...提示] : ['状态健康：没有明显膨胀或重复'];

  // ── 可执行建议：每条都定位到具体条目，并说明「为什么」 ──────────────────
  // 目标：用户照着就能改，不需要再回头问「到底删哪句」。
  const 具体建议 = [];
  const 已建议 = new Set();
  const 开头 = (t, n = 20) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const 草案 = (t, n = 400) => {
    const s = String(t || '').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  };

  for (const p of 去冗余) {
    const 同文件 = p.a.文件 === p.b.文件;
    if (!同文件) {
      const a = p.a, b = p.b;
      具体建议.push({
        类型: '跨文件相似', 动作: '核对', 文件: a.文件, 序号: a.序号, 配对: { 文件: b.文件, 序号: b.序号 },
        摘要: 开头(a.全文, 30), 摘要30: 开头(a.全文, 30), 可腾出字节: 0,
        文本: `${a.文件} #${a.序号}「${开头(a.全文)}…」与 ${b.文件} #${b.序号}「${开头(b.全文)}…」相似度 ${Math.round(p.相似度 * 100)}% → 跨文件不自动合并，确认哪条更准后手动处理`,
        理由: `与 ${b.文件} #${b.序号} 相似 ${Math.round(p.相似度 * 100)}%（${p.判据 || '完全相同'}），但跨文件用途不同，需你确认保留哪条`,
      });
      continue;
    }
    // 保留信息更全的一条（近重复）或靠前的一条（完全相同），另一条建议归档
    const 保留 = p.类型 === '重复' ? (p.a.序号 <= p.b.序号 ? p.a : p.b) : (字节(p.原文A) >= 字节(p.原文B) ? p.a : p.b);
    const 归档 = 保留 === p.a ? p.b : p.a;
    const 保留原文 = 保留 === p.a ? p.原文A : p.原文B;
    const 草 = 草案(保留原文);
    const 键 = `${归档.文件}#${归档.序号}`;
    if (已建议.has(键)) continue;
    已建议.add(键);
    具体建议.push({
      类型: '合并', 动作: '归档', 文件: 归档.文件, 序号: 归档.序号,
      配对: { 文件: 保留.文件, 序号: 保留.序号 },
      摘要: 开头(归档.全文, 30), 摘要30: 开头(归档.全文, 30), 可腾出字节: 字节(归档.全文) + 3,
      合并草案: 草,
      文本: `${归档.文件} #${归档.序号}「${开头(归档.全文)}…」与 #${保留.序号}「${开头(保留.全文)}…」${p.类型 === '重复' ? '完全相同' : `相似度 ${Math.round(p.相似度 * 100)}%`} → 保留 #${保留.序号}，归档 #${归档.序号}；合并后文案：「${草案(保留原文, 120)}」`,
      理由: p.类型 === '重复'
        ? `与 #${保留.序号} 归一化后逐字相同，可合并`
        : `与 #${保留.序号} 相似 ${Math.round(p.相似度 * 100)}%（${p.判据 || '包含相似度'}：短规则被长段落包含也算重复），可合并`,
    });
  }
  for (const e of 结果.条目) {
    if (e.已忽略) continue;
    const 键 = `${e.文件}#${e.序号}`;
    if (已建议.has(键)) continue;
    if (e.标记.includes('可归档(临时/进度类)')) {
      已建议.add(键);
      具体建议.push({
        类型: '临时/进度', 动作: '归档', 文件: e.文件, 序号: e.序号, 摘要: 开头(e.全文, 30), 摘要30: 开头(e.全文, 30), 可腾出字节: e.字节 + 3,
        文本: `${e.文件} #${e.序号}（${e.字节} 字节，「${开头(e.全文, 30)}」）→ 建议归档：开头含「临时/进度/今天/待办」等过程词，属于过程不是结论`,
        理由: '含临时/进度类词，多为一次性记录',
      });
    } else if (e.标记.includes('低信息量')) {
      已建议.add(键);
      具体建议.push({
        类型: '低信息量', 动作: '归档', 文件: e.文件, 序号: e.序号, 摘要: 开头(e.全文, 30), 摘要30: 开头(e.全文, 30), 可腾出字节: e.字节 + 3,
        文本: `${e.文件} #${e.序号}（${e.字节} 字节，「${开头(e.全文, 30)}」）→ 建议归档：不到 40 字节，单独一条说不出完整事实`,
        理由: '不到 40 字节，单独看记不住具体事实；内容可以并进相邻条目',
      });
    }
  }
  // 膨胀：最占字节的前 5 条 + 归档后腾出多少（换算成占上限的百分比）
  for (const 名 of ['MEMORY.md', 'USER.md']) {
    const 档 = 结果.文件[名];
    if (档.百分比 < 70) continue;
    const 候选 = 结果.条目
      .filter((e) => e.文件 === 名 && !e.已忽略 && !已建议.has(`${e.文件}#${e.序号}`))
      .sort((x, y) => y.字节 - x.字节)
      .slice(0, 5);
    for (const e of 候选) {
      const 键 = `${e.文件}#${e.序号}`;
      已建议.add(键);
      const 后百分比 = Math.round(((档.大小 - e.字节) / 档.上限) * 100);
      const 是临时 = 是临时条目(e.全文);
      具体建议.push({
        类型: '膨胀', 动作: '归档', 文件: e.文件, 序号: e.序号, 摘要: 开头(e.全文, 30), 摘要30: 开头(e.全文, 30), 可腾出字节: e.字节 + 3,
        文本: `${e.文件} #${e.序号}（${开头(e.全文, 30)}）占 ${e.字节} 字节（该文件 ${Math.round((e.字节 / 档.大小) * 100)}%）→ 归档后腾出 ${e.字节} 字节，用量 ${档.百分比}% → ${后百分比}%`,
        理由: 是临时 ? '含临时/进度类词，多为一次性记录' : '仅体积偏大（不代表内容该删）',
        仅体积: !是临时,
      });
    }
  }
  // 排序：真实垃圾（重复/临时/低信息量）在前，纯体积项永远垫底
  const 排序权重 = { 合并: 0, 跨文件相似: 1, '临时/进度': 2, 低信息量: 3, 膨胀: 9 };
  具体建议.sort((a, b) => (排序权重[a.类型] ?? 5) - (排序权重[b.类型] ?? 5));
  结果.具体建议 = 具体建议;
  结果.重复对 = 重复对.map((p) => ({
    类型: p.类型, 相似度: p.相似度,
    a: { 文件: p.a.文件, 序号: p.a.序号, 摘要: 开头(p.a.全文) },
    b: { 文件: p.b.文件, 序号: p.b.序号, 摘要: 开头(p.b.全文) },
  }));

  // 分组：逐条看的（重复/临时/低信息量）与「一张卡」的体积类分开
  const 分组 = { 逐条: 具体建议.filter((x) => x.类型 !== '膨胀'), 体积: {} };
  for (const x of 具体建议) {
    if (x.类型 !== '膨胀') continue;
    const g = (分组.体积[x.文件] = 分组.体积[x.文件] || { 文件: x.文件, 条目: [] });
    g.条目.push(x);
  }

  // 缺口：目标 70%（可配），按字节降序取最少条目即可回到目标以下
  const 文件计划 = {};
  const 未达标 = [];
  const 到驱逐 = [];
  for (const 名 of ['MEMORY.md', 'USER.md']) {
    const 档 = 结果.文件[名];
    const 候选 = 具体建议
      .filter((x) => x.文件 === 名 && x.动作 === '归档')
      .map((x) => ({ 文件: x.文件, 序号: x.序号, 字节: x.可腾出字节 || 0, 摘要: x.摘要30 || x.摘要 }));
    const 计划 = 缺口计划({ 用量: 档.大小, 上限: 档.上限, 目标: 目标百分比, 候选们: 候选 });
    文件计划[名] = 计划;
    if (!计划.达标) 未达标.push(名);
    if (档.百分比 >= Math.round(压缩.软压力线.驱逐 * 100)) 到驱逐.push(名);
    const g = 分组.体积[名];
    if (g) {
      Object.assign(g, {
        当前百分比: 档.百分比, 目标百分比: 计划.目标百分比,
        K: 计划.K, 合计字节: 计划.合计字节, 达标: 计划.达标,
        归档后百分比: 计划.归档后百分比,
        推荐: 计划.条目, 足够: 计划.足够,
      });
    }
  }
  const 百分比句 = `当前 MEMORY ${结果.文件['MEMORY.md'].百分比}% / USER ${结果.文件['USER.md'].百分比}%`;
  let 一句话;
  if (!未达标.length) {
    一句话 = `状态健康：再归档 0 条即可；${百分比句}`;
  } else {
    const 段 = 未达标.map((名) => {
      const p = 文件计划[名];
      const 是驱逐 = 到驱逐.includes(名);
      if (p.K === 0) return `${名} 超出目标但没找到可自动建议的条目，建议手动检查`;
      const 还差 = p.足够 ? '' : `，仍差 ${p.缺口字节 - p.合计字节} 字节需要继续处理`;
      if (是驱逐) return `已到 ${Math.round(压缩.软压力线.驱逐 * 100)}% 驱逐线：建议立刻归档 ${p.K} 条（约 ${p.合计字节} 字节）${p.足够 ? `把 ${名} 降到 ${p.归档后百分比}%` : 还差.replace('，', '，')}`;
      return p.足够
        ? `再归档 ${p.K} 条（约 ${p.合计字节} 字节）即可把 ${名} 降到 ${p.归档后百分比}%，不用全部处理`
        : `先归档 ${p.K} 条（约 ${p.合计字节} 字节）可把 ${名} 降到 ${p.归档后百分比}%${还差}`;
    });
    一句话 = 段.join('；') + (未达标.length === 1 ? `；${百分比句}` : '');
  }
  结果.缺口 = { 目标百分比: Math.round(目标百分比 * 100), 文件: 文件计划, 未达标, 到驱逐, 一句话 };
  结果.分组 = 分组;

  结果.摘要.可执行项 = 具体建议.filter((x) => x.动作 === '归档').length;
  结果.摘要.可腾出字节 = 具体建议.filter((x) => x.动作 === '归档').reduce((s, x) => s + (x.可腾出字节 || 0), 0);
  结果.摘要.需要处理文件 = 未达标.length;
  结果.摘要.已忽略 = 结果.条目.filter((e) => e.已忽略).length;
  return 结果;
}

/**
 * 生成清理预案：写到一个待审文件，不自动删/不自动归档任何东西。
 * 每条都能追溯到「文件 + 条目序号」，并给出建议动作与理由。
 */
export function 生成清理预案({ 文件 } = {}) {
  const r = 体检();
  const 明细 = [];
  const 见 = new Set();
  for (const x of (r.具体建议 || [])) {
    if (x.动作 !== '归档') continue; // 跨文件相似只提示核对，不写进“可执行”清单
    if (文件 && x.文件 !== 文件) continue;
    const 键 = `${x.文件}#${x.序号}`;
    if (见.has(键)) continue;
    见.add(键);
    明细.push({
      文件: x.文件, 序号: x.序号, 类型: x.类型, 摘要: x.摘要,
      理由: x.理由 || '', 合并草案: x.合并草案 || '', 可腾出字节: x.可腾出字节 || 0,
    });
  }
  const 腾出字节 = 明细.reduce((s, x) => s + x.可腾出字节, 0);
  if (!明细.length) {
    return { ok: true, 条目数: 0, 腾出字节: 0, 明细: [], 说明: '体检没有找到需要清理的条目，不需要生成预案' };
  }
  const 目录 = join(记忆家(), '清理预案');
  mkdirSync(目录, { recursive: true });
  const 时间 = new Date().toISOString().replace(/[:.]/g, '-');
  const 路径 = join(目录, `清理预案-${时间}.md`);
  const 行 = [];
  行.push('# 深鲸记忆 · 清理预案（待审）', '');
  行.push(`生成时间：${new Date().toLocaleString()}`);
  行.push(`记忆根：\`${记忆家()}\``);
  行.push('');
  行.push('> 这只是建议，**不会自动删除或归档任何东西**。');
  行.push('> 审阅后到面板「运行时记忆」按序号勾选对应条目 → 点「归档选中」；归档会先备份，可随时恢复。');
  行.push('');
  行.push('## 预计', '');
  行.push(`- 可处理 ${明细.length} 条，腾出约 ${腾出字节} 字节`);
  for (const [名, 档] of Object.entries(r.文件)) {
    const 本文件 = 明细.filter((x) => x.文件 === 名);
    if (!本文件.length) continue;
    const 后 = Math.max(0, 档.大小 - 本文件.reduce((s, x) => s + x.可腾出字节, 0));
    行.push(`- ${名}：${档.百分比}% → ${Math.round((后 / 档.上限) * 100)}%（${档.大小} → ${后} 字节）`);
  }
  行.push('', '## 待办（按文件 + 序号核对）', '');
  for (const x of 明细) {
    行.push(`- [ ] \`${x.文件} #${x.序号}\`（${x.摘要}…）→ **${x.类型 === '合并' ? '合并后归档本条' : '归档'}**`);
    行.push(`  - 为什么：${x.理由}`);
    if (x.合并草案) 行.push(`  - 合并后文案：「${x.合并草案}」`);
  }
  行.push('', '## 怎么核对', '');
  行.push('- 上面每条都带「文件 + 条目序号」，与面板条目上的序号一一对应；先在面板打开原文看一眼再动手。');
  行.push('- 归档不是删除：原文会写进 `archived/`，需要时可从「归档」页恢复。');
  writeFileSync(路径, 行.join('\n') + '\n', 'utf8');
  return {
    ok: true, 路径, 条目数: 明细.length, 腾出字节, 明细,
    说明: `已生成待审预案（${明细.length} 条，预计腾出 ${腾出字节} 字节）；没有自动删除任何东西`,
  };
}

/** 瘦身：把指定条目归档（先备份原文件，绝不删除内容） */
export function 瘦身({ 文件 = 'MEMORY.md', 序号们 = [], 确认 = false } = {}) {
  if (!确认) return { ok: false, 错误: '需要确认：先看清要归档哪几条，再带 确认=true 调用' };
  if (!序号们.length) return { ok: false, 错误: '没有指定要归档的条目' };
  const 原 = 读文件(文件);
  if (!原) return { ok: false, 错误: `文件不存在或为空：${文件}` };
  const 条目们 = 拆条目(原);
  const 选 = [...new Set(序号们.map(Number).filter((n) => n >= 1 && n <= 条目们.length))].sort((a, b) => a - b);
  if (!选.length) return { ok: false, 错误: '序号全部越界' };

  const 归档目录 = join(运行时目录(), 'archived');
  mkdirSync(归档目录, { recursive: true });
  const 时间 = new Date().toISOString().replace(/[:.]/g, '-');
  const 备份 = join(归档目录, `${basename(文件)}.${时间}.bak`);
  copyFileSync(join(运行时目录(), 文件), 备份);

  const 移出 = 选.map((n) => 条目们[n - 1]);
  const 留下 = 条目们.filter((_, i) => !选.includes(i + 1));
  // 归档成一个文件，便于日后翻查
  const 归档文件 = join(归档目录, `${basename(文件)}.${时间}.归档.md`);
  writeFileSync(归档文件, 移出.join('\n§\n'), 'utf8');

  const 新文本 = 留下.length ? 留下.join('\n§\n') + '\n' : '';
  writeFileSync(join(运行时目录(), 文件), 新文本, 'utf8');
  const 库 = 读记忆库();
  if (库) {
    const 移出归 = new Set(移出.map(库归));
    库.entries = 库.entries.filter((e) => !(e.target === 库目标(文件) && 移出归.has(库归(e.content))));
    写记忆库(库);
    投影记忆库(库);
  }

  记一笔历史();
  for (const t of 移出) {
    追加审计(审计.审计体({
      动作: 'remove', 目标: 文件, 条目: 审计.条目指纹(t), 条目摘要: t,
      前sha256: createHash('sha256').update(t).digest('hex').slice(0, 16), 前字节: 字节(t),
      依据: '瘦身归档', 备注: `全文在 archived/${basename(归档文件)}`,
    }));
  }
  return {
    ok: true, 文件, 归档条数: 移出.length,
    之前字节: 字节(原), 之后字节: 字节(新文本), 省下字节: 字节(原) - 字节(新文本),
    备份, 归档文件,
    说明: '原内容已归档（不是删除），可随时从 archived/ 取回；备份也在 archived/',
  };
}

// ── 自动压缩（0.5.7 起；0.5.11 升级为四层管线） ────────────────────────────
// 背景：MEMORY.md 是"整份每轮注入 + 硬上限 10KB"，所以它一定会满。
// 0.5.11 起不再「一刀切归档 + 首句化」，而是四层依次尝试，每层都可恢复：
//   L1 无损折叠（可逆）→ L2 落盘（头尾 + 路径 + SHA256）→ L3 软压力驱逐（70% 只提醒）
//   → L4 到摘要线才 LLM 摘要（预算预留、摘要前全量存档；默认不注入摘要器就跳过）
// 每层单独 try/catch：某层失败只在本层降级，不阻断其余层，也不阻断写入。
// 谱系：archived/自动压缩-<时间>/谱系.json + 逆变换.json + 层快照/（逐层留痕）。

/** 到 80% 触发压缩管线（也是 L3 的驱逐线） */
export const 自动压缩阈值 = 0.8;
/** 到 90% 且前三层压不下来，才考虑 L4 LLM 摘要 */
export const 摘要触发阈值 = 压缩.摘要线;
/** 单条内容超过这个字节数就落盘（L2） */
export const 落盘阈值 = 4000;

const 抽样本 = (s, n = 320) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n) + '…' : t;
};

/**
 * 生成压缩核对报告（只读观测，不改变压缩行为）。
 * 用户最怕「压完丢东西」，所以报告必须给出可自行判断的凭据：
 * 前后量、各层处理条数、抽样对照（原文 vs 处理后）、一行结论。
 */
function 生成压缩报告({ 文件, 限, 前文本, 前字节, 后条目数, 后字节, 层们, 对照, 存档目录, 存档名 }) {
  const 条 = (层, 动作) => 对照.filter((c) => c.层 === 层 && (!动作 || c.动作 === 动作)).length;
  const 层计数 = {
    折叠: 条(压缩.层.折叠),
    落盘: 条(压缩.层.落盘),
    归档: 条(压缩.层.软压力, '归档'),
    首句化: 条(压缩.层.软压力, '压成首句'),
    摘要: 条(压缩.层.摘要),
  };
  const 前条目数 = 拆条目(前文本).length;
  const 百分比 = (b) => (限 > 0 ? Math.round((b / 限) * 100) : 0);
  const 不可逆项 = 对照.filter((c) => c.可恢复 !== true).length;
  let 结论;
  if (层计数.摘要 > 0) 结论 = `有损但可恢复：${层计数.摘要} 条被 LLM 摘要素成摘要，摘要前全文在 ${存档名}/摘要前-${文件}；不可逆项 ${不可逆项} 条`;
  else if (Object.values(层计数).some((n) => n > 0)) 结论 = `信息保留：被处理的每一条原文都能从 archived/${存档名}/ 还原；不可逆项 ${不可逆项} 条`;
  else 结论 = `未改动：四层都没有需要处理的内容；不可逆项 ${不可逆项} 条`;

  // 抽样：先保证每种处理各来一组，再按顺序补到 5 组
  const 抽 = [];
  const 已取类 = new Set();
  for (const c of 对照) {
    const 类 = c.层 + ':' + (c.动作 || '');
    if (已取类.has(类)) continue;
    已取类.add(类);
    抽.push(c);
    if (抽.length >= 5) break;
  }
  for (const c of 对照) {
    if (抽.length >= 5) break;
    if (!抽.includes(c)) 抽.push(c);
  }
  const 抽样 = 抽.map((c) => ({
    层: c.动作 ? `${c.层}（${c.动作}）` : c.层,
    条目: c.条目 ?? null,
    原文: 抽样本(c.原文),
    折叠后: 抽样本(c.折叠后),
    原文字节: 字节(c.原文),
    折叠后字节: 字节(c.折叠后),
    可恢复: c.可恢复 === true,
    理由: c.理由 || '',
    位置: c.路径 || c.存档 || '',
  }));

  const 报告 = {
    格式: 'dsh-memory-doctor/压缩核对',
    版本: 2,
    时间: new Date().toISOString(),
    文件,
    存档: 存档名,
    前: { 条目数: 前条目数, 字节: 前字节, 上限: 限, 百分比: 百分比(前字节) },
    后: { 条目数: 后条目数, 字节: 后字节, 上限: 限, 百分比: 百分比(后字节) },
    层计数,
    层状态: 层们,
    抽样,
    结论,
    不可逆项,
    说明: '抽样是压缩前后原文的直接对照；完整原文与逆变换都在存档目录，可整份回滚。',
  };
  const 行 = [];
  行.push('# 压缩核对报告', '', `- 文件：${文件}`, `- 时间：${报告.时间}`, `- 存档：archived/${存档名}`, '');
  行.push('## 前后对比', '');
  行.push('| | 条目数 | 字节 | 占上限 |');
  行.push('|---|---|---|---|');
  行.push(`| 压缩前 | ${报告.前.条目数} | ${报告.前.字节} | ${报告.前.百分比}% |`);
  行.push(`| 压缩后 | ${报告.后.条目数} | ${报告.后.字节} | ${报告.后.百分比}% |`);
  行.push('', '## 各层做了什么', '');
  行.push(`- L1 无损折叠：${层计数.折叠} 处（可逆）`);
  行.push(`- L2 落盘：${层计数.落盘} 条（SHA256 校验，可恢复）`);
  行.push(`- L3 驱逐归档：${层计数.归档} 条 / 压成首句：${层计数.首句化} 条（原文在存档）`);
  行.push(`- L4 LLM 摘要：${层计数.摘要} 条（摘要前全文在存档）`);
  行.push('', '## 抽样对照（自己判断有没有丢信息）', '');
  if (!抽样.length) 行.push('本次没有条目被处理。');
  for (const [i, s] of 抽样.entries()) {
    行.push(`### ${i + 1}. ${s.层}${s.条目 ? ' · 条目 #' + s.条目 : ''}`, '');
    行.push('原文：', '', '```text', s.原文, '```', '');
    行.push('处理后：', '', '```text', s.折叠后, '```', '');
    行.push(`可恢复：${s.可恢复 ? '是' : '否'}${s.位置 ? ' · 位置：' + s.位置 : ''}`, '');
    if (s.理由) 行.push(`为什么动它：${s.理由}`, '');
  }
  行.push('## 结论', '', 结论, '');
  行.push('完整原文、逐层快照与逆变换都在存档目录。');
  try {
    const md路径 = join(存档目录, '压缩报告.md');
    const json路径 = join(存档目录, '压缩报告.json');
    writeFileSync(md路径, 行.join('\n') + '\n', 'utf8');
    writeFileSync(json路径, JSON.stringify(报告, null, 2) + '\n', 'utf8');
    return { ...报告, 报告路径: md路径, json路径 };
  } catch {
    return { ...报告, 报告路径: '', json路径: '' };
  }
}

/** 压成"首句 + 全文已存档"（L3 驱逐超长条目用，原文整条进 archived/） */
function 压成首句(文本) {  const 上限字节 = 300;
  const 句 = 文本.split(/(?<=[。；！？])/)[0] || 文本;
  let 出 = 句;
  if (字节(出) > 上限字节) {
    const 字 = [...出];
    while (字.length && 字节(字.join('')) > 上限字节 - 24) 字.pop();
    出 = 字.join('') + '…';
  }
  return 出 + '（全文见 archived/自动压缩 存档）';
}

/** 四层压缩管线：到阈值就自己动手，不需要用户点；每层可恢复、失败降级不阻断 */
export function 自动压缩({
  阈值 = 自动压缩阈值,
  文件 = 'MEMORY.md',
  摘要器 = null,
  摘要阈值 = 摘要触发阈值,
  落盘线 = 落盘阈值,
  预览 = false,
  会话 = '',
} = {}) {
  const 限 = 上限[文件];
  const 原 = 读文件(文件);
  const 前字节 = 字节(原);
  const 压力 = 压缩.软压力量级(前字节, 限);
  const 报告 = {
    触发: false, 文件, 阈值, 之前字节: 前字节, 之后字节: 前字节,
    压力, 动作: [], 层: [], 存档: '', 谱系: '', 说明: '', 预览: !!预览,
  };
  if (!原) { 报告.说明 = '文件为空，无需压缩'; return 报告; }
  if (前字节 < 限 * 阈值) {
    报告.说明 = `用量 ${压力.百分比}% 未到 ${Math.round(阈值 * 100)}%，跳过${压力.提示 ? '；' + 压力.提示 : ''}`;
    return 报告;
  }

  报告.触发 = true;
  const 归档目录 = join(运行时目录(), 'archived');
  const 时间 = new Date().toISOString().replace(/[:.]/g, '-');
  const 存档 = 预览 ? join(归档目录, `(预览)自动压缩-${时间}`) : join(归档目录, `自动压缩-${时间}`);
  const 库文件 = 库路径();
  if (!预览) {
    mkdirSync(归档目录, { recursive: true });
    mkdirSync(存档, { recursive: true });
    // L0 全量存档：压缩前 md + memories.json 整份先落一份，任何一层都能从这里整体回滚
    copyFileSync(join(运行时目录(), 文件), join(存档, 文件));
    if (existsSync(库文件)) { try { copyFileSync(库文件, join(存档, 'memories.json')); } catch { /* 存档失败不阻断压缩 */ } }
  }
  报告.存档 = 存档;
  const 存档名 = basename(存档);
  const 显示存档 = `archived/${存档名}`;

  let 留下 = 拆条目(原);
  const 计 = (arr) => arr.reduce((s, t) => s + 字节(t) + 3, 0);
  const 当前文本 = () => (留下.length ? 留下.join('\n§\n') + '\n' : '');
  const 快照目录 = join(存档, '层快照');
  const 写快照 = (序, 名) => {
    if (预览) return;
    try {
      mkdirSync(快照目录, { recursive: true });
      writeFileSync(join(快照目录, `${序}-${名}.md`), 当前文本(), 'utf8');
    } catch { /* 快照失败不影响压缩 */ }
  };
  const 逆变换 = { L1: [], L2: [], L3: null, L4: null };
  // 核对用：记录「处理前原文 / 处理后对应内容」，压缩结束后抽样写进报告。
  // 只读观测，不参与任何压缩判断（不改变压缩行为）。
  const 对照 = [];
  const 记层 = (名称, 状态, 明细 = {}) => 报告.层.push({ 层: 名称, 状态, ...明细 });
  写快照(0, '原始');

  // ── L1 无损折叠：连续重复行 ≥3 → 一行标记；逆变换可逐字节还原 ──────────
  const 字节前L1 = 计(留下);
  try {
    let 数 = 0;
    for (let i = 0; i < 留下.length; i++) {
      const r = 压缩.折叠重复行(留下[i], { 存档: 显示存档 });
      if (!r.逆变换.length) continue;
      留下[i] = r.文本;
      数 += r.逆变换.length;
      for (const x of r.逆变换) {
        逆变换.L1.push({ ...x, 条目: i + 1 });
        对照.push({ 层: 压缩.层.折叠, 条目: i + 1, 原文: Array.from({ length: x.次数 }, () => x.行).join('\n'), 折叠后: x.标记, 可恢复: true, 次数: x.次数 });
      }
      报告.动作.push({ 类型: '无损折叠', 序号: i + 1, 折叠: r.逆变换.length, 摘要: r.逆变换[0].行.replace(/\s+/g, ' ').slice(0, 40), 省下: r.省下 });
    }
    记层(压缩.层.折叠, 数 ? 'ok' : 'noop', { 折叠数: 数, 省下: 字节前L1 - 计(留下), 可逆: true });
  } catch (e) {
    记层(压缩.层.折叠, '降级', { 错误: String(e && e.message || e), 说明: '本层中断，已处理的部分保留（全量存档可回滚）' });
  }
  写快照(1, '折叠');

  // ── L2 落盘：单条超大内容存盘，上下文留头 + 尾 + 路径 + SHA256 ──────────
  const 字节前L2 = 计(留下);
  try {
    const 落盘目录 = join(存档, '落盘');
    let 数 = 0;
    for (let i = 0; i < 留下.length; i++) {
      const 原条 = 留下[i];
      const 相对 = `落盘/条目-${i + 1}.md`;
      const 显示路径 = `${显示存档}/${相对}`;
      const r = 压缩.落盘超大(原条, { 路径: 显示路径, 阈值: 落盘线 });
      if (!r.触发) continue;
      if (!预览) {
        mkdirSync(落盘目录, { recursive: true });
        writeFileSync(join(存档, 相对), 原条, 'utf8');
      }
      留下[i] = r.文本;
      数++;
      const 理2 = `单条 ${r.原字节} 字节 > 落盘线 ${落盘线}，全文存 ${显示路径}（sha256 校验，可原样取回）`;
      逆变换.L2.push({ 条目: i + 1, 路径: 相对, 显示路径, sha256: r.sha256, 原字节: r.原字节, 理由: 理2 });
      对照.push({ 层: 压缩.层.落盘, 条目: i + 1, 原文: 原条, 折叠后: r.文本, 可恢复: true, 路径: 显示路径, sha256: r.sha256, 理由: 理2 });
      报告.动作.push({ 类型: '落盘', 序号: i + 1, 摘要: 原条.replace(/\s+/g, ' ').slice(0, 40), 省下: r.省下, sha256: r.sha256.slice(0, 16), 理由: 理2 });
    }
    记层(压缩.层.落盘, 数 ? 'ok' : 'noop', { 落盘数: 数, 省下: 字节前L2 - 计(留下), 校验: 'sha256' });
  } catch (e) {
    记层(压缩.层.落盘, '降级', { 错误: String(e && e.message || e), 说明: '本层中断，已处理的部分保留（全量存档可回滚）' });
  }
  写快照(2, '落盘');

  // ── L3 软压力：≥80% 按优先级驱逐（临时 → 可重放指针 → 超长首句化）────────
  const 字节前L3 = 计(留下);
  目标字节L3: {
    if (计(留下) < 限 * 压缩.软压力线.驱逐) { 记层(压缩.层.软压力, '跳过', { 说明: 'L1/L2 已回到 80% 以下' }); break 目标字节L3; }
    try {
      const 移出 = [];
      const 保留索引 = [];
      for (let i = 0; i < 留下.length; i++) {
        const 判定 = 压缩.驱逐判定(留下[i], { 临时: 是临时条目(留下[i]) });
        if (判定.优先级 <= 1) {
          移出.push({ 序: i + 1, 文本: 留下[i], 理由: 判定.理由 });
          报告.动作.push({ 类型: '归档', 序号: i + 1, 摘要: 留下[i].replace(/\s+/g, ' ').slice(0, 40), 优先级: 判定.优先级, 理由: 判定.理由 });
          对照.push({ 层: 压缩.层.软压力, 动作: '归档', 条目: i + 1, 原文: 留下[i], 折叠后: `（已移出正文；全文在 ${显示存档}/归档条目.md）`, 可恢复: true, 理由: 判定.理由 });
        } else 保留索引.push(i);
      }
      if (移出.length) {
        留下 = 保留索引.map((i) => 留下[i]);
        if (!预览) {
          writeFileSync(join(存档, '归档条目.md'), 移出.map((x) => x.文本).join('\n§\n'), 'utf8');
          // 0.6.9：归档的正文同时保全到按需记忆——archived/ 不参与检索，
          // 沉到 KNOWLEDGE.md 才能被 memory action=search 找回来（按指纹去重）。
          try {
            const 现有 = 析知识();
            let 加了 = 0;
            for (const x of 移出) {
              if (字节(x.文本) < 120) continue; // 太短的留在归档里就够，不必占按需层
              const fp = 知识.内容指纹(x.文本);
              if (现有.some((y) => y.指纹 === fp)) continue;
              现有.push({ 指纹: fp, 全文: 知识.知识条目(fp, x.文本, { 来源: `压缩归档（${文件}）` }), 正文: x.文本 });
              加了++;
              追加审计(审计.审计体({ 动作: 'sink', 目标: 文件, 条目: fp, 条目摘要: x.文本, 依据: '压缩归档时保全到按需记忆', 备注: `存档 ${显示存档}` }));
            }
            if (加了) 写知识(现有);
          } catch (e) { if (process.env.MD_DEBUG) console.error("[sink-err]", e.message); }
        }
        逆变换.L3 = { 归档: 移出.map((x) => ({ 序: x.序, 摘要: x.文本.replace(/\s+/g, ' ').slice(0, 60), 理由: x.理由 })), 文件: '归档条目.md' };
      }
      // 仍超标 → 超长条目首句化（至少留 3 条；全文在存档里，属"可重放"）
      const 目标 = Math.floor(限 * Math.max(0.6, 阈值 - 0.1));
      let 卫 = 0;
      while (留下.length > 3 && 计(留下) > 目标 && 卫++ < 60) {
        const 候选 = 留下.map((t, i) => ({ t, i, b: 字节(t) })).filter((x) => x.b > 320 && 压缩.驱逐优先级(x.t) <= 2).sort((a, b) => b.b - a.b)[0];
        if (!候选) break;
        const 新 = 压成首句(候选.t);
        if (字节(新) >= 候选.b) break;
        const 理 = `单条 ${候选.b} 字节属最长项（目标 ${Math.floor(限 * Math.max(0.6, 阈值 - 0.1))} 字节），压成首句、全文留在存档`;
        报告.动作.push({ 类型: '压成首句', 序号: 候选.i + 1, 摘要: 候选.t.replace(/\s+/g, ' ').slice(0, 40), 省下: 候选.b - 字节(新), 理由: 理 });
        对照.push({ 层: 压缩.层.软压力, 动作: '压成首句', 条目: 候选.i + 1, 原文: 候选.t, 折叠后: 新, 可恢复: true, 存档: `${显示存档}/归档条目.md`, 理由: 理 });
        留下[候选.i] = 新;
      }
      const 动作数 = 报告.动作.filter((a) => a.类型 === '归档' || a.类型 === '压成首句').length;
      记层(压缩.层.软压力, 动作数 ? 'ok' : 'noop', { 驱逐: 移出.length, 省下: 字节前L3 - 计(留下), 目标百分比: Math.round((Math.floor(限 * Math.max(0.6, 阈值 - 0.1)) / 限) * 100) });
    } catch (e) {
      记层(压缩.层.软压力, '降级', { 错误: String(e && e.message || e), 说明: '本层中断，已处理的部分保留（全量存档可回滚）' });
    }
  }
  写快照(3, '软压力');

  // ── L4 LLM 摘要：只在到摘要阈值且注入摘要器时跑；预算预留 + 摘要前全量存档 ──
  摘要环节: {
    const 用量 = 计(留下) / 限;
    if (用量 < 摘要阈值) {
      记层(压缩.层.摘要, '跳过', { 说明: `用量 ${Math.round(用量 * 100)}% 未到摘要线 ${Math.round(摘要阈值 * 100)}%` });
      break 摘要环节;
    }
    if (预览) {
      记层(压缩.层.摘要, '跳过', { 说明: '预览不调用摘要器（摘要要花 LLM 预算）；真正压缩时才会跑' });
      break 摘要环节;
    }
    if (typeof 摘要器 !== 'function') {
      记层(压缩.层.摘要, '跳过', { 说明: '未注入摘要器（降级：不调 LLM，前面各层的结果照常生效）' });
      break 摘要环节;
    }
    try {
      const 候选 = 留下.slice(0, -1); // 永远保留最新 1 条原文
      if (候选.length < 2) {
        记层(压缩.层.摘要, '跳过', { 说明: '可摘要条目太少（<2），不划算' });
        break 摘要环节;
      }
      const { 预留, 摘要上限 } = 压缩.摘要预算(限);
      // 摘要前再存一份「全量」——即使 L1/L2/L3 都改过，这里仍是当前全量，可回滚
      try { writeFileSync(join(存档, `摘要前-${文件}`), 当前文本(), 'utf8'); } catch { /* 存档失败则不做摘要 */ }
      const 产出 = 摘要器(候选.slice(), { 预算: 摘要上限, 存档, 文件 });
      if (typeof 产出 !== 'string' || !产出.trim()) throw new Error('摘要器返回空');
      const 头 = '【摘要】';
      const 摘要正文 = 头 + 压缩.截断到预算(产出.trim(), Math.max(0, 摘要上限 - 字节(头)));
      const 新 = [摘要正文, 留下[留下.length - 1]];
      if (计(新) >= 计(留下)) {
        记层(压缩.层.摘要, '降级', { 说明: '摘要没变短，保留原文' });
        break 摘要环节;
      }
      if (计(新) > 限 - 预留) {
        记层(压缩.层.摘要, '降级', { 说明: `摘要后仍超过预留余量（${预留} 字节），保留原文` });
        break 摘要环节;
      }
      逆变换.L4 = { 摘要前条目: 候选, 摘要: 摘要正文, 存档: `摘要前-${文件}`, 预算: 摘要上限, 预留 };
      对照.push({ 层: 压缩.层.摘要, 原文: 候选.join('\n§\n'), 折叠后: 摘要正文, 可恢复: true, 存档: `摘要前-${文件}` });
      留下 = 新;
      报告.动作.push({ 类型: '摘要', 摘要前条数: 候选.length, 字节: 字节(摘要正文) });
      记层(压缩.层.摘要, 'ok', { 摘要前条数: 候选.length, 字节: 字节(摘要正文), 预算: 摘要上限, 预留 });
    } catch (e) {
      记层(压缩.层.摘要, '降级', { 错误: String(e && e.message || e), 说明: '摘要失败，保留原文（不阻断）' });
    }
  }
  写快照(4, '摘要');

  // 谱系 + 逆变换：无论有没有动作都写，方便事后核对每层做了什么（预览不写）
  if (!预览) try {
    const 谱系 = {
      插件: 'dsh-memory-doctor', 版本: 插件版本(), 时间: new Date().toISOString(),
      文件, 上限: 限, 阈值, 摘要阈值, 之前字节: 前字节, 之后字节: 计(留下),
      压力, 动作: 报告.动作,
      层: 报告.层,
      存档: { 全量: 文件, 记忆库: existsSync(库文件) ? 'memories.json' : '', 逆变换: '逆变换.json', 快照: '层快照/' },
    };
    writeFileSync(join(存档, '谱系.json'), JSON.stringify(谱系, null, 2) + '\n', 'utf8');
    writeFileSync(join(存档, '逆变换.json'), JSON.stringify({ 版本: 插件版本(), 时间: 谱系.时间, 文件, ...逆变换 }, null, 2) + '\n', 'utf8');
    try {
      const 索引 = join(归档目录, '压缩谱系.jsonl');
      const 行 = JSON.stringify({ 时间: 谱系.时间, 存档: 存档名, 文件, 之前字节: 前字节, 之后字节: 谱系.之后字节, 层: 报告.层.map((x) => `${x.层}:${x.状态}`) });
      const 旧 = existsSync(索引) ? readFileSync(索引, 'utf8') : '';
      const 全部 = (旧 + 行 + '\n').split('\n');
      writeFileSync(索引, 全部.slice(-200).join('\n'), 'utf8');
    } catch { /* 索引失败不影响压缩 */ }
    报告.谱系 = join(存档, '谱系.json');
  } catch (e) {
    报告.谱系 = '';
    报告.动作.push({ 类型: '谱系写入失败', 错误: String(e && e.message || e) });
  }

  // 压缩核对报告：每次跑完四层都留一份（即使没改动），面板/CLI 都可查看
  try {
    报告.核对 = 生成压缩报告({
      文件, 限, 前文本: 原, 前字节, 后条目数: 留下.length, 后字节: 计(留下),
      层们: 报告.层, 对照, 存档目录: 存档, 存档名,
    });
  } catch (e) {
    报告.核对 = { 结论: '报告生成失败：' + String(e && e.message || e), 不可逆项: 0, 抽样: [] };
  }

  if (!报告.动作.length) {
    报告.说明 = `已到阈值（${压力.百分比}%），四层都没找到可处理的内容（条目都太短/不可归档/未到摘要线或未注入摘要器），原文未动`;
    return 报告;
  }

  if (预览) {
    报告.之后字节 = 计(留下);
    报告.存档 = '';
    const 计数0 = (类) => 报告.动作.filter((a) => a.类型 === 类).length;
    报告.说明 = `【预览·未写入任何东西】四层预计：无损折叠 ${计数0('无损折叠')} 处、落盘 ${计数0('落盘')} 条、归档 ${计数0('归档')} 条、压成首句 ${计数0('压成首句')} 条，${前字节} → ${报告.之后字节} 字节（${Math.round((报告.之后字节 / 限) * 100)}%）；确认要压就再跑一次不带 dry_run 的 compact`;
    return 报告;
  }

  // 记忆库是源、md 是投影：库存在就写库再投影，不存在才直接写文件
  const 库 = 读记忆库();
  if (库) {
    const 目标键 = 库目标(文件);
    const 旧条 = 库.entries.filter((e) => e.target === 目标键);
    const 新条 = 留下.map((内容) => {
      const 命中 = 旧条.find((e) => e.content === 内容)
        || 旧条.find((e) => 库归(e.content) === 库归(内容))
        || 旧条.find((e) => 库归(e.content) && 库归(内容).startsWith(库归(e.content).slice(0, 10)));
      const 时 = new Date().toISOString();
      return { content: 内容, created_at: 命中?.created_at || 时, updated_at: 时, target: 目标键, importance: 命中?.importance || 'normal' };
    });
    库.entries = [...库.entries.filter((e) => e.target !== 目标键), ...新条];
    写记忆库(库);
    投影记忆库(库);
  } else {
    writeFileSync(join(运行时目录(), 文件), 当前文本(), 'utf8');
  }

  报告.之后字节 = 字节(读文件(文件));
  const 计数 = (类) => 报告.动作.filter((a) => a.类型 === 类).length;
  报告.说明 = `自动压缩（四层）：无损折叠 ${计数('无损折叠')} 处、落盘 ${计数('落盘')} 条、归档 ${计数('归档')} 条、压成首句 ${计数('压成首句')} 条、摘要 ${计数('摘要')} 条，${前字节} → ${报告.之后字节} 字节（${Math.round((报告.之后字节 / 限) * 100)}%），原文与逆变换存档 ${存档}`;
  记一笔历史();
  try {
    const 前繁 = createHash('sha256').update(原).digest('hex').slice(0, 16);
    const 后繁 = createHash('sha256').update(读文件(文件)).digest('hex').slice(0, 16);
    追加审计(审计.审计体({
      动作: 'compact', 目标: 文件, 条目: '', 条目摘要: 报告.动作.slice(0, 2).map((a) => a.类型).join('/'),
      前sha256: 前繁, 后sha256: 后繁, 前字节, 后字节: 报告.之后字节,
      会话, 依据: 摘要器 ? '自动压缩(含 L4)' : '自动压缩',
      备注: `四层：${计数('无损折叠')}折/${计数('落盘')}落/${计数('归档')}归/${计数('压成首句')}句/${计数('摘要')}摘；存档 ${basename(存档)}`,
    }));
  } catch { /* 审计失败不阻断压缩结果 */ }
  return 报告;
}


/** 写入前先看用量：auto 模式到阈值就压；manual 模式只提醒、不动手（可拦截） */
function 写入前压缩(目标, 会话 = '') {
  try {
    const 限 = 上限[目标];
    if (!限) return null;
    const 当前 = 字节(读文件(目标));
    if (当前 < 限 * 自动压缩阈值) return null;
    const 百分比 = Math.round((当前 / 限) * 100);
    if (自动压缩模式() === 'manual') {
      return {
        拦下: true, 百分比, 之前字节: 当前,
        说明: `用量 ${百分比}%（${当前}/${限} 字节）到压缩线，但「手动模式」已拦截：本次未压缩。先预览（memory action=compact + dry_run=true）确认要动哪些，再手动执行 compact；或把模式改回 auto`,
      };
    }
    const 报告 = 自动压缩({ 文件: 目标, 会话 });
    return 报告.触发 && 报告.动作.length ? 报告 : null;
  } catch { return null; }
}

// ── 记忆包 v2：一次带走 + 清单校验 + 默认预览 ─────────────────────────────
// 记忆是最怕「悄悄丢」的东西，所以记忆包按可核对来设计：
//   导出：MEMORY / USER / memories.json / archived（含压缩谱系与原文）/ 配置 / 文档
//         + MANIFEST.json（每个文件的 sha256、字节数、md 条目数）
//   导入：先逐文件校验 MANIFEST，不一致就**只报告不写入**；默认 dry-run，确认后才落盘；
//         落盘前把现有记忆整份备份到 archived/导入前备份-*。
const 记忆包格式 = 'dsh-memory-doctor/记忆包';
const 记忆包版本 = 2;

function 插件版本() {
  try { return JSON.parse(readFileSync(join(包根, 'package.json'), 'utf8')).version || ''; } catch { return ''; }
}
function 文件指纹(p) {
  return { sha256: createHash('sha256').update(readFileSync(p)).digest('hex'), 字节: statSync(p).size };
}
/** 递归列出目录下所有文件的相对路径（统一用 / 分隔） */
function 递归文件(根, 相对 = '') {
  const 出 = [];
  let 项;
  try { 项 = readdirSync(join(根, 相对), { withFileTypes: true }); } catch { return 出; }
  for (const it of 项) {
    const 子 = 相对 ? `${相对}/${it.name}` : it.name;
    if (it.isDirectory()) 出.push(...递归文件(根, 子));
    else if (it.isFile()) 出.push(子);
  }
  return 出;
}
function 读记忆包清单(目录) {
  for (const 名 of ['MANIFEST.json', 'manifest.json']) {
    const p = join(目录, 名);
    if (!existsSync(p)) continue;
    try {
      const 清单 = JSON.parse(readFileSync(p, 'utf8'));
      if (清单 && typeof 清单 === 'object') return 清单;
    } catch { /* 继续找另一个名字，都不行就算无效包 */ }
  }
  return null;
}

/** 导出记忆包（换机/团队共享/留档）：内容 + MANIFEST 清单 */
export function 导出记忆包() {
  const 家 = 记忆家();
  mkdirSync(家, { recursive: true });
  const 日期 = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const 目标 = join(家, `记忆包-${日期}-${Date.now().toString(36)}`);
  mkdirSync(目标, { recursive: true });
  const 文件 = {};
  const 收 = (源, 相对, 额外 = {}) => {
    if (!existsSync(源)) return;
    const 到 = join(目标, 相对);
    mkdirSync(dirname(到), { recursive: true });
    copyFileSync(源, 到);
    文件[相对] = { ...文件指纹(到), ...额外 };
  };
  for (const 名 of ['MEMORY.md', 'USER.md', 'memories.json']) {
    const 源 = join(运行时目录(), 名);
    if (!existsSync(源)) continue;
    收(源, 名, 名.endsWith('.md') ? { 条目数: 拆条目(readFileSync(源, 'utf8')).length } : {});
  }
  // archived 一并带走：压缩谱系、逆变换、落盘全文、备份都在这里，换机后仍能回滚
  const 归档根 = join(运行时目录(), 'archived');
  if (existsSync(归档根)) for (const rel of 递归文件(归档根)) 收(join(归档根, rel), 'archived/' + rel);
  if (existsSync(join(家, 'doctor.json'))) 收(join(家, 'doctor.json'), 'doctor.json');
  // 0.6.11：自持层（layers/knowledge.md）与审计账本也带走——「文件就是本体」要能整份搬走
  const 层根 = 知识.层目录();
  if (existsSync(层根)) for (const rel of 递归文件(层根)) 收(join(层根, rel), 'layers/' + rel);
  for (const rel of 递归文件(审计目录()).filter((x) => /^审计.*\.jsonl$/.test(x))) 收(join(审计目录(), rel), 'audit/' + rel);
  const 文档根 = join(家, 'documents');
  if (existsSync(文档根)) for (const rel of 递归文件(文档根)) 收(join(文档根, rel), 'documents/' + rel);

  const 清单 = {
    格式: 记忆包格式,
    版本: 记忆包版本,
    导出时间: new Date().toISOString(),
    来源: 家,
    插件版本: 插件版本(),
    统计: {
      文件数: Object.keys(文件).length,
      总字节: Object.values(文件).reduce((s, x) => s + (x.字节 || 0), 0),
      MEMORY条目: 文件['MEMORY.md']?.条目数 ?? 0,
      USER条目: 文件['USER.md']?.条目数 ?? 0,
      归档文件数: Object.keys(文件).filter((k) => k.startsWith('archived/')).length,
    },
    文件,
  };
  const 文本 = JSON.stringify(清单, null, 2) + '\n';
  // MANIFEST.json 是正式名；manifest.json 保留一份，旧版读取器也能认
  writeFileSync(join(目标, 'MANIFEST.json'), 文本, 'utf8');
  writeFileSync(join(目标, 'manifest.json'), 文本, 'utf8');
  return { ok: true, 目录: 目标, 清单, 统计: 清单.统计, 说明: `已导出 ${清单.统计.文件数} 个文件（含 archived），清单在 MANIFEST.json` };
}

/**
 * 审计证明（0.6.11）：把账本「能不能被第三方验证」做成可带走的东西。
 * 产出一份 审计证明-<时间>.json + 一份独立 verify.mjs——
 * 验证时只读这两个文件，不需要装插件、不需要信我们的代码。
 */
export function 导出审计证明({ 目录 = '' } = {}) {
  const 记录们 = 读审计();
  const 链 = 审计.校验链(记录们);
  const 家 = 目录 || 记忆家();
  mkdirSync(家, { recursive: true });
  const 时间 = new Date().toISOString().replace(/[:.]/g, '-');
  const 证明目录 = join(家, `审计证明-${时间}`);
  mkdirSync(证明目录, { recursive: true });
  const 末条 = 记录们[记录们.length - 1] || null;
  const 证明 = {
    格式: 'dsh-memory-doctor/审计证明',
    版本: 1,
    生成时间: new Date().toISOString(),
    插件版本: 插件版本(),
    账本: {
      条数: 记录们.length,
      链头: 审计.链头,
      根哈希: 末条 ? 末条.hash : 审计.链头,
      首条时间: 记录们[0] ? 记录们[0].时间 : null,
      末条时间: 末条 ? 末条.时间 : null,
      校验: { ok: !!链.ok, 断点: 链.断点 || null, 原因: 链.原因 || null },
    },
    动作分布: 记录们.reduce((m, r) => { const k = r.动作 || '?'; m[k] = (m[k] || 0) + 1; return m; }, {}),
    // 整条记录原样带走：hash 覆盖所有字段，少一个字段第三方就验不出来
    记录: 记录们.map((r) => ({ ...r })),
  };
  writeFileSync(join(证明目录, '审计证明.json'), JSON.stringify(证明, null, 2) + '\n', 'utf8');
  const 校验脚本 = `#!/usr/bin/env node
// 独立校验脚本（0.6.11 生成）：只读同目录的 审计证明.json，重算哈希链。
// 不 import 插件、不联网：把这两个文件发给任何人，node verify.mjs 就能验。
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const 链头 = '${审计.链头}';
const 证明 = JSON.parse(readFileSync(new URL('./审计证明.json', import.meta.url), 'utf8'));
const 记录们 = 证明.记录 || [];
function 序列化(体) {
  const 键 = Object.keys(体).sort();
  return JSON.stringify(键.map((k) => [k, 体[k]]));
}
let prev = 链头;
let 断点 = null;
for (let i = 0; i < 记录们.length; i++) {
  const r = 记录们[i];
  if (r.序 !== i + 1) { 断点 = i + 1; break; }
  if ((r.prev || '') !== prev) { 断点 = i + 1; break; }
  const { hash, ...体 } = r;
  const 算 = createHash('sha256').update(序列化(体)).digest('hex').slice(0, 24);
  if (算 !== hash) { 断点 = i + 1; break; }
  prev = hash;
}
const 末 = 记录们[记录们.length - 1];
if (!断点 && 末 && 证明.账本 && 证明.账本.根哈希 && 末.hash !== 证明.账本.根哈希) 断点 = 记录们.length;
if (断点) { console.log('❌ 链在第 ' + 断点 + ' 条断开'); process.exit(1); }
console.log('✅ 链完整 ' + 记录们.length + ' 条 · 根哈希 ' + (末 ? 末.hash : 链头));
`;
  writeFileSync(join(证明目录, 'verify.mjs'), 校验脚本, 'utf8');
  return {
    ok: true, 目录: 证明目录, 链,
    说明: `已导出审计证明（${记录们.length} 条${链.ok ? '，链完整' : '，链在 ' + 链.断点 + ' 断开'}）；`
      + '把目录里的 审计证明.json 和 verify.mjs 发给任何人，node verify.mjs 即可离线验证',
  };
}

/** 校验记忆包：逐文件比对 MANIFEST（sha256 / 字节 / 条目数），只读不改 */
export function 检查记忆包({ 目录 } = {}) {
  if (!目录) return { ok: false, 存在: false, 错误: '需要提供记忆包目录' };
  const 清单 = 读记忆包清单(目录);
  if (!清单) return { ok: false, 存在: false, 错误: '不是有效的记忆包（缺 MANIFEST.json / manifest.json）' };
  const 版本 = Number(清单.版本 || 1);
  const 登记 = 清单.文件 && typeof 清单.文件 === 'object' && !Array.isArray(清单.文件) ? 清单.文件 : {};
  const 校验 = [];
  const 不一致 = [];
  const 缺失 = [];
  for (const [相对, 元] of Object.entries(登记)) {
    if (!相对 || 相对.startsWith('/') || 相对.split('/').includes('..')) {
      不一致.push({ 路径: 相对, 说明: '路径非法，拒绝读取' });
      校验.push({ 路径: 相对, ok: false, 说明: '路径非法' });
      continue;
    }
    if (相对.endsWith('/')) {
      // 旧版清单把目录记成 'documents/'：目录本身不参与校验，按实际文件导入
      校验.push({ 路径: 相对, ok: true, 说明: '旧格式目录条目（按实际文件导入）' });
      continue;
    }
    const p = join(目录, 相对);
    if (!existsSync(p)) {
      缺失.push(相对);
      校验.push({ 路径: 相对, ok: false, 说明: '清单里有、包内没有' });
      continue;
    }
    if (版本 < 2 || !元 || !元.sha256) {
      校验.push({ 路径: 相对, ok: true, 说明: '旧格式无校验和（仅检查存在）' });
      continue;
    }
    const 实际 = 文件指纹(p);
    if (实际.sha256 !== 元.sha256) {
      不一致.push({ 路径: 相对, 说明: 'SHA256 不一致（文件被改动）', 期望: 元.sha256, 实际: 实际.sha256 });
      校验.push({ 路径: 相对, ok: false, 说明: 'SHA256 不一致' });
      continue;
    }
    if (元.字节 != null && 实际.字节 !== 元.字节) {
      不一致.push({ 路径: 相对, 说明: '字节数不一致', 期望: 元.字节, 实际: 实际.字节 });
      校验.push({ 路径: 相对, ok: false, 说明: '字节数不一致' });
      continue;
    }
    if (元.条目数 != null && 相对.endsWith('.md')) {
      const 实际条 = 拆条目(readFileSync(p, 'utf8')).length;
      if (实际条 !== 元.条目数) {
        不一致.push({ 路径: 相对, 说明: '条目数不一致', 期望: 元.条目数, 实际: 实际条 });
        校验.push({ 路径: 相对, ok: false, 说明: '条目数不一致' });
        continue;
      }
    }
    校验.push({ 路径: 相对, ok: true, 说明: '校验通过' });
  }
  const 未列出 = 递归文件(目录).filter((r) => r !== 'MANIFEST.json' && r !== 'manifest.json' && !(r in 登记));
  const 可导入 = 缺失.length === 0 && 不一致.length === 0;
  return {
    ok: true,
    存在: true,
    版本,
    清单,
    统计: 清单.统计 || {},
    可导入,
    校验,
    不一致,
    缺失,
    未列出,
    说明: 可导入
      ? (未列出.length ? `校验通过；另有 ${未列出.length} 个未列入清单的文件，导入时会跳过` : '校验通过，可以导入')
      : '校验未通过：导入会拒绝写入，请换一份记忆包或先核对',
  };
}

/** 包里实际可导入的文件：v2 按清单；v1 旧包把实际文件也补进来（无校验和） */
function 记忆包条目(目录, 清单) {
  const 登记 = (清单 && 清单.文件) || {};
  const 列 = Object.entries(登记).filter(([相对]) => !相对.endsWith('/'));
  if (Number(清单?.版本 || 1) < 2) {
    for (const 前缀 of ['archived', 'documents']) {
      for (const rel of 递归文件(join(目录, 前缀))) {
        const 相对 = 前缀 + '/' + rel;
        if (!列.some(([r]) => r === 相对)) 列.push([相对, {}]);
      }
    }
  }
  return 列;
}

/** 只算「会变成什么」：给 dry-run 预览用，不写任何东西 */
function 记忆包预览(目录, 清单) {
  const 合并 = {};
  for (const 名 of ['MEMORY.md', 'USER.md']) {
    const 源 = join(目录, 名);
    if (!existsSync(源)) continue;
    const 新条目 = 拆条目(readFileSync(源, 'utf8'));
    const 现有 = 拆条目(读文件(名));
    const 现有归 = new Set(现有.map(归一));
    const 要加 = 新条目.filter((t) => !现有归.has(归一(t)));
    合并[名] = { 新增: 要加.length, 跳过重复: 新条目.length - 要加.length };
  }
  const 目录类 = { archived: join(运行时目录(), 'archived'), documents: join(记忆家(), 'documents') };
  const 文件类 = {};
  for (const 前缀 of ['archived', 'documents']) {
    let 新增 = 0, 跳过 = 0, 冲突 = 0;
    for (const [相对, 元] of 记忆包条目(目录, 清单)) {
      if (!相对.startsWith(前缀 + '/')) continue;
      const 子 = 相对.slice(前缀.length + 1);
      const 源 = join(目录, 相对);
      if (!existsSync(源) || !statSync(源).isFile()) continue;
      const 到 = join(目录类[前缀], 子);
      if (!existsSync(到)) 新增++;
      else {
        const 同 = 元?.sha256 ? 文件指纹(到).sha256 === 元.sha256 : false;
        if (同) 跳过++;
        else 冲突++;
      }
    }
    文件类[前缀] = { 新增, 跳过相同: 跳过, 同名不同内容: 冲突 };
  }
  const 配置 = { 会导入: existsSync(join(目录, 'doctor.json')) && !existsSync(join(记忆家(), 'doctor.json')) };
  return { 合并, 文件类, 配置 };
}

/** 导入记忆包：先校验 MANIFEST → 默认只预览，确认后才落盘（落盘前自动备份） */
export function 导入记忆包({ 目录, 确认 = false } = {}) {
  if (!目录) return { ok: false, 错误: '需要提供记忆包目录' };
  const 查 = 检查记忆包({ 目录 });
  if (!查.ok) return { ok: false, 错误: 查.错误, 校验: 查 };
  if (!查.可导入) return { ok: false, 错误: '记忆包校验未通过，未做任何写入', 校验: 查 };
  const 预览 = 记忆包预览(目录, 查.清单);
  if (!确认) {
    return {
      ok: false,
      需要确认: true,
      预览,
      校验: 查,
      说明: '这是预览（dry-run）：还没有写入。核对无误后带 确认=true（CLI 加 --apply）再导入；落盘前会自动备份现有记忆。',
    };
  }

  // 落盘前：现有记忆整份备份（失败就中止，不做半套导入）
  const 归档目录 = join(运行时目录(), 'archived');
  mkdirSync(归档目录, { recursive: true });
  const 时间 = new Date().toISOString().replace(/[:.]/g, '-');
  const 备份目录 = join(归档目录, `导入前备份-${时间}`);
  mkdirSync(备份目录, { recursive: true });
  for (const 名 of ['MEMORY.md', 'USER.md', 'memories.json']) {
    const p = join(运行时目录(), 名);
    if (existsSync(p)) copyFileSync(p, join(备份目录, 名));
  }
  const 配置路径 = join(记忆家(), 'doctor.json');
  if (existsSync(配置路径)) copyFileSync(配置路径, join(备份目录, 'doctor.json'));

  const 合并 = {};
  for (const 名 of ['MEMORY.md', 'USER.md']) {
    const 源 = join(目录, 名);
    if (!existsSync(源)) continue;
    const 新条目 = 拆条目(readFileSync(源, 'utf8'));
    const 现有 = 拆条目(读文件(名));
    const 现有归 = new Set(现有.map(归一));
    const 要加 = 新条目.filter((t) => !现有归.has(归一(t)));
    if (要加.length) writeFileSync(join(运行时目录(), 名), [...现有, ...要加].join('\n§\n') + '\n', 'utf8');
    合并[名] = { 新增: 要加.length, 跳过重复: 新条目.length - 要加.length };
  }
  // 库是源：导入 md 后补进 memories.json 再投影，避免重启后被覆盖
  if (读记忆库()) 同步记忆库();

  const 导入 = { archived: { 新增: 0, 相同跳过: 0, 冲突: [] }, documents: { 新增: 0, 相同跳过: 0, 冲突: [] } };
  for (const [前缀, 根] of [['archived', join(运行时目录(), 'archived')], ['documents', join(记忆家(), 'documents')]]) {
    for (const [相对, 元] of 记忆包条目(目录, 查.清单)) {
      if (!相对.startsWith(前缀 + '/')) continue;
      const 子 = 相对.slice(前缀.length + 1);
      const 源 = join(目录, 相对);
      const 到 = join(根, 子);
      if (!existsSync(源) || !statSync(源).isFile()) continue;
      if (!existsSync(到)) {
        mkdirSync(dirname(到), { recursive: true });
        copyFileSync(源, 到);
        导入[前缀].新增++;
        continue;
      }
      const 同 = 元?.sha256 ? 文件指纹(到).sha256 === 元.sha256 : false;
      if (同) { 导入[前缀].相同跳过++; continue; }
      // 同名不同内容：绝不覆盖，另存一份并报告
      const 另存 = 到 + '.导入-' + 时间;
      copyFileSync(源, 另存);
      导入[前缀].冲突.push({ 路径: 相对, 存为: basename(另存) });
    }
  }
  let 配置导入 = false;
  if (existsSync(join(目录, 'doctor.json')) && !existsSync(配置路径)) {
    mkdirSync(记忆家(), { recursive: true });
    copyFileSync(join(目录, 'doctor.json'), 配置路径);
    配置导入 = true;
  }

  return {
    ok: true,
    合并,
    导入,
    配置: { 导入: 配置导入, 跳过: existsSync(join(目录, 'doctor.json')) && !配置导入 },
    备份: 备份目录,
    校验: 查,
    预览,
    说明: '导入完成；写入前的现有记忆已备份到 archived/导入前备份-*',
  };
}

/** 目录递归大小（字节）与文件数；目录不存在返回 0 */
function 目录统计(dir) {
  let 字节数 = 0, 文件数 = 0;
  const 走 = (d) => {
    let 项;
    try { 项 = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const it of 项) {
      const p = join(d, it.name);
      if (it.isDirectory()) 走(p);
      else if (it.isFile()) {
        try { 字节数 += statSync(p).size; 文件数++; } catch { /* 跳过读不到的 */ }
      }
    }
  };
  走(dir);
  return { 字节: 字节数, 文件数 };
}

/** 检测 profile 里装着哪些「别的记忆插件」（只读探测，用于共存提示） */
export function 检测其他记忆插件() {
  const out = [];
  try {
    const dshHome = join(包根, '..', '..');
    const profiles = join(dshHome, 'profiles');
    for (const name of readdirSync(profiles)) {
      let pj;
      try { pj = JSON.parse(readFileSync(join(profiles, name, 'package.json'), 'utf8')); } catch { continue; }
      const bundles = pj?.dsh?.profile?.bundles || [];
      const deps = Object.keys(pj?.dependencies || {});
      for (const pkg of new Set([...bundles, ...deps])) {
        if (pkg === 'dsh-memory-doctor') continue;
        if (!/memory|mnemon/i.test(pkg)) continue;
        let version = '';
        try { version = JSON.parse(readFileSync(join(profiles, name, 'node_modules', pkg, 'package.json'), 'utf8')).version || ''; } catch { /* 可能没装到 node_modules */ }
        out.push({ 包: pkg, 版本: version, profile: name, 启用: bundles.includes(pkg) });
      }
    }
  } catch { /* 非桌面环境 */ }
  return out;
}

/** 忽略列表（doctor.json 的 忽略 数组，存条目指纹）—— 让「误报」能被一次性消掉（0.5.8） */
export function 读忽略() {
  try {
    const j = JSON.parse(readFileSync(join(记忆家(), 'doctor.json'), 'utf8'));
    return Array.isArray(j.忽略) ? j.忽略 : [];
  } catch { return []; }
}
export function 设忽略({ 指纹 = '', 恢复 = false } = {}) {
  if (!恢复 && !指纹) return { ok: false, 错误: '缺 指纹' };
  const 现 = 读忽略();
  const 新 = 恢复 ? 现.filter((k) => k !== 指纹) : [...new Set([...现, 指纹])];
  let j = {};
  try { j = JSON.parse(readFileSync(join(记忆家(), 'doctor.json'), 'utf8')) || {}; } catch { j = {}; }
  j.忽略 = 新;
  mkdirSync(记忆家(), { recursive: true });
  writeFileSync(join(记忆家(), 'doctor.json'), JSON.stringify(j, null, 2) + '\n', 'utf8');
  return { ok: true, 忽略: 新, 说明: 恢复 ? '已恢复该条（重新参与体检）' : '已忽略该条（不再提示）' };
}
function 条目指纹值(文件, 文本) {
  return createHash('sha1').update(文件 + '\n' + 归一文本(文本)).digest('hex').slice(0, 12);
}

/** 读历史快照（每次体检追加一条，保留最近 30 条） */
export function 历史快照() {
  const f = join(记忆家(), 'doctor-history.json');
  try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return []; }
}
function 条目指纹() {
  const 出 = [];
  for (const 文件 of ['MEMORY.md', 'USER.md']) {
    拆条目(读文件(文件)).forEach((t) => {
      出.push({ k: createHash('sha1').update(文件 + '\n' + 归一文本(t)).digest('hex').slice(0, 12), 文件, 摘要: t.replace(/\s+/g, ' ').slice(0, 80) });
    });
  }
  return 出;
}
/** 每次记忆变更后记一个历史点（体检/写入都能让趋势有数据） */
function 记一笔历史() {
  try {
    const r = 体检();
    记录历史({ 时间: new Date().toISOString(), MEMORY字节: r.文件['MEMORY.md'].大小, USER字节: r.文件['USER.md'].大小, 条目数: r.摘要.总条目, 标记计数: r.摘要.标记计数 });
  } catch { /* 记点失败不影响写入 */ }
}

function 记录历史(快照) {
  const 家 = 记忆家();
  try {
    mkdirSync(家, { recursive: true });
    const 历史 = 历史快照();
    快照.指纹 = 条目指纹();
    历史.push(快照);
    const 保留 = 历史.slice(-30);
    writeFileSync(join(家, 'doctor-history.json'), JSON.stringify(保留, null, 2), 'utf8');
    return 保留;
  } catch { return 历史; }
}

/** 与上一次体检相比：新增 / 移除 的记忆条目 */
export function 对比上次() {
  const 历史 = 历史快照();
  if (历史.length < 2) return { ok: true, 可用: false };
  const 上次 = 历史[历史.length - 2];
  const 本次 = 历史[历史.length - 1];
  const 上次K = new Set((上次.指纹 || []).map((x) => x.k));
  const 本次K = new Set((本次.指纹 || []).map((x) => x.k));
  return {
    ok: true, 可用: true, 上次时间: 上次.时间,
    新增: (本次.指纹 || []).filter((x) => !上次K.has(x.k)),
    移除: (上次.指纹 || []).filter((x) => !本次K.has(x.k)),
  };
}

// ── 断言：宿主的运行时记忆服务以 memories.json 为准，md 只是投影 ──────────
// 所以所有写入都要同时更新 memories.json 并重新投影，否则重启后 md 会被宿主覆盖。
function 库路径() { return join(运行时目录(), 'memories.json'); }
export function 读记忆库() {
  try {
    const j = JSON.parse(readFileSync(库路径(), 'utf8'));
    if (j && Array.isArray(j.entries)) return j;
  } catch { /* 没有库或损坏 */ }
  return null;
}
function 写记忆库(库) {
  writeFileSync(库路径(), JSON.stringify(库, null, 2) + '\n', 'utf8');
}
function 库目标(文件) { return 文件 === 'USER.md' ? 'user' : 'memory'; }
const 库归 = (t) => 归一文本(t);

/** 把 memories.json 投影回 MEMORY.md / USER.md（保持与宿主一致的格式） */
export function 投影记忆库(库) {
  for (const [文件, target] of [['MEMORY.md', 'memory'], ['USER.md', 'user']]) {
    const 条目 = (库.entries || []).filter((e) => e.target === target && typeof e.content === 'string' && e.content.trim());
    const 文本 = 条目.length ? 条目.map((e) => e.content.trim()).join('\n§\n') + '\n' : '';
    writeFileSync(join(运行时目录(), 文件), 文本, 'utf8');
  }
}

/** 从 md 反向补库（仅补缺失条目；用于历史数据/修复投影） */
export function 同步记忆库() {
  const 库 = 读记忆库();
  if (!库) return { ok: false, 错误: '没有 memories.json（宿主记忆服务未启用）' };
  const 有 = new Set(库.entries.map((e) => 库归(e.content)));
  let 新增 = 0;
  for (const [文件, target] of [['MEMORY.md', 'memory'], ['USER.md', 'user']]) {
    for (const t of 拆条目(读文件(文件))) {
      if (有.has(库归(t))) continue;
      库.entries.push({ content: t, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), target, importance: 'normal' });
      有.add(库归(t));
      新增++;
    }
  }
  if (新增) 写记忆库(库);
  投影记忆库(库);
  return { ok: true, 新增, 总条目: 库.entries.length };
}

/** 从 session 事件流里取某条 assistant 消息的纯文本（给「存入记忆」用） */
export function 提取回复文本(事件们, messageId) {
  for (const e of (事件们 || [])) {
    if (e?.type !== 'assistant/message') continue;
    const m = e.data?.message;
    if (!m || typeof m !== 'object' || m.id !== messageId) continue;
    const blocks = Array.isArray(m.content) ? m.content : [];
    const text = blocks.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => String(b.text)).join('\n\n').trim();
    return text || null;
  }
  return null;
}

/** 诊断：面板「状态 / 存储 / 来源 / 历史」用的结构化数据 */
export function 诊断() {
  const 家 = 记忆家();
  const 运行时 = join(家, 'runtime');
  const 归档 = join(运行时, 'archived');
  const 文档 = join(家, 'documents');
  const 记忆包们 = (() => {
    try { return readdirSync(家).filter((n) => n.startsWith('记忆包-') && statSync(join(家, n)).isDirectory()); } catch { return []; }
  })();
  let 版本 = '';
  try { 版本 = JSON.parse(readFileSync(join(包根, 'package.json'), 'utf8')).version || ''; } catch { /* ignore */ }
  return {
    插件: { 名称: 'dsh-memory-doctor', 版本 },
    注入: 注入是否开启(),
    其他记忆插件: 检测其他记忆插件(),
    存储: {
      根: 家,
      运行时: { 路径: 运行时, ...目录统计(运行时) },
      归档: { 路径: 归档, ...目录统计(归档) },
      文档: { 路径: 文档, 存在: existsSync(文档), ...目录统计(文档) },
      记忆包: { 数量: 记忆包们.length, 最近: 记忆包们.sort().slice(-1)[0] || '' },
    },
    历史: 历史快照(),
  };
}

/** 写入/读取面板开关（~/.mnemon/doctor.json） */
export function 读配置() {
  try { return JSON.parse(readFileSync(join(记忆家(), 'doctor.json'), 'utf8')); } catch { return {}; }
}
export function 写配置(补丁 = {}) {
  const 家 = 记忆家();
  mkdirSync(家, { recursive: true });
  const 新 = { ...读配置(), ...补丁 };
  writeFileSync(join(家, 'doctor.json'), JSON.stringify(新, null, 2) + '\n', 'utf8');
  return 新;
}

/** 导出 Markdown 诊断报告到 ~/.mnemon/报告/ */
export function 导出诊断报告() {
  const r = 体检();
  const d = 诊断();
  const 目录 = join(记忆家(), '报告');
  mkdirSync(目录, { recursive: true });
  const 日期 = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const 路径 = join(目录, `诊断-${日期}.md`);
  const 行 = [];
  行.push('# 深鲸记忆 · 诊断报告', '', `生成时间：${new Date().toLocaleString()}`, '');
  行.push('## 用量', '');
  for (const [名, 档] of Object.entries(r.文件)) 行.push(`- ${名}：${档.大小}/${档.上限} 字节（${档.百分比}%，${档.条目数} 条）`);
  行.push('', '## 建议', '');
  for (const s of r.建议) 行.push(`- ${s}`);
  if (r.具体建议 && r.具体建议.length) {
    行.push('', '## 可执行建议（定位到具体条目）', '');
    for (const x of r.具体建议.slice(0, 30)) 行.push(`- ${x.文本}`, `  - 为什么：${x.理由 || '见条目标记'}`);
  }
  行.push('', '## 存储', '');
  行.push(`- 记忆根：\`${d.存储.根}\``);
  行.push(`- 运行时记忆：${d.存储.运行时.文件数} 个文件，${d.存储.运行时.字节} 字节`);
  行.push(`- 归档与备份：${d.存储.归档.文件数} 份，${d.存储.归档.字节} 字节`);
  行.push(`- 记忆包：${d.存储.记忆包.数量} 份`);
  行.push('', '## 标记统计', '');
  for (const [k, v] of Object.entries(r.摘要.标记计数)) 行.push(`- ${k}：${v}`);
  writeFileSync(路径, 行.join('\n') + '\n', 'utf8');
  return { ok: true, 路径 };
}

// ── 记忆读写（供面板 / memory 工具共用；写前备份、超限拒绝、去重）────────
const 归一文本 = (t) => String(t).toLowerCase().replace(/[\s\u3000，。、；：！？,.;:!?（）()【】\[\]"'“”‘’·|—\-_/\\]/g, '');

function 备份文件(文件) {
  const 归档目录 = join(运行时目录(), 'archived');
  mkdirSync(归档目录, { recursive: true });
  const 时间 = new Date().toISOString().replace(/[:.]/g, '-');
  const 目标 = join(运行时目录(), basename(文件));
  if (!existsSync(目标)) return '';
  const 备份 = join(归档目录, `${basename(文件)}.${时间}.bak`);
  copyFileSync(目标, 备份);
  const 库 = 库路径();
  if (existsSync(库)) { try { copyFileSync(库, join(归档目录, `memories.${时间}.bak`)); } catch { /* 备份失败不阻断 md 备份 */ } }
  // 只留最近 20 份同类备份，避免无限膨胀
  try {
    const 同类 = readdirSync(归档目录).filter((n) => n.startsWith(basename(文件) + '.') && n.endsWith('.bak')).sort();
    for (const 旧 of 同类.slice(0, Math.max(0, 同类.length - 20))) {
      try { unlinkSync(join(归档目录, 旧)); } catch { /* 清理失败保留现场 */ }
    }
  } catch { /* 清理失败不影响写入 */ }
  return 备份;
}
function 跳过前缀(n) { return n; }

// ── 按需记忆层（0.6.9）────────────────────────────────────────────────────
// MEMORY.md 每轮整份注入；细节越多，每轮越贵。下沉到 KNOWLEDGE.md 的条目不再注入，
// 只在 memory action=search 时被检索；MEMORY.md 里留一行短索引（带指纹，可回取）。
// 下沉/恢复都记审计账本，可核对、可撤回。
// 0.6.10：自持层放在 ~/.mnemon/layers（不进宿主的 runtime/，避免被宿主当记忆读走）
export function 知识路径() {
  return join(知识.层目录(), 'knowledge.md');
}
function 旧知识路径() { return join(运行时目录(), 'KNOWLEDGE.md'); }
/** 宿主是不是在管这个运行时目录（有 memories.json 就是宿主托管的记忆库） */
export function 宿主托管() {
  return existsSync(join(运行时目录(), 'memories.json'));
}
export function 读按需记忆() {
  const p = 知识路径();
  if (existsSync(p)) return readFileSync(p, 'utf8');
  const 旧 = 旧知识路径();
  if (existsSync(旧)) {
    // 一次性迁移：旧位置在宿主 runtime/ 里，搬出来后不再回去
    try {
      mkdirSync(知识.层目录(), { recursive: true });
      const 内容 = readFileSync(旧, 'utf8');
      writeFileSync(p, 内容, 'utf8');
      return 内容;
    } catch { return readFileSync(旧, 'utf8'); }
  }
  return '';
}
function 析知识() {
  return 知识.解析知识库(读按需记忆());
}
function 写知识(条目们) {
  mkdirSync(知识.层目录(), { recursive: true });
  writeFileSync(知识路径(), 知识.序列化知识(条目们), 'utf8');
}

/** 把一条记忆下沉到按需层：正文进 KNOWLEDGE.md，原位置换成一行政索引 */
export function 下沉条目({ 目标 = 'MEMORY.md', 旧文本, 会话 = '' }) {
  if (宿主托管()) {
    return {
      ok: false,
      错误: '宿主层只读（0.6.10 起）：宿主会从 memories.json 重新物化 MEMORY.md，'
        + '原地下沉会在几十秒内被写回、白做。细节请写自持层（memory action=deep），'
        + '或按体检的「瘦身候选」在宿主侧自己改写。',
    };
  }
  const 条目们 = 拆条目(读文件(目标));
  const 命中 = 条目们.map((t, i) => ({ t, i })).filter((x) => x.t.includes(旧文本 || ''));
  if (!旧文本) return { ok: false, 错误: '缺 old_text（要下沉哪一条）' };
  if (!命中.length) return { ok: false, 错误: '没有条目包含 old_text' };
  if (命中.length > 1) return { ok: false, 错误: `old_text 命中 ${命中.length} 条，请写得更具体` };
  const 原文 = 命中[0].t;
  const 指纹 = 知识.内容指纹(原文);
  const 现有 = 析知识();
  if (!现有.some((x) => x.指纹 === 指纹)) 现有.push({ 指纹, 全文: 知识.知识条目(指纹, 原文, { 来源: `${目标}` }), 正文: 原文 });
  写知识(现有);
  const 索引 = 知识.索引行(指纹, 原文);
  // 太短的条目下沉不划算（索引行本身也要占字节）：直接拒绝，别做无意义动作
  if (字节(索引) >= 字节(原文) - 40) {
    return { ok: false, 错误: `这条只有 ${字节(原文)} 字节，下沉后索引行要占 ${字节(索引)} 字节，省不下来（建议合并或直接删）` };
  }
  const 新条目们 = [...条目们];
  新条目们[命中[0].i] = 索引;
  const 新 = 新条目们.join('\n§\n') + '\n';
  if (字节(新) > 上限[目标]) return { ok: false, 错误: '下沉后反而超上限（索引行太长），请先合并条目' };
  备份文件(目标);
  writeFileSync(join(运行时目录(), 目标), 新, 'utf8');
  记一笔历史();
  追加审计(审计.审计体({
    动作: 'sink', 目标, 条目: 指纹, 条目摘要: 原文,
    前sha256: createHash('sha256').update(原文).digest('hex').slice(0, 16),
    前字节: 字节(原文), 后字节: 字节(索引),
    会话, 依据: '下沉到按需记忆', 备注: `正文在 KNOWLEDGE.md（${指纹}），MEMORY 里只留一行索引`,
  }));
  return { ok: true, 指纹, 说明: `已下沉 1 条到按需记忆（省 ${字节(原文) - 字节(索引)} 字节；memory action=search 可检索，action=sink undo=true 可撤回）`, 省下字节: 字节(原文) - 字节(索引) };
}

/** 撤回一次下沉：把正文放回 MEMORY.md，并从按需层删掉 */
export function 恢复下沉({ 指纹 = '', 确认 = false } = {}) {
  if (!指纹) return { ok: false, 错误: '需要提供指纹（下沉时返回的那个）' };
  if (!确认) return { ok: false, 需要确认: true, 错误: '需要确认：会把正文放回 MEMORY.md（可能超上限），确认后带 confirm=true' };
  const 现有 = 析知识();
  const 命中 = 现有.find((x) => x.指纹 === 指纹);
  if (!命中) return { ok: false, 错误: `按需记忆里没有指纹 ${指纹}` };
  const 目标 = 'MEMORY.md';
  const 条目们 = 拆条目(读文件(目标));
  const 索引位 = 条目们.findIndex((t) => t.includes(指纹));
  if (索引位 < 0) return { ok: false, 错误: `MEMORY.md 里找不到这条的索引行（指纹 ${指纹}）` };
  const 新条目们 = [...条目们];
  新条目们[索引位] = 命中.正文;
  const 新 = 新条目们.join('\n§\n') + '\n';
  if (字节(新) > 上限[目标]) return { ok: false, 错误: `放回去会超上限（${字节(新)}/${上限[目标]} 字节），先归档别的条目` };
  备份文件(目标);
  writeFileSync(join(运行时目录(), 目标), 新, 'utf8');
  写知识(现有.filter((x) => x.指纹 !== 指纹));
  记一笔历史();
  追加审计(审计.审计体({
    动作: 'unsink', 目标, 条目: 指纹, 条目摘要: 命中.正文,
    前字节: 字节(命中.正文), 后字节: 字节(命中.正文),
    依据: '撤回下沉', 备注: `从 KNOWLEDGE.md 放回 MEMORY.md`,
  }));
  return { ok: true, 说明: `已把 ${指纹} 放回 MEMORY.md（按需记忆里已移除）` };
}

/**
 * 写自持层（0.6.10）：细节/过程/长说明只进我们自己的层，不占宿主注入、不受宿主并库影响。
 * 这是「绕开宿主」的正式入口：写入不碰 MEMORY.md 一个字节。
 */
export function 写深层({ 内容 = '', 标题 = '', 来源 = 'memory action=deep', 会话 = '' } = {}) {
  const 正文 = String(内容 || '').trim();
  if (!正文 && !标题) return { ok: false, 错误: '内容为空' };
  const 全文 = 标题 ? `${标题}\n${正文}` : 正文;
  const 指纹 = 知识.内容指纹(全文);
  const 现有 = 析知识();
  if (现有.some((x) => x.指纹 === 指纹)) {
    return { ok: true, 指纹, 去重: true, 说明: `自持层已有相同内容（指纹 ${指纹}），未重复写入` };
  }
  现有.push({ 指纹, 全文: 知识.知识条目(指纹, 全文, { 来源 }), 正文: 全文 });
  写知识(现有);
  追加审计(审计.审计体({
    动作: 'deep-write', 目标: 'layers/knowledge.md', 条目: 指纹, 条目摘要: 全文,
    后字节: 字节(全文), 会话, 依据: '写入自持层', 备注: `来源 ${来源}；不占宿主注入`,
  }));
  const 总 = 析知识();
  return {
    ok: true, 指纹, 条数: 总.length,
    说明: `已写入自持层（${字节(全文)} 字节，不进每轮注入；memory action=search 可检索，当前共 ${总.length} 条）`,
  };
}

// ── 审计账本（0.6.7）─────────────────────────────────────────────────────────
// 「可审计」不是「有日志」：账本按哈希链串起来，改一行/删一行都能指出来。
// 每次写 / 改 / 归档 / 压缩 / 回滚都记一条，带条目指纹、前后 SHA256、字节、会话。
// 账本只存元数据（不存正文），正文始终在 MEMORY.md / archived/ 里。
const 审计单卷上限 = 800;
function 审计目录() { return join(运行时目录(), 'archived'); }
export function 审计路径() { return join(审计目录(), '审计.jsonl'); }

function 审计卷们() {
  const 目录 = 审计目录();
  if (!existsSync(目录)) return [];
  let 名 = [];
  try { 名 = readdirSync(目录); } catch { return []; }
  const 旧卷 = 名.filter((n) => /^审计-\d{4,}\.jsonl$/.test(n)).sort();
  const 活卷 = 名.includes('审计.jsonl') ? ['审计.jsonl'] : [];
  return [...旧卷, ...活卷].map((n) => join(目录, n));
}

/** 读整本账（旧卷按序 + 当前卷）；坏行跳过，由校验链暴露断点 */
export function 读审计() {
  const 出 = [];
  for (const p of 审计卷们()) {
    let 文本 = '';
    try { 文本 = readFileSync(p, 'utf8'); } catch { continue; }
    for (const 行 of 文本.split('\n')) {
      const t = 行.trim();
      if (!t) continue;
      try { 出.push(JSON.parse(t)); } catch { /* 坏行 = 链会断，校验时能看到 */ }
    }
  }
  return 出;
}

/** 追加一条审计（失败不阻断业务写入：记忆必须写得进去） */
export function 追加审计(体 = {}) {
  try {
    const 目录 = 审计目录();
    mkdirSync(目录, { recursive: true });
    const 记录们 = 审计.追加记录(读审计(), 体);
    const 记录 = 记录们[记录们.length - 1];
    writeFileSync(审计路径(), JSON.stringify(记录) + '\n', { encoding: 'utf8', flag: 'a' });
    // 单卷太长就滚存成 审计-0001.jsonl，链不断（序与 prev 跨卷继续）
    const 活卷 = 审计路径();
    let 行数 = 0;
    try { 行数 = readFileSync(活卷, 'utf8').split('\n').filter(Boolean).length; } catch { /* 读不到就不滚 */ }
    if (行数 >= 审计单卷上限) {
      let 序号 = 1;
      for (const n of (readdirSync(目录) || [])) { const m = /^审计-(\d{4,})\.jsonl$/.exec(n); if (m) 序号 = Math.max(序号, Number(m[1]) + 1); }
      renameSync(活卷, join(目录, `审计-${String(序号).padStart(4, '0')}.jsonl`));
    }
    return 记录;
  } catch (e) {
    return null;
  }
}

/** 账本概要（条数 + 链是否完整），给体检/面板一句话 */
export function 审计概要() {
  try { return 审计.账本概要(读审计()); } catch (e) { return { 条数: 0, 链: { ok: true, 条数: 0, 断点: 0, 原因: '' }, 动作计数: {}, 说明: '账本读取失败：' + String(e && e.message || e) }; }
}

/** 一条记忆的来龙去脉（凭原文或指纹） */
export function 记忆溯源(查询) {
  const 全部 = 读审计();
  const 命中 = 审计.找记录(全部, 查询);
  // 一跳扩展：replace 的备注里写着「旧条指纹 xxx」，把那条当初的写入也带出来，
  // 这样「这条记忆最早是谁写的、后来被谁改过」是一条完整链，而不是孤立的最后一条。
  const 指 = new Set();
  for (const r of 命中) for (const m of String(r.备注 || '').matchAll(/[0-9a-f]{16}/g)) 指.add(m[0]);
  const 追加命中 = 全部.filter((r) => !命中.includes(r) && 指.has(r.条目));
  const 链 = 审计.校验链(全部);
  return { ok: true, 查询: String(查询 || ''), 命中: [...命中, ...追加命中], 链, 条数: 全部.length };
}

// ── 压缩拦截（0.6.7）───────────────────────────────────────────────────────
// 「可拦截」的意思是：到 80% 别偷偷压，用户说能压才压。
// auto = 老行为（写入前自动压）；manual = 只提醒、等指令。
export function 自动压缩模式() {
  const env = String(process.env.MEMORY_DOCTOR_AUTO_COMPACT || '').toLowerCase();
  if (['off', 'manual', '0', 'false', 'no'].includes(env)) return 'manual';
  if (['auto', 'on', '1', 'true', 'yes'].includes(env)) return 'auto';
  const 配置 = 读配置();
  return 配置 && 配置.自动压缩 === 'manual' ? 'manual' : 'auto';
}

/** 设置压缩模式（panel / CLI / 用户口径都走这里） */
export function 设自动压缩模式(模式) {
  const m = String(模式 || '').toLowerCase();
  if (!['auto', 'manual'].includes(m)) return { ok: false, 错误: '模式只能是 auto（到 80% 自动压）或 manual（拦截，等你指令）' };
  写配置({ 自动压缩: m });
  return { ok: true, 模式: m, 说明: m === 'auto' ? '已恢复自动压缩：到 80% 写入前自动跑四层（仍可回滚）' : '已开启拦截：到 80% 只提醒，不自动压缩；需要时用「预览 → 压缩」或 compact undo 回滚' };
}

/** 追加一条记忆；返回 {ok, 说明, 备份?, 条数} */
export function 写记忆({ 目标 = 'MEMORY.md', 内容, 会话 = '', 依据 = '写记忆' }) {
  const 文本 = String(内容 || '').trim();
  if (!文本) return { ok: false, 错误: '内容为空' };
  const 限 = 上限[目标];
  if (!限) return { ok: false, 错误: `未知记忆文件：${目标}` };
  // 到阈值先自动压缩腾地方（0.5.7），压缩失败不影响写入
  const 压缩 = 写入前压缩(目标, 会话);
  const 现有 = 读文件(目标);
  const 条目们 = 拆条目(现有);
  const 归 = new Set(条目们.map(归一文本));
  if (归.has(归一文本(文本))) return { ok: true, 说明: '已存在相同条目，跳过（去重）', 条数: 条目们.length };
  const 新 = [...条目们, 文本].join('\n§\n') + '\n';
  const 字节数 = 字节(新);
  if (字节数 > 限) {
    return { ok: false, 错误: `${目标} 会超上限（${字节数}/${限} 字节）：先归档/合并旧条目，或把这条写短一点` };
  }
  const 备份 = 备份文件(目标);
  const 库 = 读记忆库();
  if (库) {
    库.entries.push({ content: 文本, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), target: 库目标(目标), importance: 'normal' });
    写记忆库(库);
    投影记忆库(库);
  } else {
    writeFileSync(join(运行时目录(), 目标), 新, 'utf8');
  }
  记一笔历史();
  追加审计(审计.审计体({
    动作: 'append', 目标, 条目: 审计.条目指纹(文本), 条目摘要: 文本,
    后sha256: createHash('sha256').update(新).digest('hex').slice(0, 16), 后字节: 字节数,
    会话, 依据,
    备注: `第 ${条目们.length + 1} 条（${字节数}/${限} 字节）${压缩 && 压缩.拦下 ? '；自动压缩已拦截' : ''}`,
  }));
  return { ok: true, 说明: `已追加 1 条（现 ${条目们.length + 1} 条，${字节数}/${限} 字节）${压缩 ? (压缩.拦下 ? `；${压缩.说明}` : `；写入前已自动压缩：${压缩.说明}`) : ""}`, 备份, 条数: 条目们.length + 1, 自动压缩: 压缩 || undefined };
}

/** 替换一条（按 old_text 唯一匹配） */
export function 改记忆({ 目标 = 'MEMORY.md', 旧文本, 内容, 会话 = '' }) {
  const 压缩 = 写入前压缩(目标, 会话);
  const 现 = 读文件(目标);
  const 条目们 = 拆条目(现);
  const 命中 = 条目们.map((t, i) => ({ t, i })).filter((x) => x.t.includes(旧文本 || ''));
  if (!旧文本) return { ok: false, 错误: '缺 old_text（要替换哪条）' };
  if (命中.length === 0) return { ok: false, 错误: '没有条目包含 old_text' };
  if (命中.length > 1) return { ok: false, 错误: `old_text 命中 ${命中.length} 条，请写得更具体` };
  const 新条目们 = [...条目们];
  新条目们[命中[0].i] = String(内容 || '').trim();
  const 新 = 新条目们.filter(Boolean).join('\n§\n') + '\n';
  if (字节(新) > 上限[目标]) return { ok: false, 错误: '替换后超上限，请先归档' };
  const 备份 = 备份文件(目标);
  const 库 = 读记忆库();
  if (库) {
    const 旧归 = 库归(旧文本 || '');
    const 条目 = 库.entries.find((e) => e.target === 库目标(目标) && 库归(e.content).includes(旧归));
    if (条目) { 条目.content = String(内容 || '').trim(); 条目.updated_at = new Date().toISOString(); }
    写记忆库(库);
    投影记忆库(库);
  } else {
    writeFileSync(join(运行时目录(), 目标), 新, 'utf8');
  }
  记一笔历史();
  追加审计(审计.审计体({
    动作: 'replace', 目标, 条目: 审计.条目指纹(String(内容 || '').trim()), 条目摘要: String(内容 || '').trim(),
    前sha256: createHash('sha256').update(现).digest('hex').slice(0, 16), 后sha256: createHash('sha256').update(新).digest('hex').slice(0, 16),
    前字节: 字节(现), 后字节: 字节(新), 会话, 依据: '改记忆',
    备注: `旧条指纹 ${审计.条目指纹(命中[0].t)}（${字节(现)}→${字节(新)} 字节）`,
  }));
  return { ok: true, 说明: `已替换 1 条（现 ${字节(新)}/${上限[目标]} 字节）${压缩 ? (压缩.拦下 ? `；${压缩.说明}` : `；写入前已自动压缩：${压缩.说明}`) : ""}`, 备份, 自动压缩: 压缩 || undefined };
}

/** 归档一条（按 old_text 匹配；移到 archived/，不删除） */
export function 归档一条({ 目标 = 'MEMORY.md', 旧文本, 会话 = '' }) {
  const 条目们 = 拆条目(读文件(目标));
  const 命中 = 条目们.map((t, i) => ({ t, i })).filter((x) => x.t.includes(旧文本 || ''));
  if (!旧文本) return { ok: false, 错误: '缺 old_text（要归档哪条）' };
  if (命中.length === 0) return { ok: false, 错误: '没有条目包含 old_text' };
  if (命中.length > 1) return { ok: false, 错误: `old_text 命中 ${命中.length} 条，请写得更具体` };
  // 审计由 瘦身 统一记（避免一次归档记两条）
  return 瘦身({ 文件: 目标, 序号们: [命中[0].i + 1], 确认: true });
}

/** 搜索条目 */
/**
 * 搜索记忆（0.6.7 起带「为什么命中」）。
 * 排序规则按工作记忆的直觉：精确符号 > 整句子串 > 模糊（三元组包含）。
 * 每条都返回 分数 / 命中方式 / 位置 / 理由——用户能判断「这条为什么排在前面」，
 * 而不是拿到一串看不出排序依据的行。
 */
export function 搜记忆(关键词) {
  const 查询 = String(关键词 || '').trim();
  const 词 = 查询.toLowerCase();
  const 出 = [];
  const 查三元组 = 压缩.三元组集(归一(查询));
  // 0.6.9：按需记忆（KNOWLEDGE.md）也参与检索，来源标 L2
  const 源们 = ['MEMORY.md', 'USER.md'];
  for (const 文件 of 源们) {
    const 条目们 = 拆条目(读文件(文件));
    条目们.forEach((t, i) => {
      const 低 = t.toLowerCase();
      const 序 = i + 1;
      if (!词) { 出.push({ 文件, 序号: 序, 文本: t, 字节: 字节(t), 分数: 0, 命中: '全部', 位置: 0, 理由: '未给关键词：列出全部' }); return; }
      if (低 === 词) {
        出.push({ 文件, 序号: 序, 文本: t, 字节: 字节(t), 分数: 1, 命中: '直接命中', 位置: 0, 理由: '整条与查询逐字相同' });
        return;
      }
      const 位置 = 低.indexOf(词);
      if (位置 >= 0) {
        // 覆盖率：查询占这条的比例越高，越像「就是这条」
        const 覆盖 = 词.length / Math.max(1, 低.length);
        const 是符号 = /[A-Za-z0-9_.:\/-]{3,}/.test(查询) && 查询.length >= 4;
        const 分数 = Math.min(0.95, 0.6 + 覆盖 * 0.2 + (是符号 ? 0.1 : 0));
        出.push({ 文件, 序号: 序, 文本: t, 字节: 字节(t), 分数: Math.round(分数 * 100) / 100, 命中: 是符号 ? '精确符号' : '字面命中', 位置, 理由: `在正文第 ${位置 + 1} 个字符处命中${是符号 ? '（含路径/包名/错误标识，按精确符号优先）' : ''}` });
        return;
      }
      const 分 = 压缩.包含相似度(查三元组, 压缩.三元组集(归一(t)));
      if (分 > 0) {
        出.push({ 文件, 序号: 序, 文本: t, 字节: 字节(t), 分数: Math.round(Math.min(0.55, 分 * 0.55) * 100) / 100, 命中: '联想命中', 位置: -1, 理由: `字面不完全一致，三元组包含度 ${Math.round(分 * 100)}%（换措辞/换语序时用）` });
      }
    });
  }
  // 按需记忆（L2）同样参与：来源写 L2，命中方式与分数规则一致
  for (const x of 析知识()) {
    const 低 = x.正文.toLowerCase();
    if (!词) continue;
    if (低.includes(词)) {
      const 位置 = 低.indexOf(词);
      出.push({ 文件: 'KNOWLEDGE.md', 序号: 0, 身份: x.指纹, 文本: x.正文, 字节: 字节(x.正文), 分数: 0.9, 命中: '直接命中', 位置, 理由: `在按需记忆里命中（指纹 ${x.指纹}）` });
      continue;
    }
    const 分 = 压缩.包含相似度(查三元组, 压缩.三元组集(归一(x.正文)));
    if (分 > 0) 出.push({ 文件: 'KNOWLEDGE.md', 序号: 0, 身份: x.指纹, 文本: x.正文, 字节: 字节(x.正文), 分数: Math.round(Math.min(0.55, 分 * 0.55) * 100) / 100, 命中: '联想命中', 位置: -1, 理由: `按需记忆里三元组包含度 ${Math.round(分 * 100)}%（指纹 ${x.指纹}）` });
  }
  出.sort((a, b) => b.分数 - a.分数 || a.字节 - b.字节);
  return 出;
}

/** 文档（只读）：列出 ~/.mnemon/documents 下的 md 文件 */
export function 文档列表() {
  const 根 = join(记忆家(), 'documents');
  const 出 = [];
  const 走 = (d, 相对) => {
    let 项;
    try { 项 = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const it of 项) {
      if (it.name.startsWith('.')) continue;
      const p = join(d, it.name);
      const rel = 相对 ? 相对 + '/' + it.name : it.name;
      if (it.isDirectory()) 走(p, rel);
      else if (/\.md$/i.test(it.name)) {
        try { const st = statSync(p); 出.push({ 路径: rel, 字节: st.size, 修改时间: st.mtime.toISOString() }); } catch { /* skip */ }
      }
    }
  };
  走(根, '');
  出.sort((a, b) => (a.修改时间 < b.修改时间 ? 1 : -1));
  return { ok: true, 根, 存在: existsSync(根), 文件: 出 };
}

/** 读一篇文档（限制在 documents 根内，防目录穿越） */
export function 读文档(相对) {
  const 根 = join(记忆家(), 'documents');
  const 目标 = join(根, String(相对 || ''));
  if (!目标.startsWith(根 + '/') && 目标 !== 根) return { ok: false, 错误: '路径不合法' };
  if (!existsSync(目标)) return { ok: false, 错误: '文档不存在' };
  try {
    const st = statSync(目标);
    if (!st.isFile() || !/\.md$/i.test(目标)) return { ok: false, 错误: '只支持 Markdown 文档' };
    return { ok: true, 路径: String(相对), 内容: readFileSync(目标, 'utf8'), 字节: st.size, 修改时间: st.mtime.toISOString() };
  } catch (e) { return { ok: false, 错误: String(e && e.message || e) }; }
}

/** 归档列表：archived/ 下的备份与归档文件（给面板「归档」页） */
export function 归档列表() {
  const dir = join(运行时目录(), 'archived');
  if (!existsSync(dir)) return { ok: true, 目录: dir, 文件: [] };
  const 文件 = [];
  for (const 名 of readdirSync(dir)) {
    const p = join(dir, 名);
    let st;
    try { st = statSync(p); } catch { continue; }
    if (!st.isFile()) continue;
    const 类型 = 名.endsWith('.bak') ? '备份' : 名.endsWith('.归档.md') ? '归档条目' : '其他';
    文件.push({ 名, 类型, 字节: st.size, 修改时间: st.mtime.toISOString() });
  }
  文件.sort((a, b) => (a.修改时间 < b.修改时间 ? 1 : -1));
  return { ok: true, 目录: dir, 文件 };
}

/** 恢复一个备份到运行时文件（先给当前文件再做一份安全备份，绝不静默丢内容） */
export function 恢复归档({ 归档文件名, 文件, 确认 = false } = {}) {
  if (!归档文件名) return { ok: false, 错误: '需要提供归档文件名' };
  if (!文件) return { ok: false, 错误: '需要指定恢复到哪个文件（MEMORY.md / USER.md）' };
  if (!确认) return { ok: false, 错误: '需要确认：恢复会用归档覆盖当前文件，请确认后再带 确认=true' };
  const 源 = join(运行时目录(), 'archived', 归档文件名);
  if (!existsSync(源)) return { ok: false, 错误: `归档文件不存在：${归档文件名}` };
  const 目标 = join(运行时目录(), basename(文件));
  const 归档目录 = join(运行时目录(), 'archived');
  mkdirSync(归档目录, { recursive: true });
  const 时间 = new Date().toISOString().replace(/[:.]/g, '-');
  if (existsSync(目标)) copyFileSync(目标, join(归档目录, `${basename(文件)}.${时间}.恢复前.bak`));
  copyFileSync(源, 目标);
  const 库 = 读记忆库();
  if (库) {
    const target = 库目标(basename(文件));
    const 条目 = 拆条目(readFileSync(目标, 'utf8')).map((t) => ({ content: t, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), target, importance: 'normal' }));
    库.entries = [...库.entries.filter((e) => e.target !== target), ...条目];
    写记忆库(库);
    投影记忆库(库);
  }
  记一笔历史();
  return { ok: true, 文件: 目标, 来源: 源, 字节: statSync(目标).size, 说明: '已恢复；恢复前的当前内容另存了一份 .恢复前.bak' };
}

// ── 压缩谱系 / 恢复 / 校验（0.5.11 四层压缩的配套出口） ────────────────────
/** 列出所有压缩存档（含每层做了什么、省了多少），给面板和排查用 */
export function 压缩谱系() {
  const dir = join(运行时目录(), 'archived');
  if (!existsSync(dir)) return { ok: true, 存档: [] };
  const 出 = [];
  for (const 名 of readdirSync(dir)) {
    if (!名.startsWith('自动压缩-')) continue;
    const p = join(dir, 名, '谱系.json');
    if (!existsSync(p)) continue;
    try {
      const j = JSON.parse(readFileSync(p, 'utf8'));
      出.push({
        存档: 名, 时间: j.时间, 文件: j.文件,
        之前字节: j.之前字节, 之后字节: j.之后字节,
        层: (j.层 || []).map((x) => ({ 层: x.层, 状态: x.状态 })),
        动作数: (j.动作 || []).length,
      });
    } catch { /* 损坏的谱系跳过 */ }
  }
  出.sort((a, b) => (a.时间 < b.时间 ? 1 : -1));
  return { ok: true, 目录: dir, 存档: 出 };
}

/**
 * 从一次自动压缩的全量存档整体回滚（L0 存档：压缩前 md + memories.json）。
 * 会先把「当前内容」另存为 .恢复压缩前.bak，绝不静默丢内容。
 */
export function 恢复压缩({ 存档文件名, 确认 = false } = {}) {
  if (!存档文件名) return { ok: false, 错误: '需要提供存档文件名（archived/自动压缩-<时间>）' };
  if (!确认) return { ok: false, 错误: '需要确认：恢复会用压缩前的内容覆盖当前记忆，请确认后再带 确认=true' };
  const 源目录 = join(运行时目录(), 'archived', basename(存档文件名));
  if (!existsSync(源目录)) return { ok: false, 错误: `存档不存在：${basename(存档文件名)}` };
  let 文件 = 'MEMORY.md';
  try { 文件 = JSON.parse(readFileSync(join(源目录, '谱系.json'), 'utf8')).文件 || 文件; } catch { /* 没有谱系就按默认文件 */ }
  const 源 = join(源目录, 文件);
  if (!existsSync(源)) return { ok: false, 错误: `存档里没有 ${文件}` };
  const 归档目录 = join(运行时目录(), 'archived');
  const 时间 = new Date().toISOString().replace(/[:.]/g, '-');
  const 目标 = join(运行时目录(), 文件);
  const 备份 = join(归档目录, `${文件}.${时间}.恢复压缩前.bak`);
  if (existsSync(目标)) copyFileSync(目标, 备份);
  copyFileSync(源, 目标);
  // 记忆库：优先用同存档里的 memories.json（与压缩前 md 一致），再重新投影
  let 库恢复 = false;
  const 库存 = join(源目录, 'memories.json');
  if (existsSync(库存) && existsSync(库路径())) {
    try {
      copyFileSync(库路径(), join(归档目录, `memories.${时间}.恢复压缩前.bak`));
      copyFileSync(库存, 库路径());
      库恢复 = true;
      const 库 = 读记忆库();
      if (库) 投影记忆库(库);
    } catch { 库恢复 = false; }
  }
  记一笔历史();
  追加审计(审计.审计体({
    动作: 'undo-compact', 目标: 文件, 条目摘要: basename(存档文件名),
    前sha256: createHash('sha256').update(existsSync(备份) ? readFileSync(备份, 'utf8') : '').digest('hex').slice(0, 16),
    后sha256: createHash('sha256').update(readFileSync(目标, 'utf8')).digest('hex').slice(0, 16),
    后字节: statSync(目标).size, 依据: '恢复压缩', 备注: `回滚到 ${basename(存档文件名)}；恢复前内容存 ${basename(备份)}`,
  }));
  try { writeFileSync(join(源目录, '撤销.json'), JSON.stringify({ 时间: new Date().toISOString(), 存档: basename(存档文件名), 备份: basename(备份) }, null, 2) + '\n', 'utf8'); } catch { /* 标记失败不影响回滚 */ }
  return {
    ok: true, 文件: 目标, 来源: 源, 备份, 记忆库已恢复: 库恢复,
    说明: `已回滚到 ${basename(存档文件名)} 的压缩前状态；恢复前的当前内容另存为 ${basename(备份)}${库恢复 ? '，memories.json 也已还原' : ''}`,
  };
}

/**
 * 撤销「上一次压缩」——不用记存档文件名，直接回滚最近一次还生效的压缩。
 * 已撤销过的存档会写 撤销.json 并被跳过，所以连点两次不会来回倒。
 */
export function 撤销压缩({ 存档文件名 = '', 确认 = false } = {}) {
  const 时间 = new Date().toISOString();
  if (!确认) {
    const 最近 = 最近可撤销存档();
    if (!最近) return { ok: false, 错误: '没有可撤销的压缩存档（还没压过，或都已撤销）' };
    return {
      ok: false, 需要确认: true, 存档: 最近.名, 时间: 最近.时间,
      错误: `需要确认：把 ${最近.名}（${最近.时间}）压下来的内容整份放回去，会覆盖当前记忆；确认后带 确认=true 再调`,
    };
  }
  let 名 = 存档文件名 ? basename(存档文件名) : (最近可撤销存档() || {}).名;
  if (!名) return { ok: false, 错误: '没有可撤销的压缩存档' };
  const 目录 = join(运行时目录(), 'archived', 名);
  if (existsSync(join(目录, '撤销.json'))) return { ok: false, 错误: `${名} 已经撤销过了（撤销不会撤销撤销，避免来回倒）` };
  const r = 恢复压缩({ 存档文件名: 名, 确认: true });
  return r.ok ? { ...r, 撤销的存档: 名, 时间: 时间 } : r;
}

/** 找最近一次「还没被撤销」的压缩存档 */
export function 最近可撤销存档() {
  const 根 = join(运行时目录(), 'archived');
  if (!existsSync(根)) return null;
  let 目录们 = [];
  try { 目录们 = readdirSync(根).filter((n) => n.startsWith('自动压缩-')).sort(); } catch { return null; }
  for (let i = 目录们.length - 1; i >= 0; i--) {
    const 目录 = join(根, 目录们[i]);
    if (!existsSync(join(目录, '谱系.json'))) continue;
    if (existsSync(join(目录, '撤销.json'))) continue;
    let 时间 = '';
    try { 时间 = JSON.parse(readFileSync(join(目录, '谱系.json'), 'utf8')).时间 || ''; } catch { /* 坏谱系跳过 */ }
    return { 名: 目录们[i], 时间, 路径: 目录 };
  }
  return null;
}

/** 预览压缩：只算不写，返回将要发生什么（可拦截的下半句：先看再压） */
export function 预览压缩({ 文件 = 'MEMORY.md', 阈值 = 自动压缩阈值 } = {}) {
  const 报告 = 自动压缩({ 文件, 阈值, 预览: true });
  return {
    ok: true,
    文件,
    触发: 报告.触发,
    之前字节: 报告.之前字节,
    之后字节: 报告.之后字节,
    限: 上限[文件],
    百分比: 上限[文件] ? Math.round((报告.之后字节 / 上限[文件]) * 100) : 0,
    动作: 报告.动作,
    层: 报告.层,
    说明: 报告.说明,
    预览: true,
  };
}

/** 校验一次压缩存档是否完整可恢复（全量 md、逆变换、落盘 SHA256、层快照） */
export function 校验压缩({ 存档文件名 } = {}) {
  if (!存档文件名) return { ok: false, 错误: '需要提供存档文件名' };
  const 目录 = join(运行时目录(), 'archived', basename(存档文件名));
  if (!existsSync(目录)) return { ok: false, 错误: `存档不存在：${basename(存档文件名)}` };
  const 检查 = [];
  const 加 = (项, ok, 说明 = '') => 检查.push({ 项, ok, 说明 });
  let 谱系 = null;
  try { 谱系 = JSON.parse(readFileSync(join(目录, '谱系.json'), 'utf8')); 加('谱系.json', true); } catch { 加('谱系.json', false, '缺失或损坏'); }
  const 文件 = 谱系?.文件 || 'MEMORY.md';
  加(`全量存档 ${文件}`, existsSync(join(目录, 文件)), '压缩前原文');
  let 逆 = null;
  try { 逆 = JSON.parse(readFileSync(join(目录, '逆变换.json'), 'utf8')); 加('逆变换.json', true, `L1 ${ (逆.L1 || []).length } 条 / L2 ${ (逆.L2 || []).length } 条`); }
  catch { 加('逆变换.json', false, '缺失或损坏'); }
  for (const x of (逆?.L2 || [])) {
    const p = join(目录, x.路径);
    if (!existsSync(p)) { 加(`落盘 ${x.路径}`, false, '文件缺失'); continue; }
    let 一致 = false;
    try { 一致 = 压缩.校验落盘(readFileSync(p, 'utf8'), x.sha256); } catch { /* 读失败 */ }
    加(`落盘 ${x.路径}`, 一致, 一致 ? 'SHA256 一致' : 'SHA256 不一致');
  }
  const 快照数 = existsSync(join(目录, '层快照')) ? readdirSync(join(目录, '层快照')).length : 0;
  加('层快照', 快照数 > 0, `${快照数} 份`);
  const 可恢复 = 检查.every((x) => x.ok) && !!谱系;
  return { ok: true, 可恢复, 检查, 谱系: 谱系 ? { 时间: 谱系.时间, 层: 谱系.层 } : null };
}

/** 读一份压缩核对报告：指定存档，或最近一次（面板/CLI 共用） */
export function 压缩报告({ 存档文件名 = '', 最近 = false } = {}) {
  const 根 = join(运行时目录(), 'archived');
  let 名 = 存档文件名 ? basename(存档文件名) : '';
  if (!名 || 最近) {
    let 目录们 = [];
    try { 目录们 = readdirSync(根).filter((n) => n.startsWith('自动压缩-')).sort(); } catch { /* 没有归档 */ }
    for (let i = 目录们.length - 1; i >= 0; i--) {
      if (existsSync(join(根, 目录们[i], '压缩报告.json'))) { 名 = 目录们[i]; break; }
    }
  }
  if (!名) return { ok: false, 错误: '还没有压缩核对报告（记忆到 80% 自动压缩后才会生成）' };
  const 目录 = join(根, 名);
  const 路径 = join(目录, '压缩报告.json');
  if (!existsSync(路径)) return { ok: false, 错误: `存档 ${名} 没有压缩核对报告（可能是 0.6.0 之前的压缩）` };
  try {
    return { ok: true, 报告: JSON.parse(readFileSync(路径, 'utf8')), 路径, md: join(目录, '压缩报告.md'), 存档: 名 };
  } catch (e) {
    return { ok: false, 错误: '报告损坏：' + String(e && e.message || e) };
  }
}

/** 纯文本摘要（给 /记忆 命令用） */
export function 摘要文本(r) {
  const 行 = [];
  行.push(`深鲸记忆体检 · ${r.家目录}`);
  for (const [名, 档] of Object.entries(r.文件)) {
    行.push(`  ${名}: ${档.大小}/${档.上限} 字节（${档.百分比}%，${档.条目数} 条）`);
  }
  行.push(`  标记：${Object.entries(r.摘要.标记计数).map(([k, v]) => `${k} ${v}`).join(' · ') || '无'}`);
  for (const s of r.建议) 行.push(`  → ${s}`);
  return 行.join('\n');
}

/** 热记忆：每轮塞进 system prompt 的记忆正文（没人写就是空，不占预算） */
export function 热记忆文本(选项 = {}) {
  const 预算 = 选项.预算 || 6000; // 本段最多占多少字符，防止把上下文吃光
  const 块 = [];
  const 源 = [
    ['MEMORY.md', '项目 / 环境记忆'],
    ['USER.md', '用户画像'],
  ];
  for (const [名, 标题] of 源) {
    const 文本 = 读文件(名).trim();
    if (!文本) continue;
    块.push(`## ${标题}（${名}）\n${文本}`);
  }
  if (!块.length) return '';
  let 正文 = 块.join('\n\n');
  if (正文.length > 预算) 正文 = 正文.slice(0, 预算) + '\n…（记忆过长，已截断；请用「记忆体检」归档旧条目）';

  const 目录 = 运行时目录();
  const 协议 = [
    '',
    '## 记忆维护协议（dsh-memory-doctor）',
    `- 记忆文件：\`${目录}/MEMORY.md\`（上限 ${上限['MEMORY.md']} 字节）、\`${目录}/USER.md\`（上限 ${上限['USER.md']} 字节）`,
    '- 写入：优先用 `memory` 工具（action=append/replace/remove/search/stats）；也可直接改文件；条目之间用单独一行 `§` 分隔；已有的别重复写',
    '- 该写：用户明确的偏好/纠正、项目稳定事实、决策与理由、可复用教训',
    '- 不该写：临时进度、一次性任务、问句、猜测、随手可查的东西',
    '- 预算：70% 会提醒；到 80% 会**自动跑四层压缩**（L1 无损折叠 → L2 超大条目落盘 → L3 按优先级驱逐 → L4 到阈值才摘要），每层原文与逆变换都进 archived/，可整份回滚；也可用 memory action=compact 手动触发。手写条目控制在一两句、≤250 字节。',
  ].join('\n');
  return 正文 + 协议;
}

const 回 = (res, code, obj) => {
  const 体 = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(体) });
  res.end(体);
};

async function 读请求体(req) {
  const 块 = [];
  for await (const c of req) 块.push(c);
  const 文 = Buffer.concat(块).toString('utf8');
  return 文 ? JSON.parse(文) : {};
}

/**
 * 是否开启「每轮热记忆注入」。
 * 优先级：MEMORY_DOCTOR_INJECT=0/1（显式）> ~/.mnemon/doctor.json {inject:true/false} > 默认开启。
 *
 * 2026-11-12 改：原来检测到 dsh-mnemon 就自动让位（默认不注入）。用户明确纠正——
 * 装了我们却默认不生效，等于主动放弃机会；应该默认接管，冲突让用户看得见、可一键切走。
 * 现在只在用户显式关闭（env 或 doctor.json）时才不注入；冲突提示在面板顶部。
 */
export function 注入是否开启() {
  const env = process.env.MEMORY_DOCTOR_INJECT;
  if (env === '0') return false;
  if (env === '1') return true;
  try {
    const cfg = JSON.parse(readFileSync(join(记忆家(), 'doctor.json'), 'utf8'));
    if (cfg && typeof cfg.inject === 'boolean') return cfg.inject;
  } catch {
    /* 没有配置文件就继续判断 */
  }
  return true;
}

export const inject = ['commands', 'webServer', 'tools', 'agents'];

export function apply(ctx) {
  // ① 热记忆：每轮 system prompt 里带上一段「记忆正文 + 维护协议」
  //    MEMORY_DOCTOR_INJECT=0 可关掉注入（和别的记忆插件同时装时用，避免重复注入）
  try {
    if (注入是否开启() && typeof ctx.inject === 'function') {
      ctx.inject(['systemPrompt'], (prompted) => {
        const sp = prompted && typeof prompted.get === 'function' ? prompted.get('systemPrompt') : prompted;
        if (sp && typeof sp.section === 'function') {
          sp.section({
            name: 'dsh-memory-doctor:hot-memory',
            order: 120,
            text: () => 热记忆文本(),
          });
        }
      });
    }
  } catch (e) {
    // 注入失败不影响体检/面板
  }

  // 命令：/记忆 —— 一句话看记忆健康度
  if (ctx.commands && typeof ctx.commands.register === 'function') {
    ctx.commands.register({
      name: 'memory',
      description: '深鲸记忆体检：看记忆膨胀/重复/该归档的条目（/memory）',
      handler: () => 摘要文本(体检()),
    });
  }

  // 工具：memory（DSH 工具总线；没有 tools 服务时静默跳过）
  if (ctx.tools && typeof ctx.tools.register === 'function') {
    const 注册工具 = async () => {
      try {
        const { defineTool } = await import('@deepseek-ai/dsh-tools');
        const 文本输出 = { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: String(v) }] };
        ctx.tools.register(defineTool({
          name: 'memory',
          description: '读写深鲸记忆（MEMORY.md 项目/环境记忆、USER.md 用户画像）。action=read 查看；append 追加（自动去重、写前备份、到 80% 按模式压缩、超上限拒绝）；replace 按 old_text 唯一匹配替换；remove 按 old_text 归档（不删除）；search 搜索（每条给命中方式：直接命中/精确符号/字面命中/联想命中，带分数与理由）；stats 看用量；compact 跑四层压缩（加 dry_run=true 只预览不写，加 undo=true 撤销上次压缩）；audit 看审计账本（哈希链 + 每条记忆的出处；带 old_text/content 可查单条来龙去脉）。每笔写入都记账，可核对来源。',
          parameters: {
            action: { type: 'string', description: 'read | append | replace | remove | search | stats | compact | audit | sink | deep', required: true },
            target: { type: 'string', description: 'memory（默认）| user' },
            content: { type: 'string', description: 'append/replace 的新内容（audit 时也当查询词）' },
            old_text: { type: 'string', description: 'replace/remove 用于定位旧条目的唯一片段；audit 时查该条来龙去脉' },
            query: { type: 'string', description: 'search / audit 关键词' },
            dry_run: { type: 'boolean', description: 'compact 时只预览，不写任何东西' },
            undo: { type: 'boolean', description: 'compact 时撤销上一次压缩（把压缩前整份放回去）' },
            confirm: { type: 'boolean', description: 'undo / sink undo 需要确认，第二次调用带 true' },
          },
          output: 文本输出,
          isConcurrencySafe: () => false,
          timeoutMs: 30_000,
          execute: async (args, exec) => {
            const 目标 = args?.target === 'user' ? 'USER.md' : 'MEMORY.md';
            const 动作 = args?.action;
            // 会话出处：审计里要能指到「哪次会话写的」
            const 会话 = (exec && exec.agent && exec.agent.session && exec.agent.session.id) || '';
            if (动作 === 'read' || 动作 === 'stats') {
              const r = 体检();
              const 行 = [`记忆用量（${目标 === 'USER.md' ? 'USER' : 'MEMORY'} 视角）`];
              for (const [名, 档] of Object.entries(r.文件)) 行.push(`- ${名}：${档.大小}/${档.上限} 字节（${档.百分比}%，${档.条目数} 条）`);
              行.push('', '标记：' + (Object.entries(r.摘要.标记计数).map(([k, v]) => `${k} ${v}`).join(' · ') || '无'));
              for (const s of r.建议) 行.push('- ' + s);
              return 行.join('\n');
            }
            if (动作 === 'search') {
              const 命中 = 搜记忆(args?.query || '');
              if (!命中.length) return '没有匹配的记忆条目（可换更短的词，或只留路径/包名这类标识符）';
              return 命中.slice(0, 20).map((x) => `${x.文件} #${x.序号}［${x.命中} ${Math.round(x.分数 * 100)}%］${x.文本.slice(0, 110)}\n    ↳ ${x.理由}`).join('\n');
            }
            if (动作 === 'append') {
              const r = 写记忆({ 目标, 内容: args?.content, 会话 });
              return r.ok ? r.说明 : '失败：' + r.错误;
            }
            if (动作 === 'replace') {
              const r = 改记忆({ 目标, 旧文本: args?.old_text, 内容: args?.content, 会话 });
              return r.ok ? r.说明 : '失败：' + r.错误;
            }
            if (动作 === 'remove') {
              const r = 归档一条({ 目标, 旧文本: args?.old_text, 会话 });
              return r.ok ? `已归档 1 条（${r.归档条数} 条到 ${r.归档文件}）` : '失败：' + r.错误;
            }
            if (动作 === 'compact') {
              if (args?.undo) {
                const r = 撤销压缩({ 确认: !!args?.confirm });
                return r.ok ? r.说明 : (r.需要确认 ? r.错误 + '（再调一次带 confirm=true）' : '失败：' + r.错误);
              }
              if (args?.dry_run) {
                const r = 预览压缩({ 文件: 目标 });
                if (!r.触发) return r.说明 || `未到压缩线（当前 ${r.之前字节}/${r.限} 字节），无需压缩`;
                const 层们 = r.层.map((x) => `- ${x.层}：${x.状态}`).join('\n');
                return `${r.说明}\n${层们}`;
              }
              const r = 自动压缩({ 文件: 目标, 会话 });
              return r.说明 || '无需压缩';
            }
            if (动作 === 'deep') {
              const r = 写深层({ 内容: String(args?.content || ''), 标题: String(args?.old_text || ''), 来源: 'memory action=deep', 会话 });
              return r.ok ? r.说明 : '失败：' + r.错误;
            }
            if (动作 === 'sink') {
              if (args?.undo) {
                const r = 恢复下沉({ 指纹: String(args?.old_text || args?.content || '').trim(), 确认: !!args?.confirm });
                return r.ok ? r.说明 : (r.需要确认 ? r.错误 + '（再调一次带 confirm=true）' : '失败：' + r.错误);
              }
              const r = 下沉条目({ 目标, 旧文本: args?.old_text || args?.content, 会话 });
              return r.ok ? r.说明 : '失败：' + r.错误;
            }
            if (动作 === 'audit') {
              const 概要 = 审计概要();
              const 查 = String(args?.old_text || args?.content || args?.query || '').trim();
              if (查) {
                const r = 记忆溯源(查);
                if (!r.命中.length) return `账本里没有和「${查.slice(0, 30)}」相关的记录（指纹 ${审计.条目指纹(查)}）\n${概要.说明}`;
                const 行 = [`这条记忆的来龙去脉（${r.命中.length} 条记录）`, ''];
                for (const x of r.命中.slice(-15)) {
                  行.push(`${x.时间} · ${x.动作} · ${x.目标}${x.会话 ? ' · ' + x.会话.slice(0, 18) : ''}`);
                  if (x.备注) 行.push(`    ${x.备注}`);
                  if (x.前字节 || x.后字节) 行.push(`    字节 ${x.前字节} → ${x.后字节} · sha ${x.前sha256 || '-'} → ${x.后sha256 || '-'}`);
                }
                行.push('', 概要.说明);
                return 行.join('\n');
              }
              const 记录们 = 读审计();
              const 行 = [概要.说明, `动作分布：${Object.entries(概要.动作计数).map(([k, v]) => k + ' ' + v).join(' · ') || '无'}`];
              for (const x of 记录们.slice(-8).reverse()) {
                行.push(`- ${x.时间.slice(0, 19).replace('T', ' ')} ［${x.动作}］${x.目标 || ''}${x.条目摘要 ? ' · ' + x.条目摘要.slice(0, 40) : ''}${x.会话 ? '（' + x.会话.slice(0, 14) + '…）' : ''}`);
              }
              if (记录们.length > 8) 行.push(`…（只列最近 8 条，共 ${记录们.length} 条）`);
              return 行.join('\n');
            }
            return '未知 action，可用：read / append / replace / remove / search / stats / compact / audit';
          },
          presentCall: (args) => ({ card: 'generic', kind: args?.action === 'read' || args?.action === 'search' || args?.action === 'stats' ? 'read' : 'write', title: `深鲸记忆 · ${args?.action || ''}` }),
        }));
      } catch (e) {
        // 没有 @deepseek-ai/dsh-tools（非完整宿主）时不影响面板/体检
      }
    };
    注册工具();
  }

  // 工具：work_item —— 工作项账本（对应 dsh-superagent 的 Ticket/Mandate 最小集）
  // 边界：工单管「现在」（谁发起/凭什么/到哪步/卡在等谁），记忆管「以后」（结论/教训/偏好）。
  if (ctx.tools && typeof ctx.tools.register === 'function') {
    const 注册工作项工具 = async () => {
      try {
        const { defineTool } = await import('@deepseek-ai/dsh-tools');
        const 文本输出 = { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: String(v) }] };
        const 拆链接 = (v) => String(v || '').split(/[\n,，]/).map((x) => x.trim()).filter(Boolean).slice(0, 10);
        ctx.tools.register(defineTool({
          name: 'work_item',
          description: '工作项账本：把「正在做的事」从聊天记录里拎出来。工单管现在、记忆管以后——工作项只存任务状态，不存知识结论；结项时给的 lesson 会自动写进 MEMORY.md。action=create 新建（mode=observe 表示只记录不动手）；list 列（可按 stage/mode 过滤）；update 改范围/授权依据/计划动作/链接；move 换阶段（open/working/awaiting-person/awaiting-review/done/stopped/failed，非法迁移会被拒）；confirm 人工确认「观察→执行」；close 结项（result=done/stopped/failed，可选 lesson）。',
          parameters: {
            action: { type: 'string', description: 'create | list | update | move | claim | confirm | close', required: true },
            id: { type: 'string', description: '工作项 id（create 之后返回；update/move/confirm/close 必填）' },
            title: { type: 'string', description: 'create/update：标题（≤120 字）' },
            mode: { type: 'string', description: 'create：observe（只记录）/ auto（可动手），默认 auto' },
            scope: { type: 'string', description: 'create/update：这件事允许做到什么范围（越界就停）' },
            mandate: { type: 'string', description: 'create/update：授权依据（谁让做的、依据哪条规则/日程）' },
            planned_action: { type: 'string', description: 'create/update：observe 模式下「本会做什么」的记录' },
            links: { type: 'string', description: 'create/update：相关链接或产物路径，逗号/换行分隔' },
            stage: { type: 'string', description: 'move：目标阶段' },
            note: { type: 'string', description: 'move/claim/confirm：备注（会写进 history）' },
            owner: { type: 'string', description: 'claim：执行者（谁在跑，写会话/agent/人的名字）' },
            result: { type: 'string', description: 'close：done / stopped / failed，默认 done' },
            lesson: { type: 'string', description: 'close：结项结论/教训（≤500 字；写了就自动追加到 MEMORY.md）' },
            filter_stage: { type: 'string', description: 'list：按阶段过滤' },
            filter_mode: { type: 'string', description: 'list：按模式过滤（observe/auto）' },
            limit: { type: 'number', description: 'list：最多返回几条，默认 20' },
          },
          output: 文本输出,
          isConcurrencySafe: () => false,
          timeoutMs: 15_000,
          execute: async (args) => {
            const 动作 = String(args?.action || '');
            const 行 = [];
            if (动作 === 'create') {
              const r = 建工作项({
                标题: args?.title, 模式: args?.mode || 'auto', 范围: args?.scope,
                授权依据: args?.mandate, 计划动作: args?.planned_action, 链接: 拆链接(args?.links),
                执行者: args?.owner || '',
              });
              if (!r.ok) return '创建失败：' + r.错误;
              return `已建工作项 ${r.item.id}（${r.item.mode === 'observe' ? '观察模式：只记录、不动手' : '执行模式'}）\n标题：${r.item.title}`;
            }
            if (动作 === 'list') {
              const 项 = 列工作项({
                阶段: args?.filter_stage || undefined, 模式: args?.filter_mode || undefined,
                限制: Number(args?.limit) || 20,
              });
              const 统 = 统计工作项();
              if (!项.length) return '没有匹配的工作项。';
              行.push(`工作项 ${项.length} 条（总数 ${统.总数}；进行中 ${统.进行中}、待人工 ${统.待人工}、待评审 ${统.待评审}、观察中 ${统.观察中}、近七天成 ${统.近七天成}）`);
              for (const it of 项) {
                行.push(`- ${it.id} ［${阶段中文[it.stage] || it.stage}］${it.title}${it.mode === 'observe' ? '（观察）' : ''}`);
                行.push(`    执行者：${it.owner || '未认领（没人跑）'}`);
                if (it.mandate) 行.push(`    授权：${it.mandate}`);
                if (it.scope) 行.push(`    范围：${it.scope}`);
                if (it.links && it.links.length) 行.push('    链接：' + it.links.join(' · '));
              }
              return 行.join('\n');
            }
            if (!args?.id) return '缺少 id。';
            if (动作 === 'update') {
              const r = 更新工作项(args.id, {
                标题: args?.title, 范围: args?.scope, 授权依据: args?.mandate,
                计划动作: args?.planned_action,
                链接: args?.links === undefined ? undefined : 拆链接(args?.links),
              });
              return r.ok ? `已更新 ${r.item.id}` : '更新失败：' + r.错误;
            }
            if (动作 === 'claim') {
              const r = 认领工作项(args.id, args?.owner || '', args?.note || '');
              return r.ok ? `${r.item.id} 已认领：${r.item.owner}（阶段：${阶段中文[r.item.stage] || r.item.stage}）` : '认领失败：' + r.错误;
            }
            if (动作 === 'move') {
              const r = 移阶段(args.id, args?.stage, args?.note || '');
              return r.ok ? `${r.item.id} → ［${阶段中文[r.item.stage] || r.item.stage}］${r.说明 ? '（' + r.说明 + '）' : ''}` : '移动失败：' + r.错误;
            }
            if (动作 === 'confirm') {
              const r = 确认工作项(args.id, args?.note || '');
              return r.ok ? `${r.item.id} 已确认：观察 → 执行${r.item.stage ? '（当前阶段：' + (阶段中文[r.item.stage] || r.item.stage) + '）' : ''}` : '确认失败：' + r.错误;
            }
            if (动作 === 'close') {
              const r = 结项工作项(args.id, { 结果: args?.result || 'done', 教训: args?.lesson || '', 备注: args?.note || '' });
              if (!r.ok) return '结项失败：' + r.错误;
              return `${r.item.id} 已结项（${阶段中文[r.item.stage] || r.item.stage}）` + (r.记忆 ? `；记忆：${r.记忆}` : '');
            }
            return '未知 action，可用：create / list / update / move / confirm / close';
          },
          presentCall: (args) => ({ card: 'generic', kind: args?.action === 'list' ? 'read' : 'write', title: `工作项 · ${args?.action || ''}` }),
        }));
      } catch (e) {
        // 没有 @deepseek-ai/dsh-tools（非完整宿主）时不影响面板/体检
      }
    };
    注册工作项工具();
  }

  // HTTP：面板用
  if (ctx.webServer && typeof ctx.webServer.register === 'function') {
    const handler = async (req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      const p = u.pathname;
      try {
        if (p === `${ROUTE}/api/audit` && req.method === 'GET') {
          const 结果 = 体检();
          const 对比 = 对比上次();
          记录历史({ 时间: new Date().toISOString(), MEMORY字节: 结果.文件['MEMORY.md'].大小, USER字节: 结果.文件['USER.md'].大小, 条目数: 结果.摘要.总条目, 标记计数: 结果.摘要.标记计数 });
          return 回(res, 200, { ok: true, 体检: 结果, 诊断: 诊断(), 对比 });
        }
        if (p === `${ROUTE}/api/live` && req.method === 'GET') {
          // 实时采样：只 stat 两个记忆文件（不解析、不落盘），供面板画动态曲线
          const 文件 = {};
          for (const 名 of ['MEMORY.md', 'USER.md']) {
            let 字节 = 0;
            try { 字节 = statSync(join(运行时目录(), 名)).size; } catch {}
            const 上限值 = 上限[名];
            文件[名] = { 字节, 上限: 上限值, 百分比: Math.min(100, Math.round((字节 / 上限值) * 1000) / 10) };
          }
          return 回(res, 200, { ok: true, 时间: new Date().toISOString(), 上限, 文件 });
        }
        if (p === `${ROUTE}/api/config` && req.method === 'GET') return 回(res, 200, { ok: true, 配置: 读配置(), 注入: 注入是否开启() });
        if (p === `${ROUTE}/api/config` && req.method === 'POST') {
          const b = await 读请求体(req);
          const 补丁 = {};
          if (typeof b.inject === 'boolean') 补丁.inject = b.inject;
          const 新 = 写配置(补丁);
          return 回(res, 200, { ok: true, 配置: 新, 注入: 注入是否开启() });
        }
        if (p === `${ROUTE}/api/report` && req.method === 'POST') return 回(res, 200, 导出诊断报告());
        if (p === `${ROUTE}/api/slim` && req.method === 'POST') {
          const b = await 读请求体(req);
          return 回(res, 200, 瘦身({ 文件: b.文件, 序号们: b.序号们, 确认: b.确认 === true }));
        }
        if (p === `${ROUTE}/api/archive` && req.method === 'GET') return 回(res, 200, 归档列表());
        if (p === `${ROUTE}/api/ignore` && req.method === 'POST') {
          const b = await 读请求体(req);
          return 回(res, 200, 设忽略({ 指纹: String(b.指纹 || ''), 恢复: b.恢复 === true }));
        }
        if (p === `${ROUTE}/api/ignored` && req.method === 'GET') return 回(res, 200, { ok: true, 忽略: 读忽略() });
        if (p === `${ROUTE}/api/message` && req.method === 'GET') {
          const sessionId = u.searchParams.get('sessionId') || '';
          const messageId = u.searchParams.get('messageId') || '';
          let 文本 = null;
          try {
            const agent = ctx.agents && typeof ctx.agents.get === 'function' ? ctx.agents.get(sessionId) : void 0;
            const events = agent && agent.session && typeof agent.session.snapshotEvents === 'function' ? agent.session.snapshotEvents() : [];
            文本 = 提取回复文本(events, messageId);
          } catch { /* 取不到就按未找到处理 */ }
          if (!文本) return 回(res, 404, { ok: false, 错误: '找不到这条回复（可能已被撤回或会话未加载）' });
          return 回(res, 200, { ok: true, 文本, 长度: 文本.length });
        }
        if (p === `${ROUTE}/api/save-message` && req.method === 'POST') {
          const b = await 读请求体(req);
          const 目标 = b.target === 'user' ? 'USER.md' : 'MEMORY.md';
          let 文本 = typeof b.text === 'string' && b.text.trim() ? b.text : null;
          if (!文本) {
            try {
              const agent = ctx.agents && typeof ctx.agents.get === 'function' ? ctx.agents.get(String(b.sessionId || '')) : void 0;
              const events = agent && agent.session && typeof agent.session.snapshotEvents === 'function' ? agent.session.snapshotEvents() : [];
              文本 = 提取回复文本(events, String(b.messageId || ''));
            } catch { /* ignore */ }
          }
          if (!文本) return 回(res, 404, { ok: false, 错误: '找不到这条回复' });
          const 截断 = 文本.length > 3000 ? 文本.slice(0, 3000) + '…（已截断）' : 文本;
          const r = 写记忆({ 目标, 内容: `会话回复（${new Date().toISOString().slice(0, 10)}）：${截断.replace(/\n{3,}/g, '\n\n')}` });
          return 回(res, r.ok ? 200 : 409, r);
        }
        // ── 工作项（2026-11-01）：工单管现在、记忆管以后 ──
        if (p === `${ROUTE}/api/works` && req.method === 'GET') {
          const 统 = 统计工作项();
          const 阶段 = u.searchParams.get('stage') || '';
          const 项 = 列工作项({ 阶段: 阶段 || undefined, 限制: Number(u.searchParams.get('limit')) || 100 });
          return 回(res, 200, { ok: true, 统计: 统, 项, 路径: 工作项路径(), 阶段中文, 模式中文 });
        }
        if (p === `${ROUTE}/api/work/create` && req.method === 'POST') {
          const b = await 读请求体(req);
          const r = 建工作项({
            标题: b.title, 模式: b.mode, 范围: b.scope, 授权依据: b.mandate,
            计划动作: b.planned_action,
            链接: String(b.links || '').split(/[\n,，]/).map((x) => x.trim()).filter(Boolean),
          });
          return 回(res, r.ok ? 200 : 400, r);
        }
        if (p === `${ROUTE}/api/work/update` && req.method === 'POST') {
          const b = await 读请求体(req);
          const r = 更新工作项(String(b.id || ''), {
            标题: b.title, 范围: b.scope, 授权依据: b.mandate, 计划动作: b.planned_action,
            链接: b.links === undefined ? undefined : String(b.links).split(/[\n,，]/).map((x) => x.trim()).filter(Boolean),
          });
          return 回(res, r.ok ? 200 : 400, r);
        }
        if (p === `${ROUTE}/api/work/claim` && req.method === 'POST') {
          const b = await 读请求体(req);
          const r = 认领工作项(String(b.id || ''), String(b.owner || ''), String(b.note || ''));
          return 回(res, r.ok ? 200 : 400, r);
        }
        if (p === `${ROUTE}/api/work/move` && req.method === 'POST') {
          const b = await 读请求体(req);
          const r = 移阶段(String(b.id || ''), String(b.stage || ''), String(b.note || ''));
          return 回(res, r.ok ? 200 : 400, r);
        }
        if (p === `${ROUTE}/api/work/confirm` && req.method === 'POST') {
          const b = await 读请求体(req);
          const r = 确认工作项(String(b.id || ''), String(b.note || ''));
          return 回(res, r.ok ? 200 : 400, r);
        }
        if (p === `${ROUTE}/api/work/close` && req.method === 'POST') {
          const b = await 读请求体(req);
          const r = 结项工作项(String(b.id || ''), {
            结果: String(b.result || 'done'), 教训: String(b.lesson || ''), 备注: String(b.note || ''),
          });
          return 回(res, r.ok ? 200 : 400, r);
        }
        if (p === `${ROUTE}/api/docs` && req.method === 'GET') return 回(res, 200, 文档列表());
        if (p === `${ROUTE}/api/doc` && req.method === 'GET') return 回(res, 200, 读文档(u.searchParams.get('path') || ''));
        if (p === `${ROUTE}/api/diff` && req.method === 'GET') return 回(res, 200, 对比上次());
        if (p === `${ROUTE}/api/ledger` && req.method === 'GET') {
          const 查 = u.searchParams.get('q') || '';
          const 概要 = 审计概要();
          const 记录们 = 读审计();
          const 命中 = 查 ? 审计.找记录(记录们, 查) : 记录们.slice(-30).reverse();
          return 回(res, 200, { ok: true, 概要, 记录: 命中.slice(-50), 模式: 自动压缩模式(), 可撤销: 最近可撤销存档() });
        }
        if (p === `${ROUTE}/api/compact-mode` && req.method === 'POST') {
          const b = await 读请求体(req);
          return 回(res, 200, 设自动压缩模式(b && b.模式));
        }
        if (p === `${ROUTE}/api/compact-preview` && req.method === 'POST') {
          const b = await 读请求体(req);
          return 回(res, 200, 预览压缩({ 文件: (b && b.文件) === 'USER.md' ? 'USER.md' : 'MEMORY.md' }));
        }
        if (p === `${ROUTE}/api/compact-undo` && req.method === 'POST') {
          const b = await 读请求体(req);
          return 回(res, 200, 撤销压缩({ 存档文件名: (b && b.存档) || '', 确认: !!(b && b.确认) }));
        }
        if (p === `${ROUTE}/api/compress-report` && req.method === 'GET') {
          const 存档 = u.searchParams.get('存档') || '';
          return 回(res, 200, 压缩报告({ 存档文件名: 存档, 最近: !存档 }));
        }
        if (p === `${ROUTE}/api/restore` && req.method === 'POST') {
          const b = await 读请求体(req);
          return 回(res, 200, 恢复归档({ 归档文件名: b.归档文件名, 文件: b.文件, 确认: b.确认 === true }));
        }
        if (p === `${ROUTE}/api/pack` && req.method === 'POST') return 回(res, 200, 导出记忆包());
        if (p === `${ROUTE}/api/pack/verify` && req.method === 'GET') {
          return 回(res, 200, 检查记忆包({ 目录: u.searchParams.get('目录') || u.searchParams.get('dir') || '' }));
        }
        if (p === `${ROUTE}/api/import` && req.method === 'POST') {
          const b = await 读请求体(req);
          return 回(res, 200, 导入记忆包({ 目录: b.目录, 确认: b.确认 === true }));
        }
        if (p === `${ROUTE}/api/cleanup-plan` && req.method === 'POST') {
          const b = await 读请求体(req);
          return 回(res, 200, 生成清理预案({ 文件: b.文件 }));
        }
        if (p === `${ROUTE}/api/badge` && req.method === 'GET') {
          const 图 = readFileSync(join(包根, 'assets', 'deepwhale-badge.png'));
          res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
          return res.end(图);
        }
        return 回(res, 404, { ok: false, 错误: '没有这个接口' });
      } catch (e) {
        return 回(res, 500, { ok: false, 错误: String(e && e.message || e) });
      }
    };
    // ⚠️ 正确 API 是 {kind,path,handler}：只给 handler 不会挂到任何路径（真机 404 的根因）
    const 注册 = () => ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler });
    if (typeof ctx.effect === 'function') ctx.effect(注册);
    else 注册();
  }
}
