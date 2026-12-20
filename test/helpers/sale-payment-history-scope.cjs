'use strict';
// Sólo SQLite sintética. Todos los pagos de este corte usan vínculo técnico
// unívoco y las claves de venta no admiten alias técnicos de otras ventas.
const {DatabaseSync}=require('node:sqlite');
const I=require('../../cotizador/payment-membership-index');
const H=require('../../cotizador/sale-payment-history-projection');
const {check,key}=require('../../cotizador/sale-payment-history-invalidation');
const {digest}=require('../../cotizador/labor-guard');
const prefix='localPaymentLab/',sales='sisventas/ventas/',payments='sisventas/pagos/';
const touched=prefix+'dirty',manifest=prefix+'manifest';
const roots=['sisventas/ventas','sisventas/pagos',I.INDEX_ROOT,H.ROOT,manifest];
const modes={INSERT:['NEW'],UPDATE:['OLD','NEW'],DELETE:['OLD']};
// Una conexión externa también ejecuta estos triggers. Sólo una transacción
// que justifica el delta completo puede retirar la marca en su propio commit.
function sql(op){
 const predicates=modes[op].flatMap(side=>roots.flatMap(p=>{
  const f=side+'.path';
  return [f+"='"+p+"'",f+" GLOB '"+p+"/*'","instr('"+p+"/',"+f+"||'/')=1"];
 }));
 return 'CREATE TRIGGER history_'+op+' AFTER '+op+' ON oc_data WHEN '+predicates.join(' OR ')+
  " BEGIN UPDATE oc_data SET value='true' WHERE path='"+touched+"' AND value<>'true'; END";
}
function seal(file){
 const db=new DatabaseSync(file);
 try{db.exec('BEGIN IMMEDIATE');for(const op of Object.keys(modes))db.exec(sql(op));db.exec('COMMIT');}
 finally{db.close();}
}
function triggers(observer){
 const query=observer.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?");
 for(const op of Object.keys(modes))check(query.get('history_'+op)?.sql===sql(op));
}
function owner(p){
 const refs=I.paymentReferences(p);
 check(refs.technical.length===1);
 return key(refs.technical[0]);
}
function initialize(tree){
 const ids=Object.keys(tree.sisventas.ventas).sort();
 check(ids.length>0&&2*ids.length+1<=18000);
 for(const id of ids){
  const sale=tree.sisventas.ventas[key(id)];
  check(/^[A-Za-z0-9_-]{1,128}$/.test(id)&&I.saleReferences({...sale,fbKey:id}).technical.length===1);
 }
 const scope=new Set(ids);
 for(const p of Object.values(tree.sisventas.pagos))check(scope.has(owner(p)));
 const index=I.validateCoverage(tree.sv_labor_indexes.paymentRefs_v1.coverage);
 tree.localPaymentLab.manifest={schema:1,ids,generation:index.generation};
 tree.localPaymentLab.dirty=true;
}
function inspect(tx){
 check(tx.read(touched)===false);
}
function linksOf(receipt){
 const links=receipt?.result?.links;
 check(Array.isArray(links)&&links.length>0&&links.length<=100);
 const byPayment=new Map(links.map(l=>[key(l.pagoKey),key(l.ventaKey)]));
 check(byPayment.size===links.length&&new Set(byPayment.values()).size===links.length);
 return byPayment;
}
function validate(tx,patch,receipt,kind){
 inspect(tx);
 const links=linksOf(receipt),ids=new Set(links.values());
 const coverage=I.validateCoverage(tx.read(I.COVERAGE_PATH)),h=tx.read(H.ROOT+'/coverage');
 check(h.ready===true&&h.sequence===coverage.sequence&&h.generation===coverage.generation&&h.matcherHash===coverage.matcherHash);
 const changes=[];
 for(const [k,id] of links){
  const before=tx.read(payments+k),after=patch[payments+k];
  check(after&&owner(after)===id&&(kind==='registrar'?before===null:before&&owner(before)===id));
  check(tx.read(H.ROOT+'/current/'+id+'/complete')===true);
  changes.push({key:k,before,after,reverseBefore:tx.read(I.reversePath(k))});
 }
 const indexPatch={};
 for(const [p,value] of Object.entries(patch)){
  check(!roots.some(r=>p===r||r.startsWith(p+'/'))&&!p.startsWith(prefix)&&!p.startsWith(H.ROOT+'/'));
  if(p.startsWith(I.INDEX_ROOT+'/'))indexPatch[p]=value;
  if(p.startsWith(payments))check(links.has(p.slice(payments.length)));
  if(p.startsWith(sales)){
   const [id,field,...rest]=p.slice(sales.length).split('/');
   check(ids.has(id)&&!rest.length&&['estadoPago','totalPagado','_svReadRevision','_svReadOperation'].includes(field));
  }
 }
 check(digest(indexPatch)===digest(I.planIndexDelta(changes,{coverage}).patch));
}
function read(tx,state){
 inspect(tx);
 const m=tx.read(manifest),c=state.indexCoverage,h=state.historyCoverage,links=linksOf(state.receipt);
 check(m.schema===1&&m.generation===c.generation&&h.generation===c.generation&&
  h.ready===true&&h.saleCount===m.ids.length&&h.matcherHash===c.matcherHash&&
  (c.sequence===h.sequence+1||c.sequence===h.sequence));
 const ids=new Set(m.ids),subset={},items={},current={},records={};
 for(const [k,id] of links){
  check(ids.has(id));
  subset[id]=tx.read(sales+id);
  current[id]=tx.read(H.ROOT+'/current/'+id);
  records[id]=tx.read(H.ROOT+'/records/'+id);
  const bucket=tx.read(I.bucketPath('technical',id));
  check(bucket&&bucket[k]===true&&Object.keys(bucket).length<=1000);
  for(const [pid,present] of Object.entries(bucket)){
   const p=tx.read(payments+key(pid));
   check(present===true&&p&&owner(p)===id);
   I.validateReverse(pid,p,tx.read(I.reversePath(pid)));
   items[pid]=p;
  }
 }
 return {...state,sales:subset,payments:items,index:{coverage:c},previous:{coverage:h,current,records},roster:m.ids};
}
module.exports={initialize,seal,triggers,validate,read,inspect,touched};
