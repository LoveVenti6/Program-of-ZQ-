const fs = require('fs');
const path = require('path');
const h = fs.readFileSync(path.join(__dirname, '../app/index.html'), 'utf8');
const ids = [...h.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
const duplicates = [...new Set(ids.filter((v, i) => ids.indexOf(v) !== i))];
if (duplicates.length) throw new Error('Duplicate IDs: ' + duplicates.join(','));
const idSet = new Set([...ids, 'chartTip']); // chartTip is created at runtime by ensureChartTip().
const refs = [...h.matchAll(/\$\('([^']+)'\)/g)].map(m => m[1]);
const missing = [...new Set(refs.filter(x => !idSet.has(x)))];
if (missing.length) throw new Error('Missing DOM IDs: ' + missing.join(','));
console.log(`${ids.length} unique IDs; ${refs.length} DOM references resolved`);
const funcs = new Set([...h.matchAll(/(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g)].map(m => m[1]));
const calls = [...h.matchAll(/on(?:click|change|input)="([A-Za-z_$][\w$]*)\(/g)].map(m => m[1]).filter(x => x !== 'if');
const absent = [...new Set(calls.filter(x => !funcs.has(x)))];
if (absent.length) throw new Error('Missing inline handlers: ' + absent.join(','));
console.log(`${calls.length} inline handlers resolved`);
const scripts = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)];
scripts.forEach((m, i) => { new Function(m[1]); console.log(`Script ${i + 1} syntax OK`); });
