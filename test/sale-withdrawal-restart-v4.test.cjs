'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),a=require('node:assert/strict');
const source=process.env.SV_WITHDRAWAL_DIR||path.resolve(__dirname,'../cotizador');
const load=name=>require(path.join(source,name));
const {createLaborGuard,digest}=load('labor-guard');
function configure(store){
 store.saleDeleteActivityFenceReady=store.saleDeleteFenceReady=true;
 store.saleDeleteTargetedEvidence=load('sale-delete-targeted-evidence').create({store});
 store.saleDeleteFinancialEvidence=load('sale-financial-dependencies-provider').create();
 return createLaborGuard({store,commercialPages:true,clientAccounts:true,saleDeleteRelations:true,saleDeleteActivity:true,
  purchaseProjections:true,purchaseCommercialWrites:true,operationalSummaries:true});
}
const actor={uid:'u',claims:{uid:'u',svAccessVersion:1}};
function grant(){return {actor,allowed:true,databaseId:'demo',cutId:'cut',revision:1,sessionId:'new-session'};}
async function readOnly(dir){
 const {attempt,receipt,admin,profile}=JSON.parse(fs.readFileSync(path.join(dir,'receipt.json'),'utf8'));
 const points={'sv_permisos/admin':admin,'sv_chat_roles/u':profile,['sv_labor_receipts/'+attempt.id]:receipt};
 const store={exists:async()=>a.fail('no namespaces expected'),read:async p=>{a.ok(Object.hasOwn(points,p),p);return structuredClone(points[p]);}};
 const guard=configure(store),live=grant();
 let revoke=false;
 const storage={insertOnce:()=>a.fail('restore is read-only'),lookup:k=>{
  a.match(k,/^[a-f0-9]{64}$/);if(revoke)live.allowed=false;return fs.readFileSync(path.join(dir,k),'utf8');
 }};
 const api=load('sale-withdrawal-custody-v4').create({store,guard,databaseId:'demo',cutId:'cut',storage,authority:async()=>live});
 a.equal((await api.resolveAttempt(null,attempt)).status,'committed');
 await a.rejects(api.restoreAttemptCopy(null,{...attempt,digest:'0'.repeat(64)}));
 const copy=await api.restoreAttemptCopy(null,attempt);
 revoke=true;await a.rejects(api.restoreAttemptCopy(null,attempt));
 process.stdout.write(JSON.stringify(copy));
}
async function write(dir){
 const f=await require('./helpers/sale-withdrawal-v4.cjs').fixture(true);
 const M=load('sale-delete-target-index');
 const plan=await M.prepare(Object.fromEntries(M.roots.map(p=>[p,f.get(p)])),{generation:'withdrawal-restore-demo'});
 require('./helpers/labor-ui-flow.cjs').apply(f.state,plan.patch);
 f.store.exists=async p=>f.get(p)!==null;
 const guard=configure(f.store);
 const storage={
  insertOnce(k,raw){a.match(k,/^[a-f0-9]{64}$/);fs.writeFileSync(path.join(dir,k),raw,{flag:'wx',flush:true});return true;},
  lookup:k=>fs.readFileSync(path.join(dir,k),'utf8')
 };
 const api=load('sale-withdrawal-custody-v4').create({store:f.store,guard,databaseId:'demo',cutId:'cut',storage,authority:async()=>grant()});
 const ticket=await api.preview(null,{ventaKey:'s',expectedHash:digest(f.sale)});
 const attempt={id:ticket.reference.id,digest:digest(ticket.reference)};
 const commit=f.store.commit;
 f.store.commit=async(...args)=>{
  await commit(...args);
  fs.writeFileSync(path.join(dir,'receipt.json'),JSON.stringify({attempt,receipt:f.get('sv_labor_receipts/'+attempt.id),
   profile:f.get('sv_chat_roles/u'),admin:f.get('sv_permisos/admin')}),{flag:'wx',flush:true});
  throw Error('lost ACK');
 };
 await a.rejects(ticket.confirm(null));a.equal(f.commits.length,1);a.equal(f.get('sisventas/ventas/s'),null);
 a.deepEqual(f.get('sisventas/ventas/t'),f.other);
 process.stdout.write(digest(f.sale));
}
if(process.argv[2]==='reader'||process.argv[2]==='writer'){
 const job=process.argv[2]==='reader'?readOnly:write;
 job(process.argv[3]).catch(e=>{console.error(e);process.exitCode=1;});
}else require('node:test')('lector nuevo tras salida del escritor restaura sólo la venta desde comprobante y archivo',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-withdrawal-demo-'));
 const files=()=>fs.readdirSync(dir).sort();
 t.after(()=>{
  for(const file of files())if(file==='receipt.json'||/^[a-f0-9]{64}$/.test(file))fs.unlinkSync(path.join(dir,file));
  fs.rmdirSync(dir);
 });
 function child(job){
  const result=require('node:child_process').spawnSync(process.execPath,[__filename,job,dir],{encoding:'utf8',windowsHide:true,timeout:15000});
  a.equal(result.status,0,result.stderr);return result.stdout;
 }
 const expected=child('writer');
 const cut=()=>files().map(k=>[k,digest(fs.readFileSync(path.join(dir,k),'utf8'))]);
 const before=cut();a.equal(before.length,2);
 const copy=JSON.parse(child('reader'));
 a.deepEqual(Object.keys(copy.sisventas.ventas),['s']);
 a.equal(digest(copy.sisventas.ventas.s),expected);
 a.deepEqual(cut(),before);
});
