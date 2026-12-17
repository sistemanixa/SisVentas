const test=require('node:test'),a=require('node:assert/strict');
const M=require('../cotizador/sale-delete-target-index'),P=require('./helpers/sale-page-lab.cjs');
const G=require('../cotizador/labor-guard');
const {create}=require('./helpers/sale-delete-native-http-lab.cjs');
const s='sisventas/ventas/sale',payment='sisventas/pagos/fixture-pay-001',cov=M.ROOT+'/coverage';
const page='fixture_sale_pages/sale',head='fixture_sale_seals/sale';
const get=(tree,p)=>G.child(tree,G.parts(p));
const bytes=v=>Buffer.byteLength(JSON.stringify(v));
function apply(tree,patch){
 const copy=structuredClone(tree);
 require('./helpers/labor-ui-flow.cjs').apply(copy,patch);
 return copy;
}
function local(t){
 t.mock.method(require('node:http'),'createServer',()=>({listen:(_p,_h,done)=>done(),address:()=>({port:0})}));
}
async function setup(){
 const f=await create({mode:'targeted',input:{ventas:{},ordenes_trabajo:{},pagos:{},presupuestos:{}}});
 const actor={uid:'u',claims:{uid:'u',svAccessVersion:'lab-v1'}},guard=f.runtime.guard;
 const sale={id:'V-FICTICIA-0001',fecha:'2026-11-26',clienteFbKey:'client',responsableUid:'u',iva:0,descuento:0,subtotal:100,total:100,items:[{cod:'LAB',sub:100,qty:1,punit:100,costoUnitarioCompra:20}]};
 const add=()=>f.gateway.write(actor,{kind:'compare',id:'fixture-create-sale',path:'sisventas/ventas/sale',expectedHash:require('../cotizador/labor-guard').digest(null),value:sale});
 const db={ref:p=>({get:async()=>({val:()=>f.get(p)})})};
 const payments=require('../cotizador/payment-commands').createPaymentCommands({authorize:f.gateway.authorize,db,store:f.runtime.store,guard,enabled:true});
 const pay=(ts=1797479852496)=>payments.execute(actor,{id:'fixture-payment-001',kind:'registrar',opciones:{grupoPago:'fixture-grupo-001',solicitudes:[{ventaFbKey:'sale',pagoKey:'fixture-pay-001',monto:20,pago:{fecha:'2026-11-26',usuario:'Ficticio',ts}}],montoTotal:20}});
 return {f,add,pay};
}
// Model the incremental cost against an already generated atomic patch.
// The guard already sourced sale, payment and coverage. No guard cache is
// assumed for any page slot. Verification below is a RAM predicate only.
function project(before,patch,mode){
 const after=apply(before,patch),old=get(before,s),sale=get(after,s);
 const coverage=get(after,cov);
 a.equal(coverage.revision,get(before,cov).revision+1);
 a.ok(sale);
 const reads=new Map(),read=p=>{
  if(!reads.has(p))reads.set(p,get(before,p));
  return reads.get(p);
 };
 const previous=read(page),seal=read(head);
 if(!old)a.deepEqual([previous,seal],[null,null]);
 else if(previous!==null||seal!==null){
  a.equal(G.digest(previous),seal);
  a.equal(previous.binding,P.spec('sale',old,get(before,cov)).binding);
 }
 let extra={[page]:null,[head]:null};
 if(mode==='maintain'){
  const pack=P.build('sale',sale,coverage,p=>{
   // Exact replacements need no read. For descendant writes merge the old
   // bucket and every modified member. Do not infer absence from sparse writes.
   if(Object.hasOwn(patch,p))return patch[p];
   let value=read(p);
   for(const [k,v] of Object.entries(patch))if(k.startsWith(p+'/'))value=G.put(value,G.parts(k.slice(p.length+1)),v);
   return value;
  });
  a.deepEqual(pack,P.build('sale',sale,coverage,p=>get(after,p)));
  extra={[page]:pack.page,[head]:pack.seal};
 }
 const combined={...patch,...extra};
 const expected=new Map([...reads,...[s,payment,cov,M.recordPath(s)].map(p=>[p,get(before,p)])]);
 return {extra,metrics:{gets:reads.size,readBytes:[...reads.values()].reduce((n,v)=>n+bytes(v),0),
  writeBytes:bytes(combined)-bytes(patch),pageBytes:bytes(extra[page]),paths:Object.keys(extra).length},
  commit(current){
   for(const [p,v] of expected)a.deepEqual(get(current,p),v,'review '+p);
   return apply(current,combined);
  }};
}
async function frames(t){
 local(t);const {f,add,pay}=await setup();
 await add();const initial=f.metrics();
 await pay();const total=f.metrics();
 a.equal(f.commits.length,2);
 const [createSale,register]=f.commits;
 const paid=f.get(s);
 a.equal(paid.totalPagado,20);
 a.equal(f.get(payment).ventaFbKey,'sale');
 return {createSale,register,initial,total};
}
test('sales and payments: genuine producer with projected or invalidated page',async t=>{
 const {createSale,register,initial,total}=await frames(t);
 for(const mode of ['maintain','invalidate']){
  const creation=project(createSale.before,createSale.patch,mode);
  const saved=creation.commit(createSale.before);
  a.deepEqual(get(saved,s),get(register.before,s));
  const current=apply(register.before,creation.extra);
  const paid=project(current,register.patch,mode);
  const after=paid.commit(current);
  a.deepEqual(after.sisventas,apply(register.before,register.patch).sisventas);
  t.diagnostic(JSON.stringify({mode,baseGets:[initial.storeGets,total.storeGets-initial.storeGets],
   basePatchBytes:[bytes(createSale.patch),bytes(register.patch)],sale:creation.metrics,payment:paid.metrics}));
  if(mode==='maintain'){
   a.notEqual(get(saved,head),get(after,head));
   a.equal(get(after,head),G.digest(get(after,page)));
  }else a.deepEqual([get(after,page),get(after,head)],[null,null]);
  const intact=structuredClone(after);
  a.throws(()=>creation.commit(after),/review/);a.throws(()=>paid.commit(after),/review/);
  a.deepEqual(after,intact);
 }
});
test('missing or substituted sale, index, seal, page and concurrent receipt reject unchanged',async t=>{
 const {createSale,register}=await frames(t);
 const current=apply(register.before,project(createSale.before,createSale.patch,'maintain').extra);
 for(const mode of ['maintain','invalidate']){
  const prepared=project(current,register.patch,mode);
  for(const [p,value] of [[s,null],[s,{id:'foreign'}],[M.recordPath(s),null],[payment,{monto:13}],[head,null],[page,null],[page,{slots:[0]}],[head,'other'],[cov,null]]){
   const newer=G.put(current,G.parts(p),value),before=structuredClone(newer);
   a.throws(()=>prepared.commit(newer),/review/);a.deepEqual(newer,before);
  }
 }
});
test('parallel payment while creation has guard and no sale exists', {timeout:7000},async t=>{
 local(t);const {f,add,pay}=await setup();
 const holding=Promise.withResolvers(),resume=Promise.withResolvers();
 const original=f.runtime.store.commit.bind(f.runtime.store);
 f.runtime.store.commit=async (...args)=>{
  if(args[0][s]){holding.resolve();await resume.promise;}
  return original(...args);
 };
 const creation=add();
 await Promise.race([holding.promise,creation.then(()=>a.fail('no barrier'))]);
 a.equal(f.get(s),null);
 const competing=pay();
 await new Promise(resolve=>setImmediate(resolve));
 a.equal(f.commits.length,0);
 resume.resolve();
 const results=await Promise.allSettled([creation,competing]);
 a.equal(results[0].status,'fulfilled');
 t.diagnostic(JSON.stringify({outcome:results[1].status,code:results[1].reason?.code,commits:f.commits.length}));
 a.equal(results[1].status,'fulfilled');
 a.equal(f.commits.length,2);
 const [first,second]=f.commits;
 const opening=project(first.before,first.patch,'maintain');
 const stable=apply(second.before,opening.extra);
 const update=project(stable,second.patch,'maintain'),result=update.commit(stable);
 a.equal(get(result,s).totalPagado,20);
 a.deepEqual(get(result,s),f.get(s));a.deepEqual(get(result,payment),f.get(payment));
 await pay();a.equal(f.commits.length,2);
 await a.rejects(pay(1797479852497),{statusCode:409});a.equal(f.commits.length,2);
 a.throws(()=>opening.commit(result),/review/);
});
test('invalidation of populated page and substitution before preparation',async t=>{
 const {createSale,register}=await frames(t);
 const current=apply(register.before,project(createSale.before,createSale.patch,'maintain').extra);
 const retire=project(current,register.patch,'invalidate');
 const after=retire.commit(current);
 t.diagnostic(JSON.stringify({invalidateExisting:retire.metrics}));
 a.deepEqual([get(after,page),get(after,head)],[null,null]);
 a.equal(get(after,s).totalPagado,20);
 for(const [p,value] of [[head,null],[page,null],[s,null],[s,{id:'other'}]]){
  const changed=G.put(current,G.parts(p),value);
  a.throws(()=>project(changed,register.patch,'maintain'));
 }
});
test('no payment without an existing sale',async t=>{
 local(t);const {f,pay}=await setup();
 const before=f.get('sisventas');
 await a.rejects(pay(),e=>[404,409].includes(e.statusCode));
 a.deepEqual(f.get('sisventas'),before);
 a.equal(f.commits.length,0);
});
