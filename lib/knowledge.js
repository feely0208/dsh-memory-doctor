// 按需记忆层（L2）与常驻预算（0.6.9）
// ------------------------------------------------------------------
// 背景：MEMORY.md 是「整份每轮注入」，所以每条细节都在每一轮重复付一次 token。
// 社区里的分层记忆（dsh-memora 等）用「常驻层 ≤2KB + 其余按需检索」解决这件事。
// 我们只借这个念头，不借它的形态：
//   · 常驻层仍是 MEMORY.md / USER.md（宿主注入的那两个文件，不改成 AGENTS.md）
//   · 多出来的细节下沉到 runtime/KNOWLEDGE.md（不注入，只被 memory search 检索）
//   · 下沉/恢复全部进审计账本，可核对、可撤回
//
// 这个文件只放「纯函数」：预算、时间词、索引行、知识库解析。
// 读写文件、记账、改记忆都在 lib/index.js 里做。
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { homedir } from 'node:os';

/**
 * 我们自己的层目录（0.6.10）：**刻意放在宿主运行时目录之外**。
 * 宿主会从 memories.json 物化 runtime/MEMORY.md，并把 MEMORY.md 并回自己的库；
 * 任何放进 runtime/ 的文件都有被它当记忆读走的风险。所以自持层独立到 ~/.mnemon/layers。
 */
export function 层目录() {
  // 测试用 MEMORY_DOCTOR_LAYERS 指到临时目录，避免污染真实自持层
  return process.env.MEMORY_DOCTOR_LAYERS || join(homedir(), '.mnemon', 'layers');
}

/** 常驻层目标预算：MEMORY.md + USER.md 合计不超过这个字节数（硬上限是宿主的 10240+4096） */
export const 常驻预算 = 8192;

/** 相对时间词：常驻层里出现它们，就会让「前缀缓存」每轮都失效（且信息很快过期） */
export const 相对时间词 = /(今天|昨天|今晚|昨晚|前天|刚才|刚刚|本周|这周|上周|本月|这个月|上个月|最近两天|近两天)/;

/** 取一段文本的前 N 个字符（不按字节，够用即可） */
const 首 = (s, n = 30) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

/**
 * 常驻层是否包含「相对时间词」——只看前 40 字，避免正文里偶尔提到也误报。
 * 有时间词不代表错，但常驻层里出现就意味着：① 每轮都占 token；② 下周就过期。
 */
export function 含相对时间词(文本) {
  return 相对时间词.test(String(文本 || '').slice(0, 40));
}

/** 下沉后在 MEMORY.md 里留的索引行：必须短，且能凭指纹找回全文 */
export function 索引行(指纹, 文本) {
  // 索引行必须短：它每轮都在注入。全文靠 search 找回，所以不在这里写用法说明。
  return `〔按需 ${指纹}〕${首(文本, 20)}…`;
}

/** 知识库条目：一行头 + 正文 */
export function 知识条目(指纹, 文本, 元 = {}) {
  const 头 = `〔L2 ${指纹}〕${首(文本, 40)}`;
  const 源 = 元.来源 || '';
  return `${头}${源 ? ` · 源 ${源}` : ''}\n${String(文本 || '').trim()}`;
}

/** 从知识库文本解析出条目（用 § 分隔，与记忆文件同一种习惯） */
export function 解析知识库(文本) {
  const 条目们 = [];
  for (const 块 of String(文本 || '').split(/\n§\n/)) {
    const t = 块.trim();
    if (!t) continue;
    const m = /^〔L2 ([0-9a-f]{16})〕/.exec(t);
    if (!m) continue;
    条目们.push({ 指纹: m[1], 全文: t, 正文: t.split('\n').slice(1).join('\n').trim() });
  }
  return 条目们;
}

/** 序列化回知识库文本 */
export function 序列化知识(条目们) {
  return 条目们.map((x) => x.全文).join('\n§\n') + (条目们.length ? '\n' : '');
}

/** 内容指纹（与审计账本同一套算法：规范化后 sha256 前 16 位） */
export function 内容指纹(文本) {
  const 规范 = (s) => String(s ?? '').toLowerCase().replace(/[\s\u3000，。、；：！？,.;:!?（）()【】\[\]"'“”‘’·|—\-_/\\§]/g, '');
  return createHash('sha256').update(规范(文本)).digest('hex').slice(0, 16);
}

/**
 * 常驻预算判定：给体检/面板用一句话与百分比。
 * @returns {{用量:number, 预算:number, 百分比:number, 级别:'ok'|'提醒'|'超预算', 说明:string}}
 */
export function 预算判定(用量字节) {
  const 预算 = 常驻预算;
  const 比 = 预算 > 0 ? 用量字节 / 预算 : 0;
  const 百分比 = Math.round(比 * 100);
  if (比 > 1) {
    return { 用量: 用量字节, 预算, 百分比, 级别: '超预算', 说明: `常驻层 ${用量字节}/${预算} 字节（${百分比}%）：每轮都在为超出的部分付 token，建议把细节下沉到按需记忆（memory action=sink）` };
  }
  if (比 >= 0.8) {
    return { 用量: 用量字节, 预算, 百分比, 级别: '提醒', 说明: `常驻层已用 ${百分比}%（${用量字节}/${预算} 字节）：再写几条就该把细节下沉了` };
  }
  return { 用量: 用量字节, 预算, 百分比, 级别: 'ok', 说明: `常驻层 ${用量字节}/${预算} 字节（${百分比}%）` };
}
