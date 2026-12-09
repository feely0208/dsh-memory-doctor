import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const M = await import('/Users/mac/dsh-guard/dsh-memory-doctor/lib/index.js');
let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log(' ✅ ' + m); };
const bad = (m, e) => { fail++; console.log(' ❌ ' + m + '：' + e); };
const chk = (n, fn) => { try { fn(); ok(n); } catch (e) { bad(n, e.message); } };

const 家 = fs.mkdtempSync(path.join(os.tmpdir(), 'md-p-'));
process.env.MEMORY_DOCTOR_HOME = 家;
process.env.MEMORY_DOCTOR_LAYERS = path.join(家, 'layers');
fs.mkdirSync(path.join(家, 'runtime'), { recursive: true });
fs.writeFileSync(path.join(家, 'runtime', 'MEMORY.md'), '规则一：发布前必须问用户\n§\n规则二：部署前先比 md5\n', 'utf8');

// 先写两条，制造真实的账本记录（证明才有内容可验）
M.写记忆({ 内容: '规则三：对外动作前先问用户', 会话: 't' });
M.写记忆({ 内容: '规则四：部署前先备份', 会话: 't' });

chk('审计证明导出成功', () => {
  const r = M.导出审计证明({ 目录: path.join(家, 'proof') });
  assert.ok(r.ok);
  assert.ok(fs.existsSync(path.join(r.目录, '审计证明.json')));
  assert.ok(fs.existsSync(path.join(r.目录, 'verify.mjs')));
  globalThis.__证明 = r;
});

chk('独立脚本能验证自己的账本', () => {
  const r = globalThis.__证明;
  const out = execFileSync('node', [path.join(r.目录, 'verify.mjs')], { encoding: 'utf8' });
  assert.match(out, /链完整|✅/);
});

chk('篡改记录后独立脚本会报断链', () => {
  const r = globalThis.__证明;
  const 文件 = path.join(r.目录, '审计证明.json');
  const d = JSON.parse(fs.readFileSync(文件, 'utf8'));
  d.记录[0].动作 = 'tampered';
  fs.writeFileSync(文件, JSON.stringify(d), 'utf8');
  let 输出 = '';
  try { execFileSync('node', [path.join(r.目录, 'verify.mjs')], { encoding: 'utf8' }); } catch (e) { 输出 = String(e.stdout || ''); }
  assert.match(输出, /断开/);
});

chk('记忆包带走自持层与审计账本', () => {
  M.写深层({ 内容: '细节：这次事故日志在 /tmp/x.log，几天后就没用了' });
  M.写记忆({ 内容: '新规则：部署前先比 md5', 会话: 't' });
  const r = M.导出记忆包();
  assert.ok(r.ok);
  const 清单 = r.清单.文件;
  assert.ok(Object.keys(清单).some((k) => k.startsWith('layers/')));
  assert.ok(Object.keys(清单).some((k) => k.startsWith('audit/')));
  const 检 = M.检查记忆包({ 目录: r.目录 });
  assert.ok(检.ok, JSON.stringify(检.不一致 || 检).slice(0, 120));
});

console.log(`\n 通过 ${pass} · 失败 ${fail}`);
process.exit(fail ? 1 : 0);
