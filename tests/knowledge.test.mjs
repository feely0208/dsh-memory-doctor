import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const M = await import('/Users/mac/dsh-guard/dsh-memory-doctor/lib/index.js');
const K = await import('/Users/mac/dsh-guard/dsh-memory-doctor/lib/knowledge.js');
function 家(内容){const d=fs.mkdtempSync(path.join(os.tmpdir(),'md-k-'));process.env.MEMORY_DOCTOR_HOME=d;process.env.MEMORY_DOCTOR_LAYERS=path.join(d,'layers');fs.mkdirSync(path.join(d,'runtime'),{recursive:true});if(内容)fs.writeFileSync(path.join(d,'runtime','MEMORY.md'),内容,'utf8');return d;}
let pass=0,fail=0; const ok=(m)=>{pass++;console.log(' ✅ '+m)}; const bad=(m,e)=>{fail++;console.log(' ❌ '+m+'：'+e)};
const check=(n,fn)=>{try{fn();ok(n)}catch(e){bad(n,e.message)}};

// 预算纯函数
check('预算：<80% 为 ok', ()=>assert.equal(K.预算判定(1000).级别,'ok'));
check('预算：80% 起提醒', ()=>assert.equal(K.预算判定(7000).级别,'提醒'));
check('预算：超 8192 记超预算', ()=>{const r=K.预算判定(9000);assert.equal(r.级别,'超预算');assert.match(r.说明,/下沉/)});
check('时间词只查前 40 字', ()=>{assert.equal(K.含相对时间词('今天先把索引补到 144'),true);assert.equal(K.含相对时间词('官网部署铁律：部署前必须先比 md5、确认本地线上一致、再备份、再覆盖、最后回读校验；今天只是举了一个例子来说明这件事'),false)});

// 下沉 / 检索 / 撤回 / 记账
const 长条='官网部署铁律：部署前必须确认本地源码与线上一致，否则 rsync 会静默覆盖线上内容；2026-10-12 因此丢过五处（首页导航、回顶箭头、联系页企业微信二维码、下载页插件锚点、购买页插件购买档）；改法：先比 md5，再备份，再覆盖，最后回读校验。';
const d=家([长条,'发布纪律：任何对外动作前必须先征得同意','短条目'].join('\n§\n')+'\n');
const 前=fs.readFileSync(path.join(d,'runtime','MEMORY.md'),'utf8');
const r=M.下沉条目({旧文本:'官网部署铁律',会话:'s-test'});
check('下沉成功并返回指纹', ()=>assert.ok(r.ok && /^[0-9a-f]{16}$/.test(r.指纹)));
check('MEMORY 里只剩一行索引（更短）', ()=>{
  const 后=fs.readFileSync(path.join(d,'runtime','MEMORY.md'),'utf8');
  assert.ok(后.includes('按需 '+r.指纹)); assert.ok(后.length < 前.length);
});
check('正文进了 KNOWLEDGE.md', ()=>{
  const k=fs.readFileSync(path.join(d,'layers','knowledge.md'),'utf8');
  assert.ok(k.includes('官网部署铁律') && k.includes(r.指纹));
});
check('search 能从按需记忆里找到', ()=>{
  const 命中=M.搜记忆('rsync 静默覆盖');
  assert.ok(命中.some(x=>x.文件==='KNOWLEDGE.md' && x.理由.includes(r.指纹)));
});
check('审计账本记了 sink', ()=>assert.ok(M.读审计().some(x=>x.动作==='sink' && x.依据==='下沉到按需记忆')));
check('撤回需要确认', ()=>assert.equal(M.恢复下沉({指纹:r.指纹}).需要确认,true));
check('撤回后正文回到 MEMORY', ()=>{
  const x=M.恢复下沉({指纹:r.指纹,确认:true});
  assert.ok(x.ok);
  const 后=fs.readFileSync(path.join(d,'runtime','MEMORY.md'),'utf8');
  assert.ok(后.includes('官网部署铁律')); assert.ok(!后.includes('按需 '+r.指纹));
});
check('撤回也从 KNOWLEDGE 删掉', ()=>{
  const k=fs.existsSync(path.join(d,'runtime','KNOWLEDGE.md'))?fs.readFileSync(path.join(d,'runtime','KNOWLEDGE.md'),'utf8'):'';
  assert.ok(!k.includes(r.指纹));
});
check('太短的条目不硬下沉', ()=>{
  const r2=M.下沉条目({旧文本:'短条目'});
  assert.equal(r2.ok,false); assert.match(r2.错误,/省不下来|太短|建议合并/);
});
check('同内容重复下沉只记一份（按指纹去重）', ()=>{
  // 把同一条长内容也放进 USER.md，再下沉一次 → 指纹相同，KNOWLEDGE 不应出现第二份
  const d3=家([长条].join('\n§\n')+'\n');
  fs.writeFileSync(path.join(d3,'runtime','USER.md'), 长条+'\n','utf8');
  const a=M.下沉条目({目标:'MEMORY.md',旧文本:'官网部署铁律'});
  const b=M.下沉条目({目标:'USER.md',旧文本:'官网部署铁律'});
  assert.ok(a.ok && b.ok);
  const k=fs.readFileSync(path.join(d3,'layers','knowledge.md'),'utf8');
  assert.equal((k.match(/〔L2 /g)||[]).length,1);
});

