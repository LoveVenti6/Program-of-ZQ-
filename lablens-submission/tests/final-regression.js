const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '../app/index.html'), 'utf8');
const between = (a, b) => {
  const i = html.indexOf(a);
  const j = html.indexOf(b, i + a.length);
  assert(i >= 0 && j > i, `Missing source section: ${a}`);
  return html.slice(i, j);
};
const ctx = vm.createContext({
  console, TextDecoder, TextEncoder, Uint8Array, Blob, Response, CompressionStream, DecompressionStream,
  URLSearchParams, Set, Math, Number, String, Array, JSON, Error, isFinite,
  btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  atob: (s) => Buffer.from(s, 'base64').toString('binary')
});
vm.runInContext('var $ = () => null; var esc = String; var MODEL_LABEL = {linear:"线性",quad:"二次",exp:"指数"};', ctx);
vm.runInContext(between('const MAX_ROWS = 100000;', 'function onFilePicked'), ctx);
vm.runInContext(between('function handleFile(file)', '/* drag & drop */'), ctx);
vm.runInContext(between('function numericColsOf(ds)', 'function makeView('), ctx);
vm.runInContext(between('function makeView(ds, numericCols)', 'function loadDataset('), ctx);
vm.runInContext(between('function minOf(', 'function toast('), ctx);
vm.runInContext(between('function getPoints()', 'function r2Level('), ctx);
vm.runInContext(between('function b64urlEncode(', 'async function openShare('), ctx);
vm.runInContext(between('function datasetFromShare(', 'async function initShareFromHash('), ctx);
vm.runInContext(between('async function initShareFromHash(', 'window.addEventListener'), ctx);
let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('PASS', name); }
  catch (e) { console.error('FAIL', name, e); process.exitCode = 1; }
}
const run = (code) => vm.runInContext(code, ctx);

