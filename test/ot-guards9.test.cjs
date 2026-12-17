'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const validate=require('./helpers/ot-adjustments-oracle.cjs');
const model=require('../js/core/stock-clean.v1');
const Patch=require('../js/core/stock-clean-ot-patch.v1');
function sample(values=[['A',2,3]]){
 const stocks={},inventory={},materiales=[],lines=[],absentStocks=new Set();
 for(const [productKey,general,quantity] of values){
  if(general===null)absentStocks.add(productKey);
  const stock={general:general??0,stockFlowRevision:general===null?0:3,_svReadRevision:5};
  stocks[productKey]=general===null?null:stock;inventory[productKey]=stock;
  lines.push({rowKey:String(materiales.length),productKey,quantity});
  materiales.push({productoKey:productKey,vendida:quantity,entregada:0,instalada:0});
 }
 const patch=Patch.build({model,regularizeDelivery:true,absentStocks,operationId:'op',otKey:'ot',
  original:{id:'OT',materiales,stockFlowRevision:1,ventaFbKey:'sale'},inventory,kind:'delivery',lines,
  cutId:'cut',authority:{uid:'user',role:'admin',permissionRevision:2,accessVersion:null},actorName:'User',at:23});
 const path='sisventas/ordenes_trabajo/ot/';
 return {certificate:patch[path+'stockTransition'],receipt:patch[path+'remitosEntrega/op'],stocks,mirrors:structuredClone(stocks)};
}
const fs=require('node:fs'),vm=require('node:vm');
const transform=require('./helpers/ot-guards9.cjs');
if(!process.env.OT_GUARDS9){test.skip('OT_GUARDS9 requires pinned local candidate',()=>{});return;}
const raw=fs.readFileSync(process.env.OT_GUARDS9);
const out=transform(raw),base=JSON.parse(raw);
const rules=out.rules.sisventas,ot=rules.ordenes_trabajo.$a,mirror=rules.listados_resumen.ordenes_trabajo.$a;
function tree(data){
 const obj={};
 for(const [k,v] of Object.entries(data)){
  let o=obj,parts=k.split('/');
  for(const id of parts.slice(0,-1))o=o[id]??={};
  o[parts.at(-1)]=structuredClone(v);
 }
 return obj;
}
function snap(tree,keys=[]){
 const v=keys.reduce((o,k)=>o?.[k],tree)??null;
 return {val:()=>v,exists:()=>v!==null,isNumber:()=>Number.isFinite(v),isString:()=>typeof v==='string',
  hasChildren:ks=>ks?ks.every(k=>v?.[k]!=null):v!==null&&typeof v==='object'&&Object.keys(v).length>0,
  child:p=>snap(tree,keys.concat(p.split('/'))),parent:()=>{a.ok(keys.length);return snap(tree,keys.slice(0,-1));}};
}
const ctx=vm.createContext({});
vm.runInContext('String.prototype.matches=function(re){return re.test(this)}',ctx);
const cache=new Map();
function run(rule,path,old,next,b,c){
 const code=rule['.validate'];
 if(typeof code==='boolean')return code;
 if(!cache.has(code))cache.set(code,new vm.Script(code));
 Object.assign(ctx,{root:snap(old),data:snap(old).child(path),newData:snap(next).child(path),$a:'ot',$b:b,$c:c});
 return cache.get(code).runInContext(ctx)===true;
}
function accepted(v,alter=()=>{},source=ot){
 const p='sisventas/ordenes_trabajo/ot',m='sisventas/listados_resumen/ordenes_trabajo/ot';
 const record={stockTransition:v.certificate,stockFlowRevision:v.certificate.afterOTRevision,remitosEntrega:{op:v.receipt}};
 const old=tree({[p]:{stockFlowRevision:1},'sisventas/inventario_operativo':v.stocks,'sisventas/compras_resumen/inventario_operativo':v.mirrors});
 const next=tree({[p]:record,[m]:record});
 const inv=next.sisventas.inventario_operativo={};
 for(const g of v.certificate.groups)inv[g.productKey]={general:g.stock.afterGeneral/g.denominator,stockFlowRevision:g.stock.afterRevision,
  stockTransition:{otKey:'ot',group:g.index,operationId:'op'}};
 alter(next,old);
 for(const [prefix,rule] of [[p,source],[m,mirror]]){
  const row=snap(next).child(prefix).val();
  for(const [i,g] of Object.entries(row.stockTransition.groups)){
   const spec=rule.stockTransition.groups.$b,where=prefix+'/stockTransition/groups/'+i;
   if(prefix===p&&!run(spec,where,old,next,i))return false;
   if(g.stock.regularized!=null&&!run(spec.stock.regularized??spec.stock.$c,where+'/stock/regularized',old,next,i))return false;
  }
  const adj=row.remitosEntrega.op.ajustesStock;
  if(adj==null)continue;
  const spec=rule.remitosEntrega.$b.ajustesStock,where=prefix+'/remitosEntrega/op/ajustesStock';
  if(!spec||!run(spec,where,old,next,'op'))return false;
  for(const [i,x] of Object.entries(adj)){
   if(!run(spec.$c,where+'/'+i,old,next,'op',i))return false;
   if(Object.keys(x).some(k=>!Object.hasOwn(spec.$c,k)&&spec.$c.$d['.validate']===false))return false;
  }
 }
 return true;
}
test('only pinned input and only validation deltas',()=>{
 a.throws(()=>transform(Buffer.concat([raw,Buffer.from(' ')])));
 const copy=structuredClone(out),s=copy.rules.sisventas,r=s.ordenes_trabajo.$a,g=r.stockTransition.groups.$b;
 g['.validate']=base.rules.sisventas.ordenes_trabajo.$a.stockTransition.groups.$b['.validate'];
 delete g.stock.regularized;delete r.remitosEntrega.$b.ajustesStock;
 delete s.listados_resumen.ordenes_trabajo.$a.stockTransition.groups;
 delete s.listados_resumen.ordenes_trabajo.$a.remitosEntrega.$b.ajustesStock;
 a.deepEqual(copy,base);
 a.ok(Buffer.byteLength(JSON.stringify(out))<10485760);
});
for(const values of [[['A',5,1]],[['A',2,3]],[['A',0,1]],[['A',0.1,0.3]],
 [['A',2,1],['B',0,1],['C',1,1],['D',0.2,0.3],['D',0.2,0.1]],
 Array.from({length:100},(_,i)=>['SKU'+i,0,1])]){
 test('exact group and adjustments '+values.length+' '+values[0],()=>{
  const v=sample(values);validate(v);
  a.equal(accepted(v),true);
  a.equal(accepted(v,undefined,base.rules.sisventas.ordenes_trabajo.$a),!v.receipt.ajustesStock);
 });
}
test('absent inventory remains blocked',()=>{
 const v=sample([['A',null,1]]);validate(v);a.equal(accepted(v),false);
});
for(const [name,change] of Object.entries({
 missing:(s,x,v)=>delete v.receipt.ajustesStock,
 duplicate:(s,x,v)=>v.receipt.ajustesStock.push(x),
 surplus:s=>s.regularized++,under:s=>s.regularized--,string:s=>s.regularized='1',
 amount:(s,x)=>x.regularizado=1.0000000000000002,qty:(s,x)=>x.entregado=2,
 flag:(s,x)=>x.sinRegistro=true,nonboolean:(s,x)=>x.sinRegistro=0,
 prior:(s,x)=>x.disponible=3,sku:(s,x)=>x.productoKey='B',extra:(s,x)=>x.extra=true,
 after:s=>s.afterGeneral=1,revision:s=>s.afterRevision++,missingNumerator:s=>delete s.regularized,
 operation:(s,x,v)=>v.certificate.kind='returnReceived',other:(s,x,v)=>v.certificate.operationId='x'
}))test('reject '+name,()=>{
 const v=sample();change(v.certificate.groups[0].stock,v.receipt.ajustesStock[0],v);a.equal(accepted(v),false);
});
test('order and holes',()=>{
 const v=sample([['A',0,1],['B',0,1]]);
 v.receipt.ajustesStock.reverse();a.equal(accepted(v),false);
 v.receipt.ajustesStock.reverse();delete v.receipt.ajustesStock[0];a.equal(accepted(v),false);
});
test('no forged mirror or stock evidence',()=>{
 for(const change of [
  n=>n.sisventas.listados_resumen.ordenes_trabajo.ot.remitosEntrega.op.ajustesStock[0].saldo=9,
  n=>n.sisventas.listados_resumen.ordenes_trabajo.ot.stockTransition.groups[0].stock.regularized=2,
  n=>n.sisventas.inventario_operativo.A.general=9,
  (n,o)=>o.sisventas.compras_resumen.inventario_operativo.A._svReadRevision++,
  (n,o)=>o.sisventas.compras_resumen.inventario_operativo.A.stockFlowRevision++,
  (n,o)=>o.sisventas.compras_resumen.inventario_operativo.A.reservado=0,
  (n,o)=>delete o.sisventas.compras_resumen.inventario_operativo.A,
  (n,o)=>o.sisventas.inventario_operativo.A.general=3
 ])a.equal(accepted(sample(),change),false);
});
test('no adjustment on sufficient balance, even zero',()=>{
 const v=sample([['A',5,1]]);
 v.certificate.groups[0].stock.regularized=0;a.equal(accepted(v),false);
});
test('canonical decimal slot keys',()=>{
 for(const key of ['-1','00','100','x']){
  const v=sample();v.receipt.ajustesStock={[key]:v.receipt.ajustesStock[0]};
  a.equal(accepted(v),false);
 }
});
test('delivery adjustments require every deficit, nowhere else',()=>{
 const v=sample([['A',0,1],['B',4,1],['C',0,1]]);
 v.receipt.ajustesStock.pop();a.equal(accepted(v),false);
});
