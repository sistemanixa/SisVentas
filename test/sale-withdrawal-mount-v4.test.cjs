'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {DatabaseSync}=require('node:sqlite');
const folder=process.env.SV_WITHDRAWAL_DIR||path.resolve(__dirname,'../cotizador');
const service=require('node:module').createRequire(path.join(folder,'index.js'));
const {createLaborGuard,digest}=service('./labor-guard');
const {fixture}=require('./helpers/sale-withdrawal-v4.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const Immutable=require('./helpers/delete-immutable-sqlite.cjs');
const install=require('./helpers/sale-withdrawal-install-v4.cjs');
const req=url=>({method:'POST',url,headers:{authorization:'Bearer synthetic'}});
async function host(linked=false){
 const f=await fixture(true);
 if(linked){
  f.state.sv_permisos={admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{venta:true,soporte:true},acciones:{ventas:{eliminar:true},soporte:{eliminar:true}}}};
  Object.assign(f.state.sisventas.ventas.s,{origen:'reclamo',reclamoKey:'r',reclamoId:'R1'});
  f.state.sisventas.reclamos={r:{id:'R1',estado:'visita',ventaKey:'s',ventaId:f.sale.id,clienteFbKey:'c',fecha:f.sale.fecha}};
 }
 const M=service('./sale-delete-target-index');
 apply(f.state,(await M.prepare(Object.fromEntries(M.roots.map(p=>[p,f.get(p)])),{generation:'demo-withdrawal-mount'})).patch);
 const store=f.store;
 store.exists=async p=>f.get(p)!==null;
 store.saleDeleteTargetedEvidence=service('./sale-delete-targeted-evidence').create({store});
 store.saleDeleteFinancialEvidence=service('./sale-financial-dependencies-provider').create();
 const guard=createLaborGuard({store,commercialPages:true,clientAccounts:true,operationalSummaries:true,saleDeleteRelations:true,saleDeleteActivity:true,purchaseProjections:true,purchaseCommercialWrites:true});
 const auth={verifyIdToken:async(_,check)=>{a.equal(check,true);return {uid:'u',svAccessVersion:1};}};
 const db={ref:p=>({get:async()=>({val:()=>f.get(p)})})};
 const authorize=service('./sale-delete-authorization').create({auth,db,enabled:true});
 const src=fs.readFileSync(path.join(folder,'index.js'),'utf8');
 const mount=src.slice(src.indexOf('const saleWithdrawalMount='),src.indexOf('const saleDeletePreparation='));
 a.ok(src.includes('installLocalSaleWithdrawal: saleWithdrawalMount.installLocal'));
 const start=new Function('require','saleDeleteAuthorize','laborRuntime','DATABASE_URL','laborScopedEnabled','process',mount+
  'return {saleDeleteService,claimDeleteService,saleWithdrawalService,installLocalSaleWithdrawal:saleWithdrawalMount.installLocal}');
 const factory=url=>start(service,authorize,{guard,store},url,true,{env:{SALE_DELETE_READY:'true'}});
 const body={id:'legacy-receipt-001',ventaKey:'s',expectedHash:digest(f.get('sisventas/ventas/s'))};
 return {f,body,factory,...factory('https://demo.invalid')};
}
test('index local, respaldo de creación exclusiva y veto de ruta histórica antes y después de montar',async t=>{
 const h=await host(),api=h.saleWithdrawalService,legacy=h.saleDeleteService;
 const {id,...input}=h.body;
 const direct=()=>legacy.handle(req(legacy.path),h.body);
 await a.rejects(direct(),{code:'SV_SALE_CUSTODY_REQUIRED'});
 a.equal((await api.handle(req(api.paths.impact),input)).body.withdrawal,undefined);
 a.equal(h.f.commits.length,0);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-custody-')),file=path.join(dir,'demo.sqlite');
 let db=new DatabaseSync(file);
 t.after(()=>{db.close();fs.unlinkSync(file);fs.rmdirSync(dir);});
 Immutable.install(db,'sale');
 const config={db,cutId:'test',databaseId:'demo',session:async(actor,purpose)=>({
  purpose,uid:actor.uid,version:1,databaseId:'demo',cutId:'test',sessionId:'session',allowed:true,revision:1
 })};
 a.throws(()=>install.mount({...config,installation:h.factory('https://other.invalid')}));
 install.mount({...config,installation:h});
 await a.rejects(direct(),{code:'SV_SALE_CUSTODY_REQUIRED'});
 const {version,...ref}=(await api.handle(req(api.paths.impact),input)).body.withdrawal;
 const result=await api.handle(req(api.paths.confirm),ref);
 a.equal(result.body.committed,true);a.equal(h.f.commits.length,1);
 a.throws(()=>db.exec('UPDATE sale_backups SET raw=raw'),/immutable/);
 db.close();db=new DatabaseSync(file);
 const second=install.mount({...config,db,installation:h.factory('https://demo.invalid')});
 const proof=await second.handle(req(second.paths.resolve),{id:ref.id,digest:digest(ref)});
 a.equal(proof.body.status,'committed');a.equal(h.f.commits.length,1);
});
test('reconoce recibo anterior por actor y huella sin ejecutar otra eliminación',async()=>{
 const {f,body,saleDeleteService:legacy}=await host();
 const receipt={actorUid:'u',digest:digest(body),result:{ok:true,committed:true,ventaKey:'s'}};
 apply(f.state,{['sv_labor_receipts/'+body.id]:receipt});
 const before=structuredClone(f.state);
 a.equal((await legacy.handle(req(legacy.path),body)).body.committed,true);
 await a.rejects(legacy.handle(req(legacy.path),{...body,expectedHash:'0'.repeat(64)}));
 a.deepEqual(f.state,before);a.equal(f.commits.length,0);
});
test('desvinculación desde reclamo no retira la venta por otra vía',async()=>{
 const {f,body,claimDeleteService:claim}=await host(true);
 const input={id:body.id,reclamoKey:'r',expectedHash:digest(f.get('sisventas/reclamos/r')),targetKey:'s',targetHash:body.expectedHash,mode:'detach-sale'};
 const before=structuredClone(f.state.sisventas);
 await a.rejects(claim.handle(req(claim.path),input),{code:'SV_SALE_CUSTODY_REQUIRED'});
 a.deepEqual(f.state.sisventas,before);a.equal(f.commits.length,0);
});