// 体检：预算与时间词
const d2=家(['今天先把索引补到 144','发布纪律：对外动作前先问用户','条目三','条目四'].join('\n§\n')+'\n');
const 体=M.体检();
check('体检带常驻预算字段', ()=>assert.ok(体.常驻 && typeof 体.常驻.预算==='number'));
check('相对时间词被标记', ()=>assert.ok(体.条目.some(e=>e.标记.includes('含相对时间词'))));

// 压缩归档时自动保全到按需记忆（真实触发：写到 80% 线以上）
{
  const 条 = [];
  for (let i = 0; i < 44; i++) 条.push(`临时进度 ${i}：今天正在跑第 ${i} 轮回归测试，这一轮覆盖了体检、压缩、搜索三个入口，日志在 /tmp/run-${i}.log，等跑完再看具体是哪一条断言挂了、是不是网络抖动，这条记录几天后就过期，留着只会每轮多花 token`);
  const d4 = 家(条.join('\n§\n') + '\n');
  let r = null;
  try { r = M.自动压缩({ 文件: 'MEMORY.md', 摘要阈值: 0.8 }); } catch (e) { bad('压缩管线不崩', e.message); }
  check('压缩后 MEMORY 被压下来', () => {
    const 后 = fs.statSync(path.join(d4, 'runtime', 'MEMORY.md')).size;
    assert.ok(后 < 8192, '压完仍 ' + 后 + ' 字节');
  });
  check('归档的正文进了按需记忆（search 能找回细节）', () => {
    const k = fs.readFileSync(path.join(d4, 'layers', 'knowledge.md'), 'utf8');
    assert.match(k, /〔L2 [0-9a-f]{16}〕/);
  });
  check('按需记忆里的条目能被 search 命中', () => {
    const 命中 = M.搜记忆('/tmp/run-3.log');
    assert.ok(命中.some((x) => x.文件 === 'KNOWLEDGE.md'));
  });
}


// 0.6.10：自持层 + 宿主托管时拒绝下沉
{
  const d5 = 家(['一条很长的规则：部署前必须先比 md5、确认本地与线上一致、再备份、再覆盖、最后回读校验，丢过五处所以你务必按这个顺序来，别图快'].join('\n§\n') + '\n');
  // 模拟宿主托管：放入 memories.json
  fs.writeFileSync(path.join(d5, 'runtime', 'memories.json'), JSON.stringify({ entries: [] }), 'utf8');
  check('宿主托管时不下沉（避免假成功）', () => {
    const r = M.下沉条目({ 旧文本: '一条很长的规则' });
    assert.equal(r.ok, false);
    assert.match(r.错误, /宿主层只读/);
  });
  check('自持层写入不碰宿主 MEMORY.md', () => {
    const 前 = fs.readFileSync(path.join(d5, 'runtime', 'MEMORY.md'), 'utf8');
    const r = M.写深层({ 内容: '细节：这次事故的日志在 /tmp/x.log，几分钟后就没用了' });
    assert.ok(r.ok);
    const 后 = fs.readFileSync(path.join(d5, 'runtime', 'MEMORY.md'), 'utf8');
    assert.equal(前, 后);
    const k = fs.readFileSync(path.join(process.env.MEMORY_DOCTOR_LAYERS, 'knowledge.md'), 'utf8');
    assert.ok(k.includes('几分钟后就没用了'));
  });
  check('自持层条目能被 search 命中', () => {
    const 命中 = M.搜记忆('几分钟后就没用了');
    assert.ok(命中.some((x) => x.文件 === 'KNOWLEDGE.md' || /knowledge\.md/.test(x.文件)));
  });
  check('体检给出瘦身候选（只建议）', () => {
    const s = M.体检();
    assert.ok(Array.isArray(s.瘦身候选));
  });
}

console.log(`\n 通过 ${pass} · 失败 ${fail}`);
process.exit(fail?1:0);
