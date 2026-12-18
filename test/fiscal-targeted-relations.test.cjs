'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process'),{createRequire,Module}=require('node:module');
const sourceRoot=process.env.SV_FISCAL_TARGET_SOURCE||path.resolve(__dirname,'..'),at=createRequire(path.join(sourceRoot,'cotizador/index.js'));
function bridgeRuntime({db,fetchImpl,enabled=true,onError=()=>{}}){
 const staged=process.env.SV_V4_VERIFIED_FISCAL;
 const own=staged?path.resolve(staged,'labor-bridge.cjs'):path.resolve(__dirname,'../cloud-functions/emitir-factura/labor-bridge.cjs');
 const local=createRequire(own),prefix=staged?'./vendor/labor/':'../../cotizador/';
 if(staged){
  a.ok(fs.existsSync(path.join(staged,'vendor/labor/manifest.json')));
  a.deepEqual(fs.readFileSync(own),fs.readFileSync(path.resolve(__dirname,'../cloud-functions/emitir-factura/labor-bridge.cjs')));
 }
 const load=name=>{
  if(!staged)return at('./'+name);
  const file=local.resolve(prefix+name);
  a.deepEqual(fs.readFileSync(file),fs.readFileSync(at.resolve('./'+name)));
  return local(prefix+name);
 };
 const Store=load('labor-rtdb-store'),mod=new Module(own),env={COMMERCIAL_PAGES_ENABLED:'true',CLIENT_ACCOUNTS_ENABLED:'true',CLIENT_HISTORY_ENABLED:'false',SALE_FINANCIAL_DEPENDENCIES_ENABLED:'false',SALE_DELETE_RELATIONS_ENABLED:enabled?'true':'false'};
 const RealGuard=load('labor-guard');mod.filename=own;mod.require=name=>name===prefix+'labor-guard'?{...RealGuard,createLaborGuard:options=>{const guard=RealGuard.createLaborGuard(options),run=guard.run;guard.run=(...args)=>run(...args).catch(error=>{onError(error);throw error;});return guard;}}:name===prefix+'labor-rtdb-store'?{...Store,createLaborRtdbStore:options=>Store.createLaborRtdbStore({...options,fetchImpl})}:local(name);
 mod._compile(fs.readFileSync(own,'utf8'),own);
 const app={options:{databaseURL:'http://127.0.0.1:1/?ns=demo-sale-delete-native-http-lab',credential:{getAccessToken:async()=>({access_token:'FICTITIOUS_FISCAL_ADC'})}}};
 const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));try{Object.assign(process.env,env);return mod.exports.runtime({app:()=>app,database:()=>db});}finally{for(const[k,v]of Object.entries(previous))if(v===undefined)delete process.env[k];else process.env[k]=v;}
}
async function fixture(){
 const f=await at('../test/helpers/sale-delete-native-http-lab.cjs').create({sourceRoot,mode:'targeted'}),calls=[],commits=[];
 const db={ref:p=>({get:async()=>({val:()=>f.get(p)}),transaction:async update=>{const before=f.get(p),after=update(before);if(after!==undefined)f.set(p,after);return {committed:after!==undefined,snapshot:{val:()=>f.get(p)}};}})};
 const fetchImpl=async(url,options)=>{const u=new URL(url);a.equal(u.origin,'http://127.0.0.1:1');const p=decodeURIComponent(u.pathname).slice(1,-5),body=options.body===undefined?undefined:JSON.parse(options.body),override=JSON.parse(u.searchParams.get('auth_variable_override')||'null');calls.push({path:p,method:options.method});if(options.method==='GET')return new Response(JSON.stringify(f.get(p)));if(options.method==='PUT'){a.equal(p,'sv_labor_guard');a.equal(f.get(p),null);f.set(p,body);}else if(options.method==='PATCH'){commits.push({patch:structuredClone(body),override});for(const[k,v]of Object.entries(body))f.set(k,v);}else if(options.method==='DELETE'){a.equal(p,'sv_labor_guard');f.set(p,null);}else a.fail('Unexpected transport');return new Response('null');};
 const errors=[];return {f,calls,commits,errors,bridge:bridgeRuntime({db,fetchImpl,onError:error=>errors.push({message:error.message,code:error.code,stack:error.stack})})};
}
test('fiscal runtime real Guard updates sale and targeted graph in the same commit without History/Financial namespaces',async()=>{
 const {f,commits,bridge,errors}=await fixture();try{
  const M=at('./sale-delete-target-index'),F=at('./sale-financial-dependencies-model'),op='a'.repeat(64),result={cae:'FICTITIOUS-CAE',numero:'0001-000001',fecha:'26/11/2026'},job={operationId:op,ventaKey:'sale',clase:'factura',facturaAnteriorCae:'',usuario:'Ficticio',uid:'u',resultado:result};f.set('sv_fiscal_emissions/'+op,job);
  const before=f.get('sisventas'),revision=f.get(M.ROOT+'/coverage/revision'),oldMetadata=f.get(M.recordPath('sisventas/ventas/sale'));let authorized=0;
  const reply=await bridge.resume(op,async current=>{a.equal(current.uid,'u');authorized++;});a.equal(authorized,1);a.equal(reply.persistenciaPendiente,false,JSON.stringify(errors));a.equal(reply.cae,result.cae);a.equal(commits.length,1);const c=commits[0];
  a.equal(c.override.uid,'sv-labor-service');a.equal(c.override.token.svSaleDeleteRelationsWriterVersion,1);a.equal(c.override.token.svClientHistoryWriterVersion,0);a.equal(c.override.token.svSaleFinancialWriterVersion,0);a.equal(c.patch[M.ROOT+'/coverage'].revision,revision+1);
  a.equal(f.get('sisventas/ventas/sale/factura/cae'),result.cae);a.notEqual(f.get(M.recordPath('sisventas/ventas/sale')).sourceHash,oldMetadata.sourceHash);M.validateRecord('sisventas/ventas/sale',f.get('sisventas/ventas/sale'),f.get(M.recordPath('sisventas/ventas/sale')));a.equal(f.get(M.recordPath('sisventas/ventas/sale')).sourceHash,F.sourceDigest(f.get('sisventas/ventas/sale')));
  for(const p of ['presupuestos','pagos','ordenes_trabajo','gastos','ctaemp','comisiones','stock'])a.deepEqual(f.get('sisventas/'+p),before[p]??null,p);for(const p of ['sv_client_history','sv_client_history_config','sv_sale_financial_dependencies'])a.equal(f.get(p),null);
  a.equal((await bridge.resume(op,async()=>{})).persistenciaPendiente,false);a.equal(f.get('sisventas/ventas/sale/audit').length,1);a.deepEqual(f.get('sv_fiscal_emissions/'+op),job);
 }finally{await f.close();}
});
test('partial targeted graph never lets the fiscal runtime attach a CAE without source maintenance',async()=>{
 const {f,commits,bridge}=await fixture();try{const op='b'.repeat(64),job={operationId:op,ventaKey:'sale',clase:'factura',facturaAnteriorCae:'',resultado:{cae:'FICTITIOUS-CAE-PENDING'}};f.set('sv_fiscal_emissions/'+op,job);f.set('sv_sale_delete_relations/config/ready',false);const before=f.get('sisventas');const reply=await bridge.resume(op,async()=>{});a.equal(reply.persistenciaPendiente,true);a.equal(reply.cae,job.resultado.cae);a.equal(commits.length,0);a.deepEqual(f.get('sisventas'),before);a.deepEqual(f.get('sv_fiscal_emissions/'+op),job);a.equal(f.get('sv_labor_guard'),null);}finally{await f.close();}
});
test('unchanged fiscal staging script includes the genuine graph module closure and exact fiscal leaf without an extra package',t=>{
 const Stage=require('../scripts/stage-guarded-invoice-function.cjs'),base=fs.mkdtempSync(path.join(os.tmpdir(),'fiscal-target-stage-')),source=path.join(base,'source'),destination=path.join(base,'staged'),functions='cloud-functions/emitir-factura',copied=new Map();fs.mkdirSync(source);t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const write=(name,bytes)=>{const out=path.join(source,name);fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,bytes);copied.set(name,bytes);};
 for(const name of fs.readdirSync(path.resolve(__dirname,'..',functions)))if(/\.(js|cjs|json)$/.test(name))write(functions+'/'+name,fs.readFileSync(path.resolve(__dirname,'..',functions,name)));
 function closure(name){if(copied.has(name))return;const bytes=fs.readFileSync(path.join(sourceRoot,name));write(name,bytes);if(!/\.(js|cjs)$/.test(name))return;for(const spec of Stage.requires(bytes.toString('utf8'),name)){if(!spec.startsWith('.'))continue;const stem=path.posix.normalize(path.posix.join(path.posix.dirname(name),spec)),file=[stem,stem+'.js',stem+'.cjs',stem+'.json',stem+'/index.js'].find(p=>fs.existsSync(path.join(sourceRoot,p)));a(file,'Missing literal dependency '+name+' -> '+spec);closure(file);}}
 closure('cotizador/labor-guard.js');closure('cotizador/labor-rtdb-store.js');
 const git=args=>execFileSync('git',args,{cwd:source,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();git(['init','--quiet']);git(['config','core.autocrlf','false']);git(['add','.']);git(['-c','user.name=Fictitious test','-c','user.email=fixture@example.invalid','commit','--quiet','-m','Fictitious frozen fiscal closure']);
 const result=Stage.stage({source,expectedCommit:git(['rev-parse','HEAD']),destination,apply:true});
 for(const name of ['sale-delete-target-index.js','sale-delete-target-index-delta.js','sale-delete-target-projections.js','sale-delete-target-preparation.js']){const entry=result.manifest.files.find(x=>x.path==='vendor/labor/'+name);a(entry,'Missing genuine graph dependency '+name);a.equal(entry.sha256,crypto.createHash('sha256').update(fs.readFileSync(path.join(sourceRoot,'cotizador',name))).digest('hex'));}
 a.deepEqual(Object.keys(result.manifest.externalPackages),['fast-xml-parser','firebase-admin','firebase-functions','google-auth-library','node-forge']);a.deepEqual(fs.readFileSync(path.join(destination,'labor-bridge.cjs')),fs.readFileSync(path.resolve(__dirname,'..',functions,'labor-bridge.cjs')));a.equal(typeof require(path.join(destination,'vendor/labor/sale-delete-target-index.js')).prepare,'function');
});
