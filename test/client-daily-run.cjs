'use strict';
const vm=require('node:vm'),a=require('node:assert/strict'),{webcrypto}=require('node:crypto');
const source=require('./helpers/active-app').readActiveApp().source;
const Edit=require('../js/core/v4/client-address-edit'),Labor=require('../js/core/labor-writes'),Guard=require('../js/core/guarded-writes');
async function run(mode,retired=false){
 const db={clientes:{c:{id:'C',nombre:'Norte',dir:'Azul',activo:true}},clientes_unificados_indice:{c:{clienteKey:'g',sedeKey:'office'}},
 clientes_unificados:{g:{esquema:1,principalLegacyFbKey:'c',legacyFbKeys:['c'],cantidadSedes:1,sedes:{office:{legacyFbKey:'c',legacyId:'C',direccion:'Azul'}}}}};
 for(let i=0;i<449;i++)db.clientes['k'+i]={nombre:'Prueba '+i,id:'K'+i};
 let sdk=0,http=0,subscriptions=0;
 const ready=Promise.withResolvers(),value=p=>structuredClone(p.split('/').slice(1).reduce((r,k)=>r?.[k],db)??null);
 const snapshot=p=>({val:()=>value(p),child:k=>snapshot(p+'/'+k)});
 function subscribe(path,fn){subscriptions++;fn(snapshot(path));return ()=>{};}
 const root={crypto:webcrypto,console,structuredClone,setTimeout,performance,requestAnimationFrame:setImmediate,requestIdleCallback:()=>{},
  currentRole:'admin',currentUserUid:'u',currentUser:'Test',fbAuth:{currentUser:{uid:'u'}},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},
  FB_PATHS:{clientes:'sisventas/clientes'},fbRef:(_,p)=>p,fbOnValue:subscribe,fbPush:()=>({key:'newKey'}),
  _svModuleListeners:{},_suscribirModuloUnaVez(k,p,fn){root._svModuleListeners[k]=()=>{};subscribe(p,fn);},
  svCapturarContextoOperacion:()=>()=>true,svPuedeLeerDominio:()=>true,permisoModulo:()=>true,tienePermiso:()=>true,SVDataReadiness:{status:()=>({ready:true})},
  _svEsPaginaActiva:p=>p==='clientes',mostrarEstadoCargaClientes(){},invalidarCacheClientes(){},svMarcarDatoInicialListo(){},
  document:{querySelector:()=>null,getElementById:()=>null},programarRenderTablaClientes:()=>ready.resolve(performance.now()),
  SVV4ClientAddressEdit:Edit,SVGuardedWrites:Guard,SVClientAccountHost:{coordinated:()=>true},_clienteCategoriaSede:()=>'',_clienteClaveEstructura:()=> 'gNew',
  async fetch(url,options){http++;const body=JSON.parse(options.body);a.equal(Object.keys(body.expectedHashes).length,3);
   for(const [p,h]of Object.entries(body.expectedHashes))a.equal(h,await root.SVLaborWrites.hash(value(p)));
   if(mode==='edit')a.equal(body.value['sisventas/clientes/c/telefono'],'123');
   else a.equal(body.value['sisventas/clientes/newKey'].nombre,'Alta');
   return Response.json({ok:true,committed:true});}};
 root.window=root;
 root.SVLaborWrites=Labor.create(root);const abort=()=>a.fail('escritura SDK');
 root.SVLaborWrites.install({endpoint:'https://fixture.invalid/laboral/escritura',headers:async()=>({}),sdk:{ref:(_,p)=>p,get:async p=>{sdk++;return snapshot(p)},set:abort,update:abort,push:()=>({key:"newKey"}),remove:abort,runTransaction:abort}});
 vm.createContext(root);
 for(const [start,end]of [['function fbCargarClientes()', '// Actualiza el historial conservando'],['function fbCargarClientesUnificados()', 'function _svAgregarPagoIndice'],['function _clienteContextoPersistencia(', 'function normalizarProductosFirebase(']]){
  vm.runInContext(source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start))),root);
 }
 const t=performance.now();root.fbCargarClientesUnificados();root.fbCargarClientes();const query=(await ready.promise)-t;
 a.equal(root.clientesData.length,450);const base=root.clientesData.find(c=>c.fbKey==='c');
 const row=mode==='edit'?{...base,telefono:'123'}:{id:'X',nombre:'Alta',dir:'Verde',...(mode==='site'?{_clienteEstructuraDestinoKey:'g'}:{})};
 if(retired)root._svModuleListeners.clientesUnificados=()=>{};
 const start=performance.now();const result=await root.fbGuardarCliente(row,mode==='edit'?{baseEdicion:base}:{});
 const ms=performance.now()-start;a.equal(result.cliente.fbKey,mode==='edit'?'c':'newKey');a.equal(http,1);
 return {mode,ms,query,sdk,http,subscriptions};
}
module.exports=run;
