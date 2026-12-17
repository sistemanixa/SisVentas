'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const crypto=require('node:crypto'),vm=require('node:vm');
const A=require('../scripts/lib/delete-v4-assembly.cjs');
const Support=require('../scripts/lib/delete-v4-package.cjs');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const root=path.resolve(__dirname,'../cotizador');
const dirs={purchase:process.env.SV_PURCHASE_DELETE_NATIVE_ROOT,sale:process.env.SV_SALE_DELETE_NATIVE20_ROOT};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const map=(names,fn)=>Object.fromEntries(names.map(n=>[n,fn(n)]));
const bytes=(dir,names)=>map(names,n=>fs.readFileSync(path.join(dir,n)));
const hashes=m=>map(Object.keys(m),n=>sha(m[n]));
function input(kind){
 const sources=bytes(root,A[kind+'Sources']);
 return {baselines:bytes(dirs[kind],Object.keys(A[kind+'Base'])),sources,expectedSourceHashes:hashes(sources)};
}
function stage(t,kind){
 const raw=input(kind),first=A[kind](raw),again=A[kind](input(kind));
 a.deepEqual(first,again);
 const other=map(Object.keys(raw.sources),n=>Buffer.from(raw.sources[n].toString().replace(/\r?\n/g,raw.sources[n].includes(13)?'\n':'\r\n')));
 const alternate=A[kind]({...raw,sources:other,expectedSourceHashes:hashes(other)});
 a.deepEqual(alternate.packageFiles,first.packageFiles);
 a.throws(()=>A[kind]({...raw,sources:other}),/Unexpected bytes/);
 a.equal(first.manifest.activation,false);
 a.deepEqual(first.manifest.packageHashes,hashes(first.packageFiles));
 a.deepEqual(hashes(raw.sources),raw.expectedSourceHashes);
 a.deepEqual(hashes(raw.baselines),A[kind+'Base']);
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'sv-delete-v4-'));
 t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 fs.cpSync(dirs[kind],folder,{recursive:true,filter:file=>{
  const stat=fs.lstatSync(file);
  return stat.isDirectory() || (stat.isFile() && file.endsWith('.js'));
 }});
 for(const [name,b] of Object.entries(first.packageFiles)){
  new vm.Script(b.toString(),{filename:name});
  const file=path.join(folder,name);
  if(!Object.hasOwn(raw.baselines,name))a.equal(fs.existsSync(file),false,name);
  fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,b);
 }
 for(const name of fs.readdirSync(folder,{recursive:true})){
  if(!name.endsWith('.js')||Object.hasOwn(first.packageFiles,name.split(path.sep).join('/')))continue;
  a.deepEqual(fs.readFileSync(path.join(folder,name)),fs.readFileSync(path.join(dirs[kind],name)),name);
 }
 a.deepEqual(hashes(bytes(folder,Object.keys(first.packageFiles))),first.manifest.packageHashes);
 t.diagnostic(kind+' files='+Object.keys(first.packageFiles).length+' sha256='+sha(JSON.stringify(first.manifest.packageHashes)));
 return name=>require(path.join(folder,name));
}
test('V4: a missing, dynamic or unrelated local import cannot extend the package',()=>{
 const fail=message=>{throw Error(message);};
 for(const stmt of ["require('./unknown')","require(key)","require('node:http')","require('./../labor-guard')"]){
  a.throws(()=>Support.checkImports({'example.js':Buffer.from(stmt)},['labor-guard.js'],fail),/dependency/i);
 }
});
test('V4: pinned reader dependencies reject missing and re-signed incompatible bytes without native inputs',()=>{
 for(const pins of [Support.purchase,{...Support.sale,...Support.proofInputs}]){
  const inputs=bytes(root,Object.keys(pins));
  const derive=s=>pins===Support.purchase?Support.purchaseDependencies(s):Support.saleDependencies(s,m=>{throw Error(m);});
  derive(inputs);
  for(const name of Object.keys(pins)){
   const incomplete={...inputs};delete incomplete[name];
   a.throws(()=>derive(incomplete),/V4 source changed/);
   a.throws(()=>derive({...inputs,[name]:Buffer.concat([inputs[name],Buffer.from('\n// changed')])}),/V4 source changed/);
  }
 }
});
for(const kind of Object.keys(dirs)){
 test('V4 '+kind+': missing native file, wrong preserved bytes or extra input stop derivation',{skip:!dirs[kind]},()=>{
  const x=input(kind);
  const invalid={...x.baselines};delete invalid['record-list-model.js'];
  a.throws(()=>A[kind]({...x,baselines:invalid}),/Exact file maps/);
  a.throws(()=>A[kind]({...x,baselines:{...x.baselines,'record-list-model.js':Buffer.alloc(0)}}),/Unexpected bytes/);
  a.throws(()=>A[kind]({...x,sources:{...x.sources,'another.js':Buffer.alloc(0)}}),/Exact file maps/);
  const bad=kind==='sale'?'sale-delete-command.js':'sale-delete-target-projections.js';
  for(const suffix of ["\nrequire('./missing');","\nrequire(key);"]){
   const sources={...x.sources,[bad]:Buffer.concat([x.sources[bad],Buffer.from(suffix)])};
   a.throws(()=>A[kind]({...x,sources,expectedSourceHashes:hashes(sources)}),/dependency/i);
  }
 });
}
test('V4 OC49: full assembly projects precise exterior totals and indexes an OT in isolation',{skip:!dirs.purchase},async t=>{
 const load=stage(t,'purchase');
 const G=load('sale-delete-target-index'),P=load('sale-delete-target-projections');
 const orderPath='sisventas/ordenes_trabajo/ot';
 const ot={id:'OT-001',ventaFbKey:'s',obs:'fixture'};
 a.deepEqual(G.image(orderPath,ot),require('../cotizador/sale-delete-target-index').image(orderPath,ot));
 const salePath='sisventas/ventas/s',row={id:'V-001',items:[{qty:'1.25',costoUnitarioPresupuestado:'10.004'}],_svReadRevision:1};
 const x=await createCoordinatedBackend({ventas:{s:row},ordenes_trabajo:{ot}});
 const original=Object.fromEntries(G.roots.map(n=>[n,x.get(n)]));
 apply(x.state,(await G.prepare(original,{generation:'test-package-v4'})).patch);
 const next={...row,_svReadRevision:2,items:[...row.items,{costoTotalCompra:'0.004'}]};
 const patch={[salePath]:next};
 const result=await P.augment({patch,raw:x.store.read,exists:x.store.exists});
 const expected=require('../cotizador/purchase-exterior-source-shape').patchForChanges([{path:salePath,after:next}]);
 a.equal(result.maintained,true);a.deepEqual(result.sourceShapePatch,expected);
 const [target]=Object.keys(expected);
 a.equal(patch[target].canonicalCostMicro,12514000);
 a.equal(patch[target].sourceRevision,2);
 a.deepEqual(x.get(salePath),row);
 a.equal(typeof load('purchase-delete-server').createHandler,'function');
 a.throws(()=>load('purchase-draft-delete-policy').plan({order:{estado:'recibida',items:[]}}),{code:'SV_PURCHASE_DRAFT_DELETE_BLOCKED'});
});
async function setup(load){
 const sale={id:'V-001',clienteFbKey:'c',responsableUid:'u',total:100,fecha:'2026-11-01'};
 const x=await createCoordinatedBackend({ventas:{s:sale},pagos:{p:{ventaFbKey:'s',monto:10,fecha:'2026-11-01'}}});
 apply(x.state,{'sv_labor_config/writerSchema':2,'sv_permisos/admin':{indiceVersion:2,indiceRevision:1,indiceModulos:{venta:true},acciones:{ventas:{eliminar:true}}}});
 const F=load('sale-financial-dependencies-model');
 apply(x.state,(await F.prepare({ventas:{s:sale},gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'test-coverage'})).patch);
 const G=load('labor-guard');
 const guard=G.createLaborGuard({store:x.store,clientAccounts:true,commercialPages:true,clientHistory:true,saleFinancialDependencies:true,saleDeleteActivity:true});
 x.store.saleDeleteFinancialEvidence=load('sale-financial-dependencies-provider').create();
 x.store.saleDeleteActivityFenceReady=guard.saleDeleteActivity;
 const {createSaleDeleteHttpAdapter,PATH}=load('sale-delete-http-adapter');
 const service=createSaleDeleteHttpAdapter({store:x.store,guard,authorize:x.gateway.authorize,enabled:true});
 const req={method:'POST',url:PATH,headers:{authorization:'Bearer fixture-token'}};
 const body={id:'test-delete-assembly-0001',ventaKey:'s',expectedHash:G.digest(sale)};
 return {...x,service,send:()=>service.handle(req,body)};
}
test('V4 native20: genuine guard, fresh financial coverage, lost ACK and access change',{skip:!dirs.sale},async t=>{
 const load=stage(t,'sale'),x=await setup(load);
 a.equal(x.service.capability(),false);
 await a.rejects(x.send(),{code:'SV_SALE_DELETE_FENCE_REQUIRED'});
 a.equal(x.commits.length,0);
 x.store.saleDeleteFenceReady=true;
 a.equal(x.service.capability(),true);
 const commit=x.store.commit;
 x.store.commit=async(...args)=>{await commit(...args);throw Error('lost ACK');};
 await a.rejects(x.send(),/lost ACK/);
 a.equal((await x.send()).body.committed,true);
 a.equal(x.commits.length,1);
 a.equal(x.get('sisventas/ventas/s'),null);
 a.equal(x.get('sisventas/pagos/p'),null);
 a.equal(x.get('sv_client_accounts/v1/totals/all/balanceCents'),0);
 a.equal(x.get('sv_commercial_pages/v1/records/sales/s'),null);
 a.equal(x.get('sv_client_history/v1/state/records'),0);
 apply(x.state,{'sv_permisos/admin/acciones/ventas/eliminar':false});
 await a.rejects(x.send(),{code:'SV_SALE_DELETE_BLOCKED'});
 a.equal(x.commits.length,1);
});
test('V4 native20: V4 proof readers match signatures, stock validation and rejection without changing OT writers',{skip:!dirs.sale},t=>{
 const load=stage(t,'sale'),readers=load('sale-delete-ot-proof-v4');
 const native=load('ot-delivery'),source=require('../cotizador/ot-delivery');
 a.deepEqual(Object.keys(native),['createOTDelivery']);
 const args=['delivery',['ot','0','p','s'],0,2,0,0,0,'u'];
 a.equal(readers.confirmationSignature(...args),require('../cotizador/ot-physical-confirmation-model').confirmationSignature(...args));
 const m={productoKey:'p',entregada:2,stockRevision:1,stockRegistro:'row'};
 const r={id:'op',items:[{productoKey:'p',ventaFbKey:'s',cantidad:2,index:0}]};
 const ot={ventaFbKey:'s',estado:'en_curso',materiales:[m],remitosEntrega:{op:r},_svListOperation:'op'};
 const entry={ot:'ot',receipt:'row',regularization:1};
 const inv={general:0,reservado:2,asignaciones:{s:{reservado:2}},_svReadOperation:'op',confirmacionesOT:{op:{r0:entry}}};
 const proof=[1,1,false,inv,m,r];
 ot.deshacerEntrega=source.undoProof(...proof);
 a.deepEqual(readers.undoProof(...proof),ot.deshacerEntrega);
 entry.undoHash=load('labor-guard').digest(ot.deshacerEntrega);
 const verify=api=>api.verifyUndoStock(ot,{p:inv},'op','ot');
 a.equal(verify(readers).delta,2);a.deepEqual(verify(readers),verify(source));
 inv.general++;
 for(const api of [source,readers])a.throws(()=>verify(api),{code:'SV_OT_DELIVERY_CONFLICT'});
});

