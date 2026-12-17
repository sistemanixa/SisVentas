'use strict';
// Offline only. Explicit input and new output. No remote I/O or installation.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const History = require('../lib/client-history-write-rules.cjs');
const Financial = require('../lib/sale-financial-write-rules.cjs');
const {tokens} = require('../lib/rtdb-rules-expression-compact.cjs');
const financial = require('../../cotizador/sale-financial-dependencies-protocol').installed;
const INPUT = '17becd456aabb53dbf6dd339644ffa055670ebff70fb9e9fde2f26433e7748a6';
const EXPECTED = Object.freeze({
  minimal: 'be154339301ed8aaf14b56abb9bef9845dfdd9ac56a9cf50899d4f9b59114655',
  full: '90e475e70b81c3eb362165327c400b50ce651d2b14f255d9e92656ed8cc5841c'
});
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const size = value => Buffer.byteLength(JSON.stringify(value));
const service = "auth!=null&&auth.token.svLaborService===true&&auth.token.mode==='commit'";
const history = "(root.child('sv_client_history_config/ready').val()===true||root.child('sv_client_history_config/writerMode').val()==='coordinated-v1'||root.child('sv_client_history/v1/state').exists())";
const hc = 'auth.token.svClientHistoryWriterVersion===1';
const fc = 'auth.token.svSaleFinancialWriterVersion===1';

function roleGate() {
  const role = "root.child('sv_chat_roles').child(auth.uid).child('rol')";
  const perm = "root.child('sv_permisos').child("+role+".val())";
  const create = "auth.token.svFinancialAction===''&&"+perm+".child('acciones/ventas/crear').val()===true&&"+
    perm+".child('acciones/presupuestos/editar').val()===true";
  const reopen = "auth.token.svFinancialAction==='ventas.moverPresupuesto'&&auth.token.svFinancialActorRole==="+role+".val()&&"+
    "auth.token.svFinancialPermissionRevision==="+perm+".child('indiceRevision').val()&&"+
    perm+".child('acciones/ventas/moverPresupuesto').val()===true";
  return [
    service, 'auth.uid===auth.token.actorUid',
    "root.child('sv_labor_guard/mode').val()==='user'",
    "root.child('sv_labor_guard/actorUid').val()===auth.uid",
    "root.child('sv_chat_roles').child(auth.uid).child('activo').val()===true",
    role+'.isString()', perm+".child('indiceVersion').val()===2",
    perm+".child('indiceModulos/venta').val()===true",
    perm+".child('indiceModulos/presupuesto').val()===true", hc, fc,
    "root.child('sv_client_history_config/ready').val()===true",
    "root.child('sv_client_history/v1/state/ready').val()===true",
    "root.child('sv_sale_financial_dependencies/v1').exists()",
    '(('+create+')||('+reopen+'))'
  ].join('&&');
}

// Fold only consecutive child calls whose second argument is a bound key.
// The lexer isolates string literals, regexes and comments. Verify exact reversal.
function foldPath(source, path) {
  const t = tokens(source,true), changes = [];
  for (let i=0; i+9<t.length; i++) {
    if (t[i].text!=='.' || t[i+3].kind!=='string') continue;
    if (!/^'[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*'$/.test(t[i+3].text)) continue;
    const key = t[i+3].text.slice(1,-1), variable = t[i+8].text;
    if (!/^\$[A-Za-z]\w*$/.test(variable) || !path.includes(variable)) continue;
    const start = t[i].start, end = t[i+9].end;
    if (source.slice(start,end)!==".child('"+key+"').child("+variable+")") continue;
    changes.push({start,end,text:".child('"+key+"/'+"+variable+")"});
    i+=9;
  }
  let cursor=0, result='';
  for (const {start,end,text} of changes) {
    result+=source.slice(cursor,start)+text;
    cursor=end;
  }
  result+=source.slice(cursor);
  let saved=0, reversed='';
  cursor=0;
  for (const {start,end,text} of changes) {
    const offset=start-saved;
    assert.equal(result.slice(offset,offset+text.length),text);
    reversed+=result.slice(cursor,offset)+source.slice(start,end);
    cursor=offset+text.length;
    saved+=end-start-text.length;
  }
  assert.equal(reversed+result.slice(cursor),source);
  return {result,count:changes.length,saved};
}

