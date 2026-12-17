'use strict';
// Node-only integration: the complete UI module and real SDK facade/writer use
// fictitious SDK transport plus the shared business, materializer and projector.
const fs=require('node:fs'),vm=require('node:vm'),Commercial=require('../../js/core/purchase-commercial');
const backendFixture=require('./purchase-commercial-ui-fixture.cjs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await tick();}throw Error('Fictitious purchase stage did not settle');}
module.exports=async function fixture(options={}){
 const sale={id:'V-FICTICIA',cliente:'Cliente ficticio',creadoPorUid:'original_creator',responsableUid:'assigned_user',comisionados:[{uid:'employee',porcentaje:12}],
  subtotal:400,iva:84,total:484,fecha:'2020-01-01',items:[{cod:'P',productoKey:'p',qty:2,punit:200,sub:400,costoUnitarioCompra:35,costoTotalCompra:70}],audit:[{accion:'Original',usuario:'original_creator'}]};
 const initial={ventas:{sale},listas_materiales:{},ordenes:{},productos:{p:{codigo:'P',nombre:'Producto ficticio',activo:true,unidad:'Unidad',proveedores:[{proveedorKey:'provider',nombre:'Proveedor ficticio',precio:60,disponibilidad:'disponible'}]}},
  proveedores:{provider:{nombre:'Proveedor ficticio',activo:true,pais:'Argentina'}},inventario_operativo:{p:{general:7,reservado:3,enCompra:4,consumido:2}}};
 options.change?.(initial);const backend=await backendFixture({initial}),originalSale=await backend.read('sisventas/ventas/sale'),originalInventory=await backend.read('sisventas/inventario_operativo');
 backend.state.sv_purchase_protocol={config:{schema:1,ready:true,approvalSchema:2}};
 const callbacks=new Map(),listeners=new Map(),storage=new Map(),reads=[],attempts=[],opened=[],notes=[],legacy=[];let serial=0,releaseSale;
 const saleGate=options.holdSaleRead?new Promise(resolve=>releaseSale=resolve):Promise.resolve();
 const document={querySelector:()=>null,querySelectorAll:()=>[],getElementById:()=>null,
  addEventListener(name,fn){const set=listeners.get(name)||new Set();listeners.set(name,set);set.add(fn);},removeEventListener:(name,fn)=>listeners.get(name)?.delete(fn),
  dispatchEvent(event){for(const fn of listeners.get(event.type)||[])fn(event);}};
 const denyLegacy=name=>(...args)=>{legacy.push({name,args});throw Error('No legacy or HTTP business write allowed');};
 const root={document,currentUserUid:'fixture_admin',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},fbDB:{},fbAuth:{currentUser:{uid:'fixture_admin',getIdTokenResult:async()=>({claims:{}})}},
  crypto:{randomUUID:()=> 'preparation_fixture_'+(++serial)},CustomEvent:class{constructor(type){this.type=type;}},
  sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  permisoModulo:()=>true,notify:message=>notes.push(message),fetch:denyLegacy('HTTP'),fbRunTransaction:denyLegacy('legacy transaction'),fbUpdate:denyLegacy('separate sale update'),fbPush:denyLegacy('legacy push')};
 function emit(state){for(const[path,set]of callbacks){const value=path.split('/').reduce((row,key)=>row?.[key],state)??null;for(const sub of [...set])sub.next({val:()=>structuredClone(value)});}}
 const sdk={ref:(_db,path='')=>path,get:async path=>{reads.push(path);if(path==='sisventas/ventas/sale')await saleGate;const value=await backend.read(path);return{val:()=>value};},
  onValue(path,next,error){const set=callbacks.get(path)||new Set(),sub={next,error};callbacks.set(path,set);set.add(sub);queueMicrotask(async()=>{if(!set.has(sub))return;if(options.rejectProjectionWait&&path.startsWith('sv_purchase_pending/'))return error(Error('Fictitious projection wait unavailable'));const value=await backend.read(path);if(set.has(sub))next({val:()=>value});});return()=>set.delete(sub);},
  async update(_ref,patch){const request=Object.keys(patch).some(path=>path.startsWith('sv_purchase_requests/'));attempts.push({request,patch:structuredClone(patch)});if(options.rejectRequest&&request)throw Error('Fictitious precommit refusal');const updated=await backend.update(patch);emit(updated);if(options.loseCommitAck&&!request)throw Error('Fictitious lost business ACK');}};
 require('./purchase-action-ui-fixture.cjs').configure(root);
 root.fbApp={options:{databaseURL:'https://purchase-fixture.invalid/'}};root.fbDB.app=root.fbApp;
 root.SVPurchaseCommercial=Commercial.create(root);root.SVPurchaseCommercial.install(sdk);
 vm.runInNewContext(fs.readFileSync(require.resolve('../../js/modules/purchase-orders.js'),'utf8'),{window:root,document,console,setTimeout,clearTimeout,structuredClone,Map,Date,Promise,fetch:root.fetch},{filename:'purchase-orders.actual.js'});
 const state=root.SisVentasCompras.state;const nodes=new Map(['oc-material-list-modal','oc-material-list-modal-title','oc-material-list-modal-body','oc-material-summary'].map(id=>[id,{id,style:{},querySelectorAll:()=>[]}]));
 Object.defineProperty(nodes.get('oc-material-list-modal').style,'display',{set(v){if(v==='flex')opened.push(state.activeList.fbKey);}});
 document.getElementById=id=>nodes.get(id)||null;
 root.ocAbrirSimuladorParaguay=()=>opened.push(state.activeList.fbKey);
 return{backend,root,state,reads,attempts,opened,notes,legacy,originalSale,originalInventory,options,until,
  call:(value={fbKey:'sale'},settings)=>root.crearListaMaterialesDesdeVenta(value,settings),releaseSale:()=>releaseSale?.(),
  descriptor:()=>{const raw=storage.get('sv:purchase:commercial:v2:'+encodeURIComponent(new URL(root.fbApp.options.databaseURL).origin)+':fixture_admin');return raw?JSON.parse(raw):null;},
  async project(){emit(await backend.project());await tick();},
  async close(){for(const set of callbacks.values())for(const sub of [...set])sub.error(Error('Fictitious test ended'));await tick();}};
};
