'use strict';
const fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const {create}=require('../js/modules/ot-lifecycle'),{digest}=require('../cotizador/labor-guard');
const assert=require('node:assert/strict'),{fixture}=require('./helpers/ot-material-state-fixture.cjs');
const ui=fs.readFileSync(require.resolve('../js/modules/ot-material-custody'),'utf8');
async function measure(){
 const f=await fixture({estado:'en_curso'});
 f.state.sv_labor_config.otDeliveryStockVersion=1;
 const inv=f.state.sisventas.inventario_operativo.p;
 inv.general=1;inv.reservado=5;delete inv.asignaciones.s;
 f.setOT({...structuredClone(f.get('sisventas/ordenes_trabajo/ot')),tecnico:'Técnico',materiales:[...f.get('sisventas/ordenes_trabajo/ot').materiales,{productoKey:'a',cod:'A',desc:'Segundo',vendida:1,instalada:0}]});
 const ot={...structuredClone(f.get('sisventas/ordenes_trabajo/ot')),fbKey:'ot'};
 const nodes={},memory=new Map(),notes=[];
 for(const id of ['ot-materiales','ot-custodia-estado','ot-custodia-resumen','ot-btn-entregar-materiales',
  'ot-btn-todo-instalado','ot-btn-excepciones','page-ordentrabajo','ot-detalle-view']){
  nodes[id]={id,style:{},classList:{contains:()=>true,remove(){}},querySelectorAll:()=>[],parentNode:{insertBefore(){}}};
 }
 const target=new EventTarget();
 const document={body:{},documentElement:{},getElementById:id=>nodes[id]||null,createElement:()=>({style:{},querySelectorAll:()=>[]}),addEventListener:target.addEventListener.bind(target),dispatchEvent:target.dispatchEvent.bind(target)};
 let active=0,groups=0,peak=0,selector,visible,start,reads=0;
 for(const name of ['read','readAsUser','query','commit']){
  const call=f.store[name];
  f.store[name]=async(...args)=>{
   if(active++===0)groups++;
   peak=Math.max(peak,active);
   try{return await call(...args)}finally{active--}
  };
 }
 const calls=[];
 const w={document,otData:[ot],otActualId:'ot',currentUserUid:'u',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},
  crypto:webcrypto,fbAuth:{currentUser:{uid:'u'}},fbDB:{},location:{hash:'#/ordentrabajo'},tienePermiso:()=>true,
  SVCommercialMoney:require('../js/core/commercial-money.v1'),SVOTMaterialRows:require('../js/core/ot-material-rows-model'),
  SVLaborWrites:{hash:digest},SVServiceAuth:{headers:async()=>({})},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'memory'},
  sessionStorage:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},
  fbRef:(_,p)=>p,fbGet:async p=>{reads++;return {val:()=>structuredClone(f.get(p))}},
  notify:m=>{notes.push(m);visible=performance.now()-start},scrollTo(){},
  SVOTDeliverySelection:{choose:async()=>{selector={ms:performance.now()-start,groups,calls:f.requests.length};return [{index:0,cantidad:1}]}},
  fetch:async(url,{method,body})=>{
   calls.push(method);
   const data=method==='GET'?await f.api.available(f.identity,Object.fromEntries(new URL(url,'http://demo.invalid').searchParams)):await f.api.execute(f.identity,JSON.parse(body));
   return {ok:true,json:async()=>data};
  }};
 w.SVLaborWriteRecovery=require('../js/core/labor-write-recovery').create(w);
 w.SVOTLifecycle=create(w);
 vm.runInNewContext(ui,{window:w,document,requestAnimationFrame(){}});
 w.otCustodiaRenderMateriales(ot);
 start=performance.now();
 await w.otCustodiaEntregar(0);
 assert.match(notes.at(-1)||'',/Entrega registrada/,notes.join('|'));
 assert.deepEqual(calls,['GET','POST']);assert.equal(f.commits.length,1);
 assert.equal(f.get('sisventas/inventario_operativo/p').general,0);
 assert.equal(Object.keys(f.get('sisventas/ordenes_trabajo/ot').remitosEntrega).length,1);
 return {selector,visible,groups,peak,reads,requests:f.requests.length};
}
module.exports=measure;
if(require.main===module)measure().then(console.log);