test('V4 native20: net reversal matches the producer on a sealed delivery and on two partial deliveries',{skip:!dirs.sale},async t=>{
 const load=stage(t,'sale');
 const List=require('../cotizador/record-list-model');
 const {digest}=require('../cotizador/labor-guard');
 const Reversal=require('../cotizador/sale-delete-delivery-reversal');
 const orderPath='sisventas/ordenes_trabajo/ot',inventoryPath='sisventas/inventario_operativo/p';
 for(const steps of [[3],[1,2]]){
  const row={cod:'P',desc:'Producto',productoKey:'p',vendida:3,entregada:0,instalada:0,devuelta:0,
   devueltaPendiente:0,enTecnico:0,danada:0,faltante:0,custodiaActiva:false,custodiaClasificada:false};
  const ot={id:'OT-X',ventaFbKey:'s',tecnico:'Demo',estado:'en_curso',materiales:[row],audit:[]};
  const sale={id:'V-001',clienteFbKey:'c',responsableUid:'u',total:100,fecha:'2026-11-01'};
  const inventory={general:2,reservado:5,consumido:0,enCompra:7,_svReadRevision:1,asignaciones:{foreign:{reservado:5,consumido:0}}};
  const f=await createCoordinatedBackend({ventas:{s:sale},ordenes_trabajo:{ot},inventario_operativo:{p:inventory},productos:{p:{codigo:'P',nombre:'Producto'}}});
  apply(f.state,{sv_operational_read_config:{schema:1,ready:true,generation:'fixture'},sv_record_list_config:{schema:1,ready:true},
   'sv_labor_config/otLifecycleVersion':1,'sv_labor_config/otDeliveryVersion':1,
   'sv_permisos/admin':{indiceVersion:2,indiceRevision:1,indiceModulos:{venta:true,ordentrabajo:true},acciones:{ventas:{eliminar:true},ot:{eliminar:true,entregarMateriales:true}}},
   [List.index+'/ordenes_trabajo']:{_svCoverage:{schema:1,ready:true,baselineCount:1,sourceHash:'a'.repeat(64)},ot:List.summary('ordenes_trabajo',ot)}});
  f.store.query=async(p,k,v)=>Object.fromEntries(Object.entries(f.get(p)||{}).filter(([,r])=>r[k]===v));
  f.store.verifyOTDeliveryFence=async()=>({schema:1,verified:true,canonicalOT:true,inventory:true,rulesDigest:'f'.repeat(64)});
  const api=require('../cotizador/ot-lifecycle').createOTLifecycle({db:{ref:p=>({get:async()=>({val:()=>f.get(p)})})},store:f.store,guard:f.guard,enabled:true,commercialPages:true});
  for(const [i,qty] of steps.entries()){
   const changes={entregas:[{index:0,cantidad:qty}]};
   await api.execute({uid:'u',claims:{uid:'u'}},{id:'delivery-test-000'+(i+1),otKey:'ot',kind:'delivery',expectedOTHash:digest(f.get(orderPath)),changes,action:'Entrega ficticia'});
  }
  const before=f.get('sisventas'),writes=f.commits.length;
  a.equal(f.get(inventoryPath).general,0);
  const args={saleKey:'s',orders:{ot:f.get(orderPath)},read:f.store.read,assertPristine:load('sale-delete-activity').assertNoPhysicalOT};
  const staged=load('sale-delete-delivery-reversal');
  const result=await staged.prepare(args);
  a.deepEqual(result,await Reversal.prepare({...args,assertPristine:require('../cotizador/sale-delete-activity').assertNoPhysicalOT}));
  const after=result.patch[inventoryPath];
  a.equal(after.general,2);
  a.equal(after.enCompra,7);
  a.deepEqual(after.asignaciones,{foreign:inventory.asignaciones.foreign});
  args.orders.ot.custodiaRendida=true;
  for(const api of [staged,Reversal])await a.rejects(api.prepare(args),{code:'SV_SALE_DELETE_STOCK_REVIEW'});
  a.deepEqual(f.get('sisventas'),before);
  a.equal(f.commits.length,writes);
 }
});