test('CSV：标准表头、单位与数据', () => {
  run('globalThis.parsed = parseTable("浓度 (mg/L),吸光度\\n0.2,0.04\\n0.4,0.08\\n0.6,0.13", "a.csv")');
  assert.strictEqual(ctx.parsed.rows.length, 3);
  assert.strictEqual(ctx.parsed.columns[0].unit, 'mg/L');
  assert.strictEqual(ctx.parsed.xKey, 'c0');
  assert.strictEqual(ctx.parsed.yKey, 'c1');
});
test('CSV：仪器说明行与制表符', () => {
  run('globalThis.parsed = parseTable("Instrument: Demo\\nVersion 1\\nX\\tY\\n1\\t2\\n2\\t4\\n3\\t6", "a.txt")');
  assert.strictEqual(ctx.parsed.rows.length, 3);
  assert.strictEqual(ctx.parsed.rows[2].c1, 6);
});
test('CSV：引号、分隔符和千分位', () => {
  run('globalThis.parsed = parseTable("X,备注,Y\\n1,\\"a,b\\",\\"1,000\\"\\n2,ok,2000\\n3,ok,3000", "a.csv")');
  assert.strictEqual(ctx.parsed.rows[0].c1, 'a,b');
  assert.strictEqual(ctx.parsed.rows[0].c2, 1000);
});
test('CSV：缺测单元格按列对保留', () => {
  run('globalThis.parsed = parseTable("X,Y,Z\\n1,2,\\n2,,4\\n3,6,7\\n4,8,9", "a.csv")');
  assert.strictEqual(ctx.parsed.rows.length, 4);
  assert.strictEqual(ctx.parsed.rows[1].c1, '');
});
test('CSV：引号字段内的换行属于同一单元格', () => {
  run('globalThis.parsed = parseTable("X,Y,备注\\n1,2,\\"第一行\\n第二行\\"\\n2,4,ok\\n3,6,ok", "a.csv")');
  assert.strictEqual(ctx.parsed.rows.length, 3);
  assert.strictEqual(ctx.parsed.rows[0].c2, '第一行\n第二行');
});
test('CSV：未闭合引号明确报错', () => {
  assert.throws(() => run('parseTable("X,Y,备注\\n1,2,\\"未闭合\\n2,4,ok\\n3,6,ok", "a.csv")'), /未闭合/);
});
test('CSV：多余列不再静默丢弃', () => {
  assert.throws(() => run('parseTable("X,Y\\n1,2\\n2,4,多余\\n3,6", "a.csv")'), /多余分隔符/);
});
test('CSV：少于两个数值列时明确报错', () => {
  assert.throws(() => run('parseTable("X,标签\\n1,a\\n2,b\\n3,c", "a.csv")'), /至少需要 2 个/);
});
test('数值：Unicode 负号', () => assert.strictEqual(run('toNumber("−1.25")'), -1.25));
test('编码：UTF-16LE 自动识别', () => {
  const body = Buffer.from('X,Y\n1,2\n2,4\n3,6', 'utf16le');
  ctx.encoded = Uint8Array.from([0xFF, 0xFE, ...body]);
  run('globalThis.decoded = decodeBuffer(encoded.buffer)');
  assert.strictEqual(ctx.decoded.encoding, 'UTF-16');
  assert(ctx.decoded.text.includes('X,Y'));
});
test('编码：GBK 中文表头自动识别', () => {
  ctx.encoded = Uint8Array.from([0xC5,0xA8,0xB6,0xC8,0x2C,0xCE,0xFC,0xB9,0xE2,0xB6,0xC8,0x0A,0x31,0x2C,0x32]);
  run('globalThis.decoded = decodeBuffer(encoded.buffer)');
  assert.strictEqual(ctx.decoded.encoding, 'GBK');
  assert(ctx.decoded.text.startsWith('浓度,吸光度'));
});
test('CSV：100,001 行触发明确上限', () => {
  ctx.largeCsv = 'X,Y\n' + Array.from({length:100001}, (_,i) => `${i+1},${(i+1)*2}`).join('\n');
  assert.throws(() => run('parseTable(largeCsv, "large.csv")'), /超过 100,000 行上限/);
});
test('CSV：100,000 行在限内可解析', () => {
  ctx.hugeCsv = 'X,Y\n' + Array.from({length:100000}, (_,i) => `${i+1},${(i+1)*2}`).join('\n');
  run('globalThis.huge = parseTable(hugeCsv, "huge.csv")');
  assert.strictEqual(ctx.huge.rows.length, 100000);
  assert.strictEqual(ctx.huge.columns.length, 2);
});
test('粘贴：无表头的制表符数据自动生成列名', () => {
  run('globalThis.pasted = parseTable("1\\t2\\n2\\t4\\n3\\t6\\n4\\t8", "粘贴数据", true)');
  assert.deepStrictEqual(Array.from(ctx.pasted.columns, (c) => c.name), ['列 1', '列 2']);
  assert.strictEqual(ctx.pasted.rows.length, 4);
  assert.strictEqual(ctx.pasted.rows[3].c1, 8);
});
test('粘贴：带表头的逗号数据按列名解析', () => {
  run('globalThis.pasted = parseTable("质量,伸长\\n20,1.2\\n40,2.4\\n60,3.6", "粘贴数据", true)');
  assert.deepStrictEqual(Array.from(ctx.pasted.columns, (c) => c.name), ['质量', '伸长']);
  assert.strictEqual(ctx.pasted.rows.length, 3);
  assert.strictEqual(ctx.pasted.xKey, 'c0');
});
test('粘贴：只有一列数字时明确报错', () => {
  assert.throws(() => run('parseTable("20\\n40\\n60", "粘贴数据", true)'), /没有找到可识别的表格结构|至少需要 2 个/);
});
test('CSV：50 列可解析并选出默认 X/Y', () => {
  ctx.wideCsv = Array.from({length:50}, (_, i) => 'h' + (i + 1)).join(',') + '\n' +
    Array.from({length:4}, (_, r) => Array.from({length:50}, (_, c) => (r + 1) * (c + 1)).join(',')).join('\n');
  run('globalThis.wide = parseTable(wideCsv, "wide.csv")');
  assert.strictEqual(ctx.wide.columns.length, 50);
  assert.strictEqual(ctx.wide.xKey, 'c0');
  assert.strictEqual(ctx.wide.yKey, 'c1');
});
test('CSV：51 列触发明确上限', () => {
  ctx.tooWideCsv = Array.from({length:51}, (_, i) => 'h' + (i + 1)).join(',') + '\n' +
    Array.from({length:3}, () => Array.from({length:51}, () => '1').join(',')).join('\n');
  assert.throws(() => run('parseTable(tooWideCsv, "too-wide.csv")'), /超过 50 列上限/);
});
test('线性拟合：精确恢复系数', () => {
  run('DATA={rows:[0,1,2,3].map(x=>({x,y:2*x+1}))}; state={xKey:"x",yKey:"y",excluded:new Set()}; globalThis.fit=fitOnce("linear")');
  assert(ctx.fit.ok);
  assert(Math.abs(ctx.fit.coef.a - 2) < 1e-10);
  assert(Math.abs(ctx.fit.coef.b - 1) < 1e-10);
  assert(Math.abs(ctx.fit.r2 - 1) < 1e-12);
});
test('二次拟合：精确恢复系数', () => {
  run('DATA={rows:[-2,-1,0,1,2,3].map(x=>({x,y:3*x*x-2*x+5}))}; state={xKey:"x",yKey:"y",excluded:new Set()}; globalThis.fit=fitOnce("quad")');
  assert(ctx.fit.ok);
  assert(Math.abs(ctx.fit.coef.a - 3) < 1e-9);
  assert(Math.abs(ctx.fit.coef.b + 2) < 1e-9);
  assert(Math.abs(ctx.fit.coef.c - 5) < 1e-9);
});
test('指数拟合：恢复 a 与 b', () => {
  run('DATA={rows:[0,1,2,3,4].map(x=>({x,y:1.7*Math.exp(0.4*x)}))}; state={xKey:"x",yKey:"y",excluded:new Set()}; globalThis.fit=fitOnce("exp")');
  assert(ctx.fit.ok);
  assert(Math.abs(ctx.fit.coef.a - 1.7) < 1e-9);
  assert(Math.abs(ctx.fit.coef.b - 0.4) < 1e-9);
});
test('拟合：微小 X 量级保持稳定', () => {
  run('DATA={rows:[0,1,2,3,4].map(i=>({x:i*1e-6,y:2000000*(i*1e-6)+3}))}; state={xKey:"x",yKey:"y",excluded:new Set()}; globalThis.fit=fitOnce("linear")');
  assert(ctx.fit.ok);
  assert(Math.abs(ctx.fit.coef.a - 2000000) < 1e-4);
  assert(Math.abs(ctx.fit.coef.b - 3) < 1e-8);
});
test('拟合：排除点不参与计算', () => {
  run('DATA={rows:[0,1,2,3,4].map(x=>({x,y:2*x+1}))}; DATA.rows[2].y=100; state={xKey:"x",yKey:"y",excluded:new Set([2])}; globalThis.fit=fitOnce("linear")');
  assert.strictEqual(ctx.fit.n, 4);
  assert(Math.abs(ctx.fit.r2 - 1) < 1e-12);
});
test('拟合：指数模型拒绝非正 Y', () => {
  run('DATA={rows:[{x:1,y:1},{x:2,y:0},{x:3,y:3}]}; state={xKey:"x",yKey:"y",excluded:new Set()}; globalThis.fit=fitOnce("exp")');
  assert(!ctx.fit.ok && /大于 0/.test(ctx.fit.reason));
});
test('拟合：X 无变化时明确报错', () => {
  run('DATA={rows:[{x:1,y:1},{x:1,y:2},{x:1,y:3}]}; state={xKey:"x",yKey:"y",excluded:new Set()}; globalThis.fit=fitOnce("linear")');
  assert(!ctx.fit.ok && /没有变化/.test(ctx.fit.reason));
});
test('拟合：常量 Y 的 R² 为不可定义', () => {
  run('DATA={rows:[{x:1,y:5},{x:2,y:5},{x:3,y:5}]}; state={xKey:"x",yKey:"y",excluded:new Set()}; globalThis.fit=fitOnce("linear")');
  assert(ctx.fit.ok && ctx.fit.constantY && Number.isNaN(ctx.fit.r2));
  assert.strictEqual(ctx.fit.rmse, 0);
});
test('视图：网格与拟合曲线开关随数据集保存', () => {
  run('globalThis.view = makeView({rows:[{},{}],viewPreset:{xKey:"x",yKey:"y",showGrid:false,showFit:false}}, [{key:"x"},{key:"y"}])');
  assert.strictEqual(ctx.view.showGrid, false);
  assert.strictEqual(ctx.view.showFit, false);
});