function sourceLocks(path, hasHistory, hasFinancial) {
  const scope=path[1], wild=path[0]==='sisventas' && scope.startsWith('$');
  const applies=(domains, installed)=>wild
    ? '(('+domains.map(k=>scope+"==='"+k+"'").join('||')+')&&'+installed+')'
    : installed;
  // RTDB skips .validate on deletion. Require the resulting root to remain nonempty.
  const top='newData'+'.parent()'.repeat(path.length);
  const short=service+'&&'+top+'.exists()';
  const locks=[];
  if (hasHistory) locks.push('(!'+applies(History.domains,history)+'||('+hc+'&&'+short+'))');
  if (hasFinancial) locks.push('(!'+applies(Financial.originals,financial)+'||('+fc+'&&'+short+'))');
  return locks.join('&&');
}

function generate(bytes, mode='full') {
  assert.ok(Object.hasOwn(EXPECTED,mode),'Unknown laboratory cut');
  assert.equal(sha(bytes),INPUT,'Unreviewed input');
  const base=JSON.parse(bytes), output=structuredClone(base), root=output.rules;
  const first=History.prepare(base), expanded=Financial.prepare(first);
  const guard=root.sv_labor_indexes['.write'];
  for (const key of ['sv_client_history','sv_sale_financial_dependencies']) {
    const node=expanded.rules[key];
    assert.equal(node['.read'],false);
    assert.ok(node['.write'].includes(guard));
    root[key]={'.read':false,'.write':'('+roleGate()+')&&('+node['.write']+')'};
  }
  const rows=[],changes=[];
  if (mode==='full') {
    assert.equal(root['.validate'],undefined);
    assert.ok(!/(^|\W)data\b/.test(guard));
    assert.equal(guard.match(/newData/g).length,guard.match(/newData\.parent\(\)/g).length);
    // The same complete commit guard is evaluated once at the document root.
    // This also checks service commits declaring an active writer outside its domain.
    const joint=guard.replaceAll('newData.parent()','newData');
    root['.validate']='!('+service+'&&(('+history+'&&'+hc+')||('+financial+'&&'+fc+')))||('+joint+')';
    walk(base.rules,first.rules,expanded.rules,root,[]);
    assert.equal(rows.length,120);
  }
  function walk(old, middle, last, dest, path) {
    for (const [key,value] of Object.entries(old)) {
      if (!key.startsWith('.')) {
        walk(value,middle[key],last[key],dest[key],path.concat(key));
      } else if (key==='.write' && value!==last[key]) {
        const h=middle[key]!==value, f=last[key]!==middle[key];
        const exact=guard.replaceAll('newData.parent()','newData'+'.parent()'.repeat(path.length));
        for (const [added,expr,claim,prior] of [[h,middle[key],hc,value],[f,last[key],fc,middle[key]]]) {
          if (!added) continue;
          const prefix='('+prior+') && ';
          assert.ok(expr.startsWith(prefix));
          const suffix=expr.slice(prefix.length);
          assert.ok(suffix.includes(exact));
          assert.ok(suffix.replaceAll(exact,'').replaceAll(' ','').includes(claim));
        }
        dest[key]='('+value+')&&'+sourceLocks(path,h,f);
        rows.push({path:path.join('/'),history:h,financial:f,original:sha(value)});
      } else if (key==='.validate' && path[0]==='sisventas' &&
        ['listados_resumen','ordenes_trabajo'].includes(path[1]) && typeof value==='string') {
        const folded=foldPath(value,path);
        if (!folded.count) continue;
        dest[key]=folded.result;
        changes.push({path:path.concat(key).join('/'),count:folded.count,saved:folded.saved});
      }
    }
  }
  const buffer=Buffer.from(JSON.stringify(output));
  const report={mode,source:INPUT,sha:sha(buffer),bytes:buffer.length,margin:10485760-buffer.length,
    expanded:size(expanded),writers:rows.length,validations:changes.length};
  assert.ok(report.margin>0);
  assert.equal(report.sha,EXPECTED[mode],'Output differs from reviewed candidate');
  return {buffer,rows,changes,report};
}

module.exports={generate,foldPath,sourceLocks,roleGate,INPUT,EXPECTED};
if (require.main===module) {
  const fs=require('node:fs'),[input,output,mode]=process.argv.slice(2);
  if (!input||!output) throw Error('Specify input, new output and optional mode full or minimal');
  const {buffer,report}=generate(fs.readFileSync(input),mode);
  fs.writeFileSync(output,buffer,{flag:'wx'});
  console.log(JSON.stringify(report));
}
