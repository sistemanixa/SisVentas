'use strict';
// Pure Node: actual UI module/SDK adapter/writer plus business/projection models.
// This fixture provides no HTTP, browser, emulator or Rules authority.
const fs=require('node:fs'),vm=require('node:vm'),Commercial=require('../../js/core/purchase-commercial');
const backendFixture=require('./purchase-commercial-ui-fixture.cjs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function until(predicate){const end=performance.now()+5000;do{if(predicate())return;await tick();}while(performance.now()<end);throw Error('Fictitious SDK stage did not settle');}
function element(tag='button'){
 const attrs=new Map(),node={tagName:tag.toUpperCase(),dataset:{},style:{},disabled:false,isConnected:true,children:[],_html:'',_text:'',
  setAttribute(name,value){attrs.set(name,String(value));},getAttribute:name=>attrs.get(name)??null,removeAttribute:name=>attrs.delete(name),
  append(...children){for(const child of children)if(typeof child==='object'){child.parentNode=this;this.children.push(child);}},
  prepend(child){child.parentNode=this;this.children.unshift(child);},
  querySelector(selector){return this.children.find(child=>selector==='button'?child.tagName==='BUTTON':selector==='[data-commercial-pending]'&&child.dataset.commercialPending==='true')||null;},
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.isConnected=false;}};
 Object.defineProperties(node,{innerHTML:{get:()=>node._html,set:value=>{node._html=String(value);node._text=node._html.replace(/<[^>]*>/g,'');}},textContent:{get:()=>node._text,set:value=>{node._text=String(value);node._html=node._text;}}});return node;
}
module.exports=async function fixture(options={}){
 const initial={ordenes:{},listas_materiales:{},ventas:{},productos:{p:{codigo:'P',nombre:'Producto ficticio',activo:true}},
  inventario_operativo:{p:{general:7,reservado:3,enCompra:4,consumido:2},other:{general:11,reservado:1,enCompra:8,consumido:5}}};
 const backend=await backendFixture({initial}),initialInventory=await backend.read('sisventas/inventario_operativo');
 backend.state.sv_purchase_protocol={config:{schema:1,ready:true,approvalSchema:2}};
 const listeners=new Map(),events=new Map(),storage=new Map(),attempts=[],reads=[],notes=[],legacy=[],button=element(),modal=element('div'),body=element('div');
 button.innerHTML='Guardar borrador';button.setAttribute('onclick','ocGuardarOrdenManualV2()');modal.style.display='flex';
 const provider={value:'provider',selectedIndex:0,options:[{dataset:{name:'Proveedor ficticio'}}]},date={value:'2026-12-04'};
 const ids={'oc-manual-save':button,'oc-manual-modal':modal,'oc-manual-modal-body':body,'oc-manual-provider':provider,'oc-manual-date':date};
 const document={getElementById:id=>ids[id]||null,createElement:element,
  querySelector:selector=>selector==='#oc-manual-save'?button:selector==='[data-commercial-pending] button'?body.querySelector('[data-commercial-pending]')?.querySelector('button')||null:null,
  querySelectorAll:selector=>selector==='#oc-order-modal button[onclick],#oc-manual-modal button[onclick],#oc-material-list-modal button[onclick]'?[button]:selector==='#oc-order-modal-body,#oc-manual-modal-body,#oc-material-list-modal-body'?[body]:[],
  addEventListener(name,fn){const set=events.get(name)||new Set();events.set(name,set);set.add(fn);},removeEventListener(name,fn){events.get(name)?.delete(fn);},
  dispatchEvent(event){for(const fn of events.get(event.type)||[])fn(event);return true;}};
 const denyLegacy=name=>(...args)=>{legacy.push({name,args});throw Error('Legacy business writer must not run');};
 let sequence=0,releaseRequest;const requestGate=options.holdRequest?new Promise(resolve=>releaseRequest=resolve):Promise.resolve();
 const root={document,currentUserUid:'fixture_admin',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true},acciones:{ordenes:{crearManual:true}}}},SVPurchaseActionPolicy:require('../../js/core/purchase-action-policy.v1'),fbDB:{},
  fbAuth:{currentUser:{uid:'fixture_admin',getIdTokenResult:async()=>({claims:{}})}},
  crypto:{randomUUID:()=> 'manual_fixture_'+(++sequence)},sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  CustomEvent:class{constructor(type){this.type=type;}},notify:message=>notes.push(message),
  fetch:denyLegacy('fetch'),fbPush:denyLegacy('push'),fbUpdate:denyLegacy('separate update'),fbRunTransaction:denyLegacy('separate inventory transaction')};
 function broadcast(state){for(const[path,set]of listeners){const value=path.split('/').reduce((v,key)=>v?.[key],state)??null;for(const sub of [...set])sub.next({val:()=>structuredClone(value)});}}
 const sdk={ref:(_db,path='')=>path,get:async path=>{reads.push(path);const value=await backend.read(path);return{val:()=>value};},
  onValue(path,next,error){const set=listeners.get(path)||new Set(),sub={next,error};listeners.set(path,set);set.add(sub);
   queueMicrotask(async()=>{if(!set.has(sub))return;if(options.failReceipt&&path.startsWith('sv_purchase_receipts/'))return error(Error('Fictitious receipt connection unavailable'));const value=await backend.read(path);if(set.has(sub))next({val:()=>value});});return()=>set.delete(sub);},
  async update(_ref,patch){const request=Object.keys(patch).some(path=>path.startsWith('sv_purchase_requests/'));attempts.push({request,patch:structuredClone(patch)});if(request)await requestGate;if(!request&&options.rejectCommit)throw Error('Fictitious atomic commit denied');const result=await backend.update(patch);broadcast(result);if(request&&options.loseRequestAck||!request&&options.loseCommitAck)throw Error('Fictitious acknowledgement lost');}};
 root.fbApp={options:{databaseURL:'https://purchase-fixture.invalid/'}};root.fbDB.app=root.fbApp;
 root.SVPurchaseCommercial=Commercial.create(root);root.SVPurchaseCommercial.install(sdk);
 const context={window:root,document,console,setTimeout,clearTimeout,structuredClone,Map,Date,Promise,fetch:root.fetch};
 vm.runInNewContext(fs.readFileSync(require.resolve('../../js/modules/purchase-orders.js'),'utf8'),context,{filename:'purchase-orders.actual.js'});
 const state=root.SisVentasCompras.state;state.manualItems=[{productoKey:'p',codigo:'P',cantidadOrdenada:2,cantidadRecibida:0,costoUnitario:5}];state.orders=[];
 return{backend,state,root,button,modal,body,notes,legacy,attempts,reads,storage,initialInventory,options,
  save:()=>root.ocGuardarOrdenManualV2(),releaseRequest:()=>releaseRequest?.(),
  descriptor:()=>{const raw=storage.get('sv:purchase:commercial:v2:'+encodeURIComponent(new URL(root.fbApp.options.databaseURL).origin)+':fixture_admin');return raw?JSON.parse(raw):null;},
  orders:()=>backend.read('sisventas/ordenes'),inventory:()=>backend.read('sisventas/inventario_operativo'),
  async project(){broadcast(await backend.project());await tick();},
  async close(){for(const set of listeners.values())for(const sub of [...set])sub.error(Error('Fictitious test ended'));await tick();},until};
};
