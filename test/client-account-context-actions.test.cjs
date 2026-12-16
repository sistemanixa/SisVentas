'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('js/modules/client-account-host.v1.js','utf8');
function extract(name){const match=new RegExp('(?:async )?function '+name+'\\(').exec(source);assert.ok(match,name);const tail=source.slice(match.index),next=/\n (?:async )?function /.exec(tail);return tail.slice(0,next?next.index:undefined);}
function fixture(action){let release;const wait=new Promise(resolve=>{release=resolve;}),seen=[],root={currentUserUid:'u',currentRole:'admin',fbDB:{},fbAuth:{currentUser:{uid:'u',getIdToken:async()=> 'fiction'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},location:{hash:'#/cuentacorriente'},navigator:{onLine:true},permisoModulo:()=>true,SVCommercialOwnership:{request:()=>wait},fetch:()=>wait,fbGet:()=>wait,fbRef:(_,path)=>path,SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},ventasList:[],svNavegarDirecto:()=>seen.push('sale'),abrirVisorComprobanteSistema:()=>seen.push('document'),notify:message=>seen.push(message)};
 const context={root,doc:{hidden:false},epoch:1,detail:{id:'a',rows:[{kind:'sale',saleKey:'s'}],account:{identity:{recordKey:'c'}}},selectedClient:null,URLSearchParams,AbortSignal};vm.createContext(context);
 vm.runInContext("const route=()=>String(root.location.hash).replace(/^#\\//,'');const allowed=()=>!root._impersonacionOriginal&&root.permisoModulo('cuentacorriente');const active=()=>route()==='cuentacorriente'&&allowed();"+source.split('\n').find(line=>line.includes('const capture=()=>'))+'\n'+extract('sameWriteActor')+'\n'+(source.includes('function validActionContext(')?extract('validActionContext'):'')+'\n'+extract('documents')+'\n'+extract(action),context);
 const button={isConnected:true,disabled:false};return {root,context,seen,button,run:()=>action==='openSale'?context.openSale('s',button):action==='documentAction'?context.documentAction({receiptPaymentKeys:['p']},0,button):context.hydrateClient(),release:()=>release(action==='openSale'?{record:{id:'V-FIC'}}:action==='documentAction'?{ok:true,json:async()=>({ok:true,document:{url:'fiction'}})}:{val:()=>({nombre:'Ficticio'})})};
}
for(const action of ['openSale','documentAction','hydrateClient'])for(const change of ['db','revision','uid','role','hidden','route','viewing'])test(action+' descarta respuesta al cambiar '+change+' sin evento',async()=>{const f=fixture(action),pending=f.run();await new Promise(setImmediate);if(change==='db')f.root.fbDB={};if(change==='revision')f.root.PERMISOS_ROLES.admin.indiceRevision++;if(change==='uid')f.root.currentUserUid='other';if(change==='role')f.root.currentRole='administrativo';if(change==='hidden')f.context.doc.hidden=true;if(change==='route')f.root.location.hash='#/dashboard';if(change==='viewing')f.root._impersonacionOriginal={};f.release();try{await pending;}catch(error){assert.equal(error.name,'AbortError');}assert.equal(f.root.ventasList.length,0);assert.equal(f.context.selectedClient,null);assert.equal(f.seen.length,0);});
for(const action of ['openSale','documentAction','hydrateClient'])test(action+' conserva resultado con contexto vigente',async()=>{const f=fixture(action),pending=f.run();await new Promise(setImmediate);f.release();await pending;if(action==='openSale'){assert.equal(f.root.ventasList.length,1);assert.deepEqual(f.seen,['sale']);}if(action==='documentAction')assert.deepEqual(f.seen,['document']);if(action==='hydrateClient')assert.equal(f.context.selectedClient.fbKey,'c');});
function paymentRoundtrip(){
 const fields={'cc-buscador':{value:'demo'},'cc-extracto-desde':{value:'2026-01-01'},'cc-movimientos':{parentElement:{scrollLeft:24},querySelector:s=>({focus:o=>seen.push([s,o.preventScroll])})}};
 const seen=[],content={scrollTop:230},doc={hidden:false,scrollingElement:{scrollTop:19},querySelector:()=>content};
 let page='cuentacorriente';
 const root={currentRole:'admin',currentUserUid:'u',fbDB:{},fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{admin:{indiceRevision:2}},permisoModulo:()=>true,_ccFiltroActual:'todos',_svNavegandoAtras:false,
  volverACuentaDesdeCobro(){},_ccLimpiarCobroSeleccionado(){root._ccRetornoCobro=null;},
  showPage(name){page=name;seen.push([name,root._svNavegandoAtras]);if(name==='cuentacorriente')ctx.resumePayment();}};
 const ctx={root,doc,route:()=>page,allowed:()=>true,active:()=>page==='cuentacorriente',list:{stack:[],cursor:null},detail:{id:'id',rows:[{kind:'payment',paymentKeys:['p']}]},el:id=>fields[id],wrap:(name,fn)=>root[name]=fn};
 vm.createContext(ctx);
 vm.runInContext([source.split('\n').find(line=>line.includes('const capture=()=>')),extract('sameWriteActor'),
  source.slice(source.indexOf(" wrap('abrirCobroDesdeCuentaCorriente'"),source.indexOf("\n wrap(",source.indexOf(" wrap('abrirCobroDesdeCuentaCorriente'")+5)),
  source.slice(source.indexOf(' let paymentPoint='),source.indexOf(" wrap('imprimirExtractoCuentaCorriente'"))].join('\n'),ctx);
 root.abrirCobroDesdeCuentaCorriente(0);content.scrollTop=0;fields['cc-buscador'].value='';
 return {root,ctx,fields,seen,content};
}
for(const via of ['button','popstate'])test('Cobro a cuenta con fila reordenada '+via,()=>{
 const {root,ctx,fields,seen,content}=paymentRoundtrip();
 if(via==='button')root.volverACuentaDesdeCobro();else root.showPage('cuentacorriente');
 ctx.detail.rows.unshift({kind:'payment',paymentKeys:['other']});
 ctx.restorePaymentRow();ctx.restorePaymentRow();
 assert.deepEqual(seen,[['cobranzas',false],['cuentacorriente',via==='button'],['[data-cc-payment="1"]',true]]);
 assert.equal(fields['cc-buscador'].value,'demo');assert.equal(content.scrollTop,230);assert.equal(root._svNavegandoAtras,false);
});
for(const kind of ['uid','role','revision','db','epoch'])test('Cobro descarta retorno de otra identidad '+kind,()=>{
 const {root,fields,seen,content}=paymentRoundtrip();
 if(kind==='uid')root.currentUserUid='v';
 if(kind==='role')root.currentRole='tech';
 if(kind==='revision')root.PERMISOS_ROLES.admin.indiceRevision++;
 if(kind==='db')root.fbDB={};
 if(kind==='epoch')root._svOperacionesSesionEpoch=1;
 root.volverACuentaDesdeCobro();
 assert.deepEqual(seen,[['cobranzas',false]]);assert.equal(fields['cc-buscador'].value,'');assert.equal(content.scrollTop,0);assert.equal(root._ccRetornoCobro,null);
});
const {source:activeSource}=require('./helpers/active-app').readActiveApp();
function dispatchBack(f,action,guard=false){
 let keydown;
 const page={querySelectorAll:()=>[{textContent:'Volver a Cuenta corriente',click:()=>f.root.volverACuentaDesdeCobro()}]};
 const doc={getElementById:()=>null,querySelectorAll:()=>[],querySelector:()=>page,addEventListener:(_,fn)=>keydown=fn};
 const sandbox={window:f.root,document:doc,_svEjecutandoRetornoLocal:false,_svElementoVisible:Boolean};
 f.root.svBloquearSalidaCotizacion=()=>guard;
 const start=activeSource.indexOf('function volverAtrasSisVentas()');
 vm.runInNewContext(activeSource.slice(start,activeSource.indexOf('function buscarEmpleado(',start)),sandbox);
 if(action==='Escape'){
  let handled=0;
  keydown({key:'Escape',preventDefault(){handled++;},stopImmediatePropagation(){}});
  assert.equal(handled,1);
 }else assert.equal(sandbox.volverAtrasSisVentas(),true);
}
for(const action of ['Escape','flecha'])for(const guard of [false,true])test(action+' respeta bloqueo de salida '+guard,()=>{
 const f=paymentRoundtrip();dispatchBack(f,action,guard);
 assert.equal(f.seen.length,guard?1:2);
 assert.equal(Boolean(f.root._ccRetornoCobro),guard);
 assert.equal(f.fields['cc-buscador'].value,guard?'':'demo');
});
