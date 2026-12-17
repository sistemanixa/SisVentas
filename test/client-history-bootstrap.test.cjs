'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../js/modules/client-history-bootstrap.v1.js'),'utf8');
for(const rollout of [undefined,{schema:1,enabled:false}])test('history bootstrap stays inert without an explicit reviewed rollout '+JSON.stringify(rollout),()=>{let calls=0;const root={SV_CLIENT_HISTORY_ROLLOUT:rollout,document:{readyState:'complete'},fetch:()=>{calls++;throw Error('No network');},SVClientHistoryHost:{install:()=>assert.fail('No replacement of legacy history')}};vm.runInNewContext(source,{window:root});assert.equal(calls,0);assert.equal(root.SVClientHistoryBootstrap.install(),null);assert.equal(root.SVClientHistoryRuntime,undefined);});
// Candidate post-cut contract only; this does not assert remote activation.
test('final release enables reviewed Accounts while History remains explicitly disabled',()=>{const index=fs.readFileSync('index.html','utf8');assert.match(index,/SV_CLIENT_HISTORY_ROLLOUT=Object.freeze\(\{schema:1,enabled:false\}\)/);assert.match(index,/SV_CLIENT_ACCOUNTS_ROLLOUT=Object.freeze\(\{schema:1,enabled:true\}\)/);for(const name of ['client-history-audience.v1.js','client-history-service-reader.v1.js','client-history-host.v1.js','client-history-bootstrap.v1.js','client-account-mode.v1.js','client-account-reader.v1.js','client-account-host.v1.js'])assert(index.includes(name));assert(index.indexOf('SV_CLIENT_ACCOUNTS_ROLLOUT')<index.indexOf('src="./js/modules/client-account-host.v1.js'));});
function fixture(){const calls=[],user={uid:'u'},document=Object.assign(new EventTarget(),{readyState:'complete',hidden:false}),root={document,navigator:{onLine:true},currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:user},fbDB:{},location:{hash:'#/historialcliente'},PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:()=>true,tienePermiso:()=>true,SVDomainReads:{allows:()=>true},SVClientHistoryAudience:{plan:()=>({originals:'all'})},SV_CLIENT_HISTORY_ROLLOUT:{schema:1,enabled:true},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},SVClientHistoryServiceReader:{create:()=>({})},SVClientHistoryTimelineReader:{create:()=>({reset(){}})},SVClientHistoryCredentialsContext:{create:()=>({})},SVClientHistoryCredentialsHost:{create:()=>({begin(){},reset(){},dispose(){}})},SVServiceAuth:{headers:async()=>({})},SVClientHistoryHost:{install:(_,options)=>{root.options=options;return {dispose(){calls.push('dispose');}};}},volverListaPpto:()=>calls.push('cleanup'),verHistorialCliente:id=>calls.push(['history',id]),verPpto:key=>{root.pptoActualId=key;calls.push(['budget',key]);},abrirVentaDesdeHistorialCliente:key=>calls.push(['sale',key]),svNavegarDirecto:(page,task)=>{calls.push(['navigate',page]);root.location.hash='#/'+page;return task();},SVCommercialOwnership:{request:async(domain,key)=>{calls.push([domain,key]);return {record:{id:'PP-fiction',total:10}};}},pptoData:[{fbKey:'another',total:99}],notify:message=>calls.push(['error',message])};vm.runInNewContext(source,{window:root});return {root,calls};}
test('history budget opens exact authorized original outside local cache then returns after original cleanup',async()=>{const {root,calls}=fixture();await root.options.navigateOriginal('presupuestos','cold key',{clientId:'client',address:'A',tab:'presupuestos'});assert.deepEqual(JSON.parse(JSON.stringify(root.pptoData)),[{fbKey:'another',total:99},{id:'PP-fiction',total:10,fbKey:'cold key'}]);assert.deepEqual(calls,[['presupuestos','registro/cold%20key'],['navigate','presupuesto'],['budget','cold key']]);root.volverListaPpto();assert.deepEqual(calls.slice(-2),['cleanup',['history','client']]);});
test('budget permission failure retains local context and performs no navigation',async()=>{const {root,calls}=fixture(),before=JSON.stringify(root.pptoData);root.SVCommercialOwnership.request=async()=>{throw Error('Denied fictitious');};await root.options.navigateOriginal('presupuestos','cold',{clientId:'client'});assert.equal(JSON.stringify(root.pptoData),before);assert.deepEqual(calls,[['error','Denied fictitious']]);});
for(const change of [r=>r.fbDB={},r=>r.fbAuth.currentUser={uid:'u'},r=>r.currentRole='tecnico',r=>r.PERMISOS_ROLES.admin.indiceRevision++])test('late budget original cannot populate changed context '+change.toString(),async()=>{const {root,calls}=fixture();let release;root.SVCommercialOwnership.request=()=>new Promise(resolve=>{release=resolve;});const pending=root.options.navigateOriginal('presupuestos','cold',{clientId:'client'});change(root);release({record:{total:5}});await pending;assert.equal(root.pptoData.length,1);assert.equal(calls.length,0);});
test('return after session change performs cleanup without exposing previous history',async()=>{const {root,calls}=fixture();await root.options.navigateOriginal('presupuestos','cold',{clientId:'client'});root.fbAuth.currentUser={uid:'u'};root.volverListaPpto();assert.equal(calls.at(-1),'cleanup');assert(!calls.some(call=>Array.isArray(call)&&call[0]==='history'));});

test('opening another budget cannot reuse the original history return context',async()=>{const {root,calls}=fixture();await root.options.navigateOriginal('presupuestos','cold',{clientId:'client'});root.pptoActualId='different';root.volverListaPpto();assert.equal(calls.at(-1),'cleanup');assert(!calls.some(call=>Array.isArray(call)&&call[0]==='history'));});

test('reinstalar Historial deja un único dueño y retirar la instancia anterior es inocuo',()=>{
 const {root,calls}=fixture(),api=root.SVClientHistoryBootstrap,first=api.install();
 vm.runInNewContext(source,{window:root});
 assert.equal(root.SVClientHistoryBootstrap,api);
 first.dispose();
 const second=api.install(),back=root.volverListaPpto;
 assert.notEqual(first,second);
 first.dispose();
 assert.equal(root.volverListaPpto,back);
 assert.deepEqual(calls,['dispose']);
 second.dispose();
 assert.deepEqual(calls,['dispose','dispose']);
});
for(const action of ['venta','salir','error'])test('Historial descarta presupuesto tardío tras '+action,async()=>{
 const {root,calls}=fixture(),gate=Promise.withResolvers();
 root.SVCommercialOwnership.request=()=>gate.promise;
 const pending=root.options.navigateOriginal('presupuestos','cold',{clientId:'client'});
 if(action==='venta')await root.options.navigateOriginal('ventas','V1',{});
 else for(const page of ['dashboard','historialcliente']){
  root.location.hash='#/'+page;
  root.document.dispatchEvent(Object.assign(new Event('sisventas:page-changed'),{detail:{page}}));
 }
 if(action==='error')gate.reject(Error('respuesta retirada'));
 else gate.resolve({record:{id:'PP-fiction',total:10}});
 await pending;
 assert.deepEqual(calls,action==='venta'?[['sale','V1']]:[]);
 assert.deepEqual(root.pptoData,[{fbKey:'another',total:99}]);
});