(async () => {
  try {
    const payload = {v:1,name:'测试数据',cols:[['X','s',1],['Y','m',1]],rows:[[1,2],[2,4],[3,6]],view:{x:0,y:1,model:'linear',chart:'scatter',showGrid:false,showFit:false,excluded:[1]}};
    ctx.payload = payload;
    const restored = await vm.runInContext('(async()=>datasetFromShare(await unpackShare(await packShare(payload))))()', ctx);
    assert.strictEqual(restored.name, '测试数据');
    assert.strictEqual(restored.rows.length, 3);
    assert.strictEqual(restored.rows[2].c1, 6);
    assert.deepStrictEqual(Array.from(restored.viewPreset.excluded), [1]);
    assert.strictEqual(restored.viewPreset.showGrid, false);
    assert.strictEqual(restored.viewPreset.showFit, false);
    console.log('PASS 分享：压缩编码、解码与完整视图还原'); passed++;
    ctx.CompressionStream = undefined;
    const plainCode = await vm.runInContext('packShare(payload)', ctx);
    assert(plainCode.startsWith('js.'));
    const plainRestored = await vm.runInContext('unpackShare(plainCode)', Object.assign(ctx, {plainCode}));
    assert.strictEqual(plainRestored.rows.length, 3);
    console.log('PASS 分享：无压缩支持时使用兼容编码'); passed++;
    run('DATA={name:"开关分享",columns:[{key:"x",name:"X",type:"number"},{key:"y",name:"Y",type:"number"}],rows:[{x:1,y:2},{x:2,y:4},{x:3,y:6}]}; state={xKey:"x",yKey:"y",model:"linear",chart:"scatter",excluded:new Set(),xLabel:"",yLabel:"",showGrid:false,showFit:false}; globalThis.generatedPayload=buildSharePayload();');
    const generatedRestored = await vm.runInContext('(async()=>datasetFromShare(await unpackShare(await packShare(generatedPayload))))()', ctx);
    ctx.generatedRestored = generatedRestored;
    run('globalThis.generatedView=makeView(generatedRestored, numericColsOf(generatedRestored))');
    assert.strictEqual(ctx.generatedView.showGrid, false);
    assert.strictEqual(ctx.generatedView.showFit, false);
    console.log('PASS 分享：实际构建链接完整还原关闭的图表开关'); passed++;
    ctx.bigShare = {v:1, name:'大样本', cols:[['X','',1],['Y','',1]], rows:Array.from({length:5000}, (_, i) => [i + 1, (i + 1) * 2]), view:{x:0,y:1,model:'linear',chart:'scatter',showGrid:true,showFit:true,excluded:[]}};
    const bigRestored = await vm.runInContext('(async()=>datasetFromShare(await unpackShare(await packShare(bigShare))))()', ctx);
    assert.strictEqual(bigRestored.rows.length, 5000);
    assert.strictEqual(bigRestored.rows[4999].c1, 10000);
    console.log('PASS 分享：5,000 行数据完整往返'); passed++;
    assert.throws(() => vm.runInContext('datasetFromShare({v:1,cols:[],rows:[]})', ctx), /列数/);
    console.log('PASS 分享：畸形数据明确拒绝'); passed++;
    run('DATA={name:"长文本",columns:[{key:"x",name:"X",type:"number"},{key:"y",name:"Y",type:"number"},{key:"note",name:"备注",type:"text"}],rows:[{x:1,y:2,note:"a".repeat(121)},{x:2,y:4,note:"ok"},{x:3,y:6,note:"ok"}]}; state={xKey:"x",yKey:"y",model:"linear",chart:"scatter",excluded:new Set(),xLabel:"",yLabel:""};');
    assert.throws(() => run('buildSharePayload()'), /120 字/);
    console.log('PASS 分享：超长文本明确拒绝而非静默截断'); passed++;

    ctx.FileReader = class {
      readAsArrayBuffer(file) { this.result = new TextEncoder().encode(file.text).buffer; file.reader = this; }
    };
    ctx.fileA = {name:'a.csv',size:100,text:'X,Y\n1,2\n2,4\n3,6'};
    ctx.fileB = {name:'b.csv',size:100,text:'X,Y\n2,4\n3,6\n4,8'};
    ctx.loadedNames = [];
    run('loadDataset = ds => loadedNames.push(ds.name); setImportStatus = () => {}; toast = () => {};');
    run('handleFile(fileA); handleFile(fileB); fileB.reader.onload(); fileA.reader.onload();');
    assert.deepStrictEqual(ctx.loadedNames, ['b.csv']);
    console.log('PASS 导入：旧文件异步回调不会覆盖新数据'); passed++;
    ctx.fileC = {name:'c.csv',size:100,text:'X,Y\n1,2\n2,4\n3,6'};
    ctx.fileInvalid = {name:'invalid.xlsx',size:100,text:''};
    run('handleFile(fileC); handleFile(fileInvalid); fileC.reader.onload();');
    assert.deepStrictEqual(ctx.loadedNames, ['b.csv']);
    console.log('PASS 导入：无效新文件也会使旧读取回调失效'); passed++;
    ctx.location = {hash:'#s=old'};
    run('unpackShare = code => new Promise(resolve => { globalThis.finishOldShare = () => resolve(payload); }); loadDataset = ds => { shareLoadSeq++; loadedNames.push(ds.name); };');
    const pendingShare = vm.runInContext('initShareFromHash()', ctx);
    run('loadDataset({name:"local-new"}); finishOldShare();');
    await pendingShare;
    assert.deepStrictEqual(ctx.loadedNames, ['b.csv', 'local-new']);
    console.log('PASS 分享：旧解压回调不会覆盖更新的本地数据'); passed++;
    console.log(`\n${passed} checks passed`);
  } catch (e) { console.error('FAIL 分享异步测试', e); process.exitCode = 1; }
})();
