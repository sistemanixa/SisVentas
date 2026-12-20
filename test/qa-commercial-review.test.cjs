'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {DatabaseSync}=require('node:sqlite');
const {mount}=require('./helpers/qa-commercial-review.cjs');
const {fixture}=require('./helpers/scoped-client-fixture.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
async function run(t,mode){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'qa-review-'));
 let close;
 t.after(()=>{close?.();fs.rmSync(directory,{recursive:true,force:true});});
 const f=fixture(),raw={};
 for(const k of ['clientes','clientes_unificados','clientes_unificados_indice'])raw[k]=f.row(k);
 for(const key of f.group.legacyFbKeys){
  Object.assign(raw.clientes[key],{activo:false,activoRevision:2});
  f.group.sedes['sede_'+key].activo=false;
 }
 raw.clientes.otro={id:'103',nombre:'Control'};
 raw.ventas={v:{id:'V1',clienteFbKey:mode==='linked'?'segunda':'otro',total:500,responsableUid:'u',fecha:'2026-11-01'}};
 const backend=await createCoordinatedBackend(raw),{state}=backend;
 const user={uid:'u',authUid:'u',role:'admin',active:true,permissionRevision:1,impersonating:false,accessVersion:1,sessionId:'sess'};
 const trace=[],questions=[],messages=[],store=new Map();
 const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const view=vm.createContext({fbDB:{},currentUserUid:user.uid,location:{hash:'#clientes'},
  esAdmin:()=>user.role==='admin',tienePermiso:k=>k==='clientes.eliminar'&&state.sv_permisos.admin.acciones.clientes.eliminar===true,
  svCapturarContextoOperacion:()=>()=>user.active,notify:m=>messages.push(m),svAlert:m=>messages.push(m),
  svConfirm:async m=>{questions.push(m);return false;}});
 const connect=()=>mount({directory,session:()=>user,backend,view,storage,trace});
 if(mode==='incomplete')return a.throws(connect,{reason:'credentials-coverage'});
 const marker=owner=>({kind:'v4-fictional',owner});
 state.sisventas.credencialesPorCliente={principal:{demoA:marker('principal')},otro:{demoC:marker('otro')}};
 state.sisventas.credenciales={'102':{demoB:marker('segunda')}};
 state.sv_permisos={admin:{indiceRevision:1,indiceVersion:2,indiceModulos:{venta:true,detalle:true,clientes:true,ordentrabajo:true},
  acciones:{clientes:{editar:true,eliminar:mode!=='denied'}}}};
 state.sv_access_resets={u:{version:1}};
 const G=require('../cotizador/sale-delete-target-index'),F=require('../cotizador/sale-financial-dependencies-model');
 apply(state,(await G.prepare(Object.fromEntries(G.roots.map(k=>[k,state.sisventas[k.split('/')[1]]||null])),{generation:'demo-index'})).patch);
 apply(state,(await F.prepare({ventas:raw.ventas,gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'demo-index'})).patch);
 if(mode==='denied')return a.throws(connect,{reason:'authority'});
 const before=structuredClone(state);
 close=connect();
 const db=new DatabaseSync(path.join(directory,'client-coordinator.sqlite'),{readOnly:true});
 const rows=()=>db.prepare('SELECT * FROM records ORDER BY k').all();
 try{
 const stored=rows();
 const {source,index}=require('./helpers/active-app').readActiveApp();
 vm.runInContext('globalThis.window=globalThis',view);
 for(const name of ['admin-delete-controller','client-group-review']){
  const script='js/core/v4/'+name+'.js';
  a.ok(index.includes('./'+script));vm.runInContext(fs.readFileSync(path.join(__dirname,'..',script),'utf8'),view);
 }
 for(const [start,end] of [['var _clientesIndicePorClave','function clienteTelefono('],['async function revisarBorradoClienteV4(','function eliminarClienteDesdeHistorial(']]){
  const i=source.indexOf(start),j=source.indexOf(end,i);a.ok(i>=0&&j>i);vm.runInContext(source.slice(i,j),view);
 }
 view.clientesData=Object.entries(raw.clientes).map(([fbKey,c])=>({...c,fbKey}));
 view.clientesUnificadosIndice=raw.clientes_unificados_indice;view.clientesUnificadosData=raw.clientes_unificados;
 view.invalidarCacheClientes();view.reconstruirCacheClientes();
 const click=()=>view.eliminarCliente({dataset:{cid:'principal',alcance:'grupo'}});
 const port=view.SVClientGroupPort;
 await a.rejects(port.send('confirm',{}),/fuera del ensayo/);
 if(mode==='drift')state.sisventas.ventas.v.clienteFbKey='segunda';
 await click();
 if(mode==='drift'){a.deepEqual(trace,[]);state.sisventas.ventas.v.clienteFbKey='otro';}
 else if(mode==='linked'){a.deepEqual(trace,['preview']);a.match(messages.join(),/vínculos/);}
 else{
  a.deepEqual(trace,['preview','cancel'],messages.join());
  a.match(questions[0],/Lugar 0/);a.match(questions[0],/Lugar 1/);a.match(questions[0],/Credenciales a eliminar: 2/);
  a.equal(db.prepare('SELECT count(*) n FROM cancelled').get().n,1);
 }
 a.equal(questions.length,mode==='cancel'?1:0);
 a.deepEqual(rows(),stored);a.deepEqual(state,before);a.equal(store.size,0);
 }finally{db.close();}
}
for(const mode of ['incomplete','denied','linked','cancel','drift'])test('F4 comercial SQLite '+mode,t=>run(t,mode));

test('F4 dos sedes del arnés comercial original, antes de abrir HTTP',async t=>{
 const file=path.join(__dirname,'fixtures','commercial-full-app.cjs');
 const code=fs.readFileSync(file,'utf8');
 const i=code.indexOf('async function start('),j=code.indexOf(' const paymentHistoryHandler=',i);
 a.ok(i>=0&&j>i);
 const prefix=code.slice(i,j);
 a.doesNotMatch(prefix,/listen\(|createServer\(|fetch\(/);
 const start=vm.runInNewContext('('+prefix+'return backend;})',{
  Buffer,Model:require('../cotizador/commercial-pages-model'),createCoordinatedBackend
 });
 const backend=await start({twoOffices:true,count:2,budgetSDK:false});
 const {clientes_unificados,ventas}=backend.state.sisventas;
 a.equal(clientes_unificados.group.sedes.extra.activo,true);
 a.equal(ventas.fixture1.clienteFbKey,'b');
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'qa-f4-original-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const user={uid:'u',authUid:'u',role:'admin',active:true,permissionRevision:1,impersonating:false,accessVersion:1,sessionId:'sess'};
 a.throws(()=>mount({directory,session:()=>user,backend,view:{fbDB:{},currentUserUid:'u'}}),{reason:'credentials-coverage'});
 a.deepEqual(fs.readdirSync(directory),[]);
});
