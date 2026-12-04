'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const N=require('./helpers/ot-fields-native-rules-fixture.cjs'),{fixture}=require('./helpers/ot-additional-products-fixture.cjs');
const Graph=require('../cotizador/sale-delete-target-index'),{createLaborGuard}=require('../cotizador/labor-guard'),{createLaborRtdbStore}=require('../cotizador/labor-rtdb-store'),{createLaborWriteGateway}=require('../cotizador/labor-write-gateway');
const runtime=N.prerequisites();runtime.missing=runtime.missing.filter(s=>!s.startsWith('SV_OT_FIELDS_RULES_BASE='));runtime.rulesBase=process.env.SV_PURCHASE_RULES_BASE;if(!runtime.rulesBase||!fs.existsSync(runtime.rulesBase))runtime.missing.push('SV_PURCHASE_RULES_BASE');
const put=(root,p,v)=>{const a=p.split('/');let r=root;for(const k of a.slice(0,-1))r=r[k]??={};r[a.at(-1)]=structuredClone(v);};
for(const role of process.env.SV_OT_NATIVE_ROLE?[process.env.SV_OT_NATIVE_ROLE]:['admin','administrativo'])test('OT additional documental '+role+' Gateway/Guard/Store con Rules8c0b e índices genuinos',{timeout:90000,skip:runtime.missing.length?runtime.missing.join('; '):false},async t=>{
 const f=fixture(role),state={sv_labor_config:{schema:1,ready:true},sisventas:{clientes:{C:{id:'CF',nombre:'Cliente ficticio'}}}};
 for(const [p,v]of Object.entries(f.rows))put(state,p,v);
 state.sv_permisos[role].indiceModulos.soporte=true;
 state.sv_record_list_config={schema:1,ready:true};state.sv_operational_read_config={schema:1,ready:true};
 for(const [p,v]of Object.entries(require('../cotizador/record-list-model').plan(f.otPath,null,state.sisventas.ordenes_trabajo.O,'seed-ot')))put(state,p,v);
 Object.assign(state.sisventas.ventas.S,{responsableUid:'other',clienteFbKey:'C',cliente:'Cliente ficticio',fecha:'2026-12-04'});
 // Fresh expectedHashes must include all originals used by real projections.
 f.body.expectedHashes[f.salePath]=require('../cotizador/labor-guard').digest(state.sisventas.ventas.S);
 const pages=await require('../cotizador/commercial-pages-projections').prepare({sales:state.sisventas.ventas,payments:{},owner:()=> 'other',generation:'fiction-pages',nativeCollections:true}),accounts=await require('../cotizador/client-account-projections').prepare({sales:state.sisventas.ventas,payments:{},customers:{clients:state.sisventas.clientes,structures:{},index:{}},owner:()=> 'other',generation:'fiction-accounts'});
 for(const [p,v]of Object.entries({...pages.patch,...accounts.patch,...require('../cotizador/payment-membership-index').buildIndex({},{generation:'fiction-membership',ready:true}).patch}))put(state,p,v);
 state.sv_commercial_pages_config={schema:1,ready:true,generation:'fiction-pages',nativeCollectionsReady:true,nativeCollectionsSchema:1};state.sv_client_accounts_config={schema:1,ready:true,generation:'fiction-accounts'};
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,p.split('/').reduce((v,k)=>v?.[k],state)??null])),{generation:'fiction-ot'});for(const [p,v]of Object.entries(graph.patch))put(state,p,v);
 const native=await N.create({sourceRoot:path.resolve(__dirname,'..'),state,runtime,exactRules:true}),commits=[];
 const fetchImpl=async(input,options={})=>{const u=new URL(input),encoded=u.searchParams.get('auth_variable_override'),headers=new Headers(options.headers);if(encoded){const a=JSON.parse(encoded),encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),now=Math.floor(Date.now()/1000);u.searchParams.delete('auth_variable_override');u.searchParams.set('auth',encode({alg:'none',typ:'JWT'})+'.'+encode({iss:'https://securetoken.google.com/'+native.ns,aud:native.ns,sub:a.uid,user_id:a.uid,iat:now,exp:now+300,...a.token,firebase:{sign_in_provider:'custom'}})+'.');headers.delete('Authorization');if(options.method==='PATCH'){commits.push(JSON.parse(options.body));if(process.env.SV_OT_NATIVE_CAPTURE==='true'){const dir=path.resolve(__dirname,'../tmp/ot-additional-native-debug-20261204',role);fs.mkdirSync(dir,{recursive:true});for(const [name,value]of Object.entries({state:await native.get(),patch:JSON.parse(options.body),override:a}))fs.writeFileSync(path.join(dir,name+'.fictional.json'),JSON.stringify(value));fs.copyFileSync(runtime.rulesBase,path.join(dir,'rules.private.json'));console.error('Captura exclusivamente ficticia:',dir);}}}return fetch(u,{...options,headers});};
 const store=createLaborRtdbStore({databaseURL:native.base+'/?ns='+native.ns,accessToken:async()=>'owner',fetchImpl}),guard=createLaborGuard({store,commercialPages:true,clientAccounts:true,saleDeleteRelations:true,operationalSummaries:true}),db={ref:p=>({get:async()=>({val:()=>native.get(p)})})};
 try{
  if(role==='administrativo')await assert.rejects(store.readAsUser(f.salePath,f.actor));else await store.readAsUser(f.salePath,f.actor);
  await store.readAsUser(f.otPath,f.actor);
  for(const p of Object.keys(f.body.expectedHashes))f.body.expectedHashes[p]=require('../cotizador/labor-guard').digest(await native.get(p));
  const gateway=createLaborWriteGateway({guard,store,db,enabled:true});await gateway.write(f.actor,f.body);
  assert.equal(commits.length,1);const after=await native.get(f.salePath);assert.deepEqual(after.items[0],state.sisventas.ventas.S.items[0]);assert.equal(after.items.length,2);assert.equal(after.total,140);assert.equal(after.responsableUid,'other');assert.equal(await native.get('sisventas/inventario_operativo'),null);
  Graph.validateRecord(f.salePath,after,await native.get(Graph.recordPath(f.salePath)));
  for(const [name,change]of Object.entries({entregada:r=>{r.entregada=2;},instalada:r=>{r.instalada=2;},custodia:r=>{r.custodiaActiva=true;},stock:r=>{r.stockPendiente=true;}}))await t.test('no admite '+name,async()=>{await native.request('','PUT',state);const bad=structuredClone(f.body);change(bad.value[f.otPath+'/materiales'][0]);await assert.rejects(gateway.write(f.actor,bad));assert.equal(commits.length,1);assert.equal((await native.get(f.salePath)).total,100);assert.equal(await native.get('sisventas/inventario_operativo'),null);});
 }finally{await native.close();}
});
