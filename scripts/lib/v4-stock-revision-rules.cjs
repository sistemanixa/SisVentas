'use strict';
// Offline composition only. Requires the existing joint candidate, never generates grants.
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {compactExpression}=require('./rtdb-rules-expression-compact.cjs');
const branches=[
  ['sisventas','inventario_operativo'],
  ['sisventas','compras_resumen','inventario_operativo']
];
const at=(obj,path)=>path.reduce((node,k)=>node?.[k],obj);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const size=obj=>Buffer.byteLength(JSON.stringify(obj));
const limit=10*1024*1024;
function recordPath(base,branch){
  const parent=at(base.rules,branch);
  const names=Object.keys(parent||{}).filter(k=>k.startsWith('$'));
  if(!names.length) throw Error('Falta validación original en '+branch.join('/'));
  if(names.length!==1 || !/^\$[a-zA-Z_][a-zA-Z0-9_]*$/.test(names[0]))
    throw Error('Comodín de registro ambiguo o inválido en '+branch.join('/'));
  return [...branch,names[0]];
}
function predicate(index,record='$record'){
  if(!/^\$[a-zA-Z_][a-zA-Z0-9_]*$/.test(record))throw Error('Comodín inválido');
  const other="newData"+'.parent()'.repeat(index+2)+".child('"+
    branches[1-index].slice(1).join('/')+"').child("+record+")";
  const get=(node,key)=>node+".child('"+key+"')";
  const value=(node,k)=>get(node,k)+'.val()';
  const old=k=>value('data',k),next=k=>value('newData',k);
  const whole=k=>[get('newData',k)+'.isNumber()',next(k)+' >= 0',
    next(k)+' <= 9007199254740991',next(k)+' % 1 === 0'];
  const rev='stockFlowRevision',read='_svReadRevision',op='_svReadOperation',balance='general';
  const tests=[
    get('newData',balance)+'.isNumber()',next(balance)+' >= 0',
    ...whole(rev),...whole(read),get('newData',op)+'.isString()',next(op)+" !== ''",
    ...[balance,rev,read,op].map(k=>next(k)+' === '+value(other,k)),
    ...['reservado','consumido','asignaciones','rendicionesOT'].map(k=>'!'+get('newData',k)+'.exists()'),
    '(!data.exists() ? ('+next(rev)+' === ('+next(balance)+' === 0 ? 0 : 1) && '+next(read)+' === 1) : ('+
      get('data',rev)+'.isNumber() && '+get('data',read)+'.isNumber() && '+
      next(rev)+' === '+old(rev)+' + ('+next(balance)+' === '+old(balance)+' ? 0 : 1) && '+
      next(read)+' === '+old(read)+' + 1 && '+next(op)+' !== '+old(op)+'))'
  ];
  return compactExpression(tests.join(' && ')).expression;
}
function requireRecountPath(base){
  // A record replacement needs a grant at that record or an ancestor.
  // A conditional expression is only a possible path. Native acceptance is still required.
  for(const branch of branches){
    const path=recordPath(base,branch);
    const possible=Array.from({length:path.length+1},(_,i)=>
      at(base.rules,path.slice(0,i))?.['.write']).some(v=>v===true||
        (typeof v==='string' && v.trim()!=='' && v.trim()!=='false'));
    if(!possible)throw Error('RECOUNT_RECORD_WRITE_UNAVAILABLE '+path.join('/'));
  }
}
function compose(base,{requireRecount=false}={}){
  if(requireRecount)requireRecountPath(base);
  const paths=branches.map(branch=>recordPath(base,branch));
  const candidate=structuredClone(base);
  const additions=paths.map((path,i)=>{
    const node=at(candidate.rules,path);
    const prior=node?.['.validate'];
    if(!node || Array.isArray(node) || typeof prior!=='string'|| !prior.trim())
      throw Error('Falta validación original en '+path.join('/'));
    const check=predicate(i,path.at(-1));
    if(prior.includes(check)) throw Error('Revisión física ya incorporada');
    node['.validate']='('+prior+')&&('+check+')';
    return {path:path.join('/'),addedBytes:Buffer.byteLength(node['.validate'])-Buffer.byteLength(prior)};
  });
  // Verify exact preservation of everything outside the two conjuncts.
  const restored=structuredClone(candidate);
  for(const path of paths)at(restored.rules,path)['.validate']=at(base.rules,path)['.validate'];
  if(!isDeepStrictEqual(restored,base))throw Error('Cambió la base de reglas');
  const before=size(base),after=size(candidate);
  const report={before,after,delta:after-before,remaining:limit-after,additions,
    sourceSHA256:sha(JSON.stringify(base)),candidateSHA256:sha(JSON.stringify(candidate)),
    unchangedGrants:true,compiled:false};
  if(after>limit)throw Object.assign(Error('Excede el presupuesto conjunto'),{report});
  return {candidate,report};
}
if(require.main===module){
  const [input,pin,out]=process.argv.slice(2);
  if(!input||!out||!/^[a-f0-9]{64}$/.test(pin))throw Error('Indicar entrada JSON, SHA256 de entrada y salida nueva');
  const bytes=fs.readFileSync(input);
  if(sha(bytes)!==pin)throw Error('La entrada no coincide con la huella indicada');
  try{
    const {candidate,report}=compose(JSON.parse(bytes));
    fs.writeFileSync(out,JSON.stringify(candidate),{flag:'wx'});
    console.log(JSON.stringify({...report,inputSHA256:pin,inputBytes:bytes.length}));
  }catch(error){if(error.report)console.error(JSON.stringify(error.report));throw error;}
}
module.exports=Object.freeze({compose,predicate,requireRecountPath});
