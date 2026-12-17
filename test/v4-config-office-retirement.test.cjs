'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {createDocument,Element}=require('./helpers/exterior-tabs-dom.cjs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const document=createDocument(),calls=[],events=name=>document.dispatchEvent(new Event('sisventas:'+name));
 Element.prototype.replaceChildren??=function(...nodes){this.textContent='';this.append(...nodes);};
 function add(id){const el=document.createElement('div');el.id=id;document.body.append(el);return el;}
 const host=add('office-stock-content'),page=add('page-stockoficina');page.classList.add('active');
 const c={document,AbortSignal,structuredClone,Intl,currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},
  PERMISOS_ROLES:{admin:{indiceVersion:2,indiceRevision:4,indiceModulos:{stockoficina:true,productos:true}}},
  SVInventoryBalanceConsumers:require('../js/core/inventory-balance-consumers.v1'),tienePermiso:k=>k==='stock.ajustar',
  SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},SVServiceAuth:{headers:async h=>h},
  fetch:async()=>{const task=Promise.withResolvers();calls.push(name=>task.resolve(Response.json({ok:true,rows:[{key:'P',productKey:'P',name,code:'P',inventory:{general:7,stockFlowRevision:1}}]})));return task.promise;}};
 c.window=c;vm.createContext(c);
 require('./helpers/app-functions.cjs').load(c,['permisoModulo','svCapturarContextoOperacion']);
 for(const file of ['office-stock-adapter','office-stock','office-stock-host'])vm.runInContext(fs.readFileSync(require.resolve('../js/modules/'+file),'utf8'),c);
 return {c,events,calls,host,page,add};
}
for(const event of ['permissions-changed','session-ended','session-changed','database-changed','role-changed']){
 test('Oficina retira filas y descarta respuesta anterior al recibir '+event,async()=>{
  const {c,events,calls,host}=fixture();
  events('page-changed');await tick();calls[0]('Cable anterior');await tick();
  a.match(host.textContent,/Cable anterior/);
  host.querySelector('[data-refresh]').onclick();await tick();
  if(event==='permissions-changed')c.PERMISOS_ROLES.admin.indiceModulos.stockoficina=false;
  if(event==='role-changed')c.currentRole='vendedor';
  if(event==='database-changed')c.fbDB={};
  if(event==='session-changed')c.fbAuth.currentUser={uid:'u'};
  events(event);a.doesNotMatch(host.textContent,/Cable anterior/);
  calls[1]('Privado');await tick();a.doesNotMatch(host.textContent,/Privado/);
  a.equal(calls.length,2);
  c.currentRole='admin';c.PERMISOS_ROLES.admin.indiceModulos.stockoficina=true;
  events('session-ready');await tick();a.equal(calls.length,3);
  calls[2]('Nuevo');await tick();a.match(host.textContent,/Nuevo/);
 });
}
test('salida de Oficina retira el diálogo y no roba foco cuando llega close',async()=>{
 const {c,events,host,page,calls}=fixture();
 let closes=0;
 const doc=c.document,create=doc.createElement.bind(doc);
 doc.createElement=tag=>{const node=create(tag);if(tag==='dialog'){
  node.showModal=()=>{node.open=true;};node.close=()=>{node.open=false;};
 }return node;};
 c.clearTimeout=clearTimeout;c.SVProductSelector={openClassicSession:()=>({close(){closes++;}})};
 events('page-changed');await tick();calls[0]('Prueba');await tick();
 const add=host.querySelector('[data-add]');add.focus();add.onclick();
 const dialog=doc.querySelector('dialog');a.equal(dialog.open,true);
 const other=create('button');doc.body.append(other);other.focus();
 page.classList.remove('active');events('page-changed');
 a.equal(dialog.isConnected,false);a.equal(closes,1);
 dialog.fire('close');a.equal(closes,1);a.equal(doc.activeElement,other);
});
