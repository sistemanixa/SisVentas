'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{tokens}=require('../lib/rtdb-rules-expression-compact.cjs');
const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const pins=['17becd456aabb53dbf6dd339644ffa055670ebff70fb9e9fde2f26433e7748a6','9958cfbc869769b2b1ad77ec7a47bd618f6af6b4a3b25a0c7cb343bb65502b28','5d8894cbfa2c5525aa9824da15e178924eb26b5e637491669b72d2f127289b95'];
function build(...inputs){
 a.deepEqual(inputs.map(hash),pins);
 const [base,ot,full]=inputs.map(b=>JSON.parse(b));
 const changes=[],overlap=[];
 function merge(b,o,i,p=''){
  if(JSON.stringify(b)===JSON.stringify(o))return i;
  if(o&&typeof o==='object'&&!Array.isArray(o)){
   a.ok(i===undefined||i&&typeof i==='object');
   const out={...i};
   for(const k of new Set([...Object.keys(b||{}),...Object.keys(o)]))out[k]=merge(b?.[k],o[k],i?.[k],p+'/'+k);
   return out;
  }
  a.match(p,/^\/rules\/sisventas\/(ordenes_trabajo|compras_resumen|inventario_operativo|listados_resumen)\//);
  a.match(p,/\/\.(write|validate)$/);a.ok(o!==undefined,p);changes.push(p);
  if(b===i||o===i)return o;
  a.ok(p.endsWith('/.write')&&typeof b==='string'&&i.split(b).length===2,p);
  const [left,right]=i.split(b);
  a.ok(/^\(+$/.test(left)&&right.startsWith(')&&('),p);
  overlap.push(p);return left+'('+o+')'+right;
 }
 const doc=merge(base,ot,full);
 a.equal(overlap.length,9);a.equal(changes.length,153);a.equal(changes.filter(p=>p.endsWith('/.write')).length,25);
 const raw=Buffer.from(JSON.stringify(doc));
 let count=0;
 function quote(s){
  const parts=tokens(s,true);let pos=0,str='';
  for(const t of parts)if(t.kind==='string'&&/^"[a-zA-Z0-9_/.-]+"$/.test(t.text)){
    str+=s.slice(pos,t.start)+"'"+t.text.slice(1,-1)+"'";pos=t.end;count++;
  }
  if(!pos)return s;
  str+=s.slice(pos);
  const after=tokens(str);a.equal(after.length,parts.length);
  for(const [n,t] of parts.entries()){
    a.equal(t.kind,after[n].kind);
    if(t.text!==after[n].text){a.equal(t.kind,'string');a.equal(after[n].text,"'"+t.text.slice(1,-1)+"'")}
  }
  return str;
 }
 function walk(node){for(const [k,v] of Object.entries(node)){
  if(v&&typeof v==='object')walk(v);
  else if(typeof v==='string'&&['.write','.validate'].includes(k))node[k]=quote(v);
 }}
 walk(doc);
 const out=Buffer.from(JSON.stringify(doc));a.equal(raw.length-out.length,count*2);
 const report={pins,changes,overlap,count,before:raw.length,bytes:out.length,margin:10485760-out.length,sha:hash(out)};
 a.ok(report.margin>=0,JSON.stringify([report.bytes,count]));
 a.equal(report.sha,'a5af4d9ceb8508af9a6869671c7538df428fc08e5975903c81724ea81d2f8d87');return {out,report};
}
module.exports={build};
if(require.main===module){
 const {out,report}=build(...process.argv.slice(2,5).map(f=>fs.readFileSync(f)));
 fs.writeFileSync(process.argv[5],out,{flag:'wx'});console.log(JSON.stringify(report,null,2));
}
