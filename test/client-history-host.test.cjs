'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Host=require('../js/modules/client-history-host.v1'),Service=require('../js/core/client-history-service-reader.v1');
function fixture(enabled=true,options={}){
 const elements=new Map(),listeners={},calls=[];let deny=false,release=null,legacy=0,label='Registro <ficticio>',revision=1;
 class Element{constructor(tag='div'){this.tagName=tag;this.children=[];this.style={};this.attrs={};this.classList={toggle(){}};this.parentElement=null;this.value='';}appendChild(child){child.parentElement=this;this.children.push(child);return child;}replaceChildren(...children){this.children=[];this.value='';children.forEach(child=>this.appendChild(child));}set textContent(value){this.value=String(value);this.children=[];}get textContent(){return this.value+this.children.map(child=>child.textContent).join('');}setAttribute(name,value){this.attrs[name]=value;}getAttribute(name){return this.attrs[name];}closest(){return {parentElement:controls};}remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(child=>child!==this);}}
 const controls=new Element(),document={hidden:false,getElementById:id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);},createElement:tag=>new Element(tag),querySelectorAll:selector=>selector.includes('data-sv-history-controls')?controls.children.filter(child=>!selector.includes('="')||selector.includes('="'+child.attrs['data-sv-history-controls']+'"')):[],addEventListener:(name,callback)=>{listeners[name]=callback;},removeEventListener(){}};
 const events=new EventTarget(),handlers=new Map();document.addEventListener=(name,handler)=>{const set=handlers.get(name)||new Set();set.add(handler);handlers.set(name,set);events.addEventListener(name,handler);listeners[name]=event=>Promise.all([...handlers.get(name)||[]].map(callback=>callback(event)));};document.removeEventListener=(name,handler)=>{handlers.get(name)?.delete(handler);events.removeEventListener(name,handler);};document.dispatchEvent=event=>events.dispatchEvent(event);
 const notifications=[],root={document,notifications,notify:value=>notifications.push(value),location:{hash:'#clientes'},SV_CLIENT_HISTORY_ROLLOUT:{schema:1,enabled},currentUserUid:'u',currentRole:'administrativo',fbAuth:{currentUser:{uid:'u'}},fbDB:{},verHistorialCliente:()=>legacy++,showPage(name){root.location.hash='#'+name;const event=new Event('sisventas:page-changed');Object.defineProperty(event,'detail',{value:{page:name}});document.dispatchEvent(event);}};
 root.SVPurchaseProjectionAvailability=require('../js/core/purchase-projection-availability.v1');
 root.PERMISOS_ROLES=require('../js/core/permission-index').build({administrativo:{indiceRevision:1}});
 const projectionFlags=new Map(['sv_commercial_pages_config','sv_client_accounts_config'].map(path=>[path,{schema:1,ready:true,generation:'fiction'}])),projectionWatches=[];
 root.fbRef=(_db,path)=>path;root.fbOnValue=(path,next,error)=>{assert.ok(projectionFlags.has(path),'only the two canonical configuration points');const watch={path,next,error,active:true};projectionWatches.push(watch);next({val:()=>structuredClone(projectionFlags.get(path))});return()=>watch.active=false;};
 const accountId='a'.repeat(64),reader=Service.create({capture:()=>({uid:root.currentUserUid,auth:root.fbAuth.currentUser,db:root.fbDB,role:root.currentRole,route:'historialcliente',permissionRevision:1,hidden:document.hidden,canReadClients:true,allowedDomains:['ventas','pagos','presupuestos','tickets','equipos']}),endpoint:'https://fixture.invalid/history',headers:async()=>({}),fetch:async(_,options)=>{const body=JSON.parse(options.body);calls.push(body);if(release)await release;if(deny)return {ok:false,json:async()=>({ok:false,mensaje:'Permiso revocado'})};const start=body.cursor?50:0,count=body.address?1:51,rows=Array.from({length:Math.min(50,count-start)},(_,offset)=>({schema:1,key:'r'+(start+offset),sort:'99999999_'+String(start+offset).padStart(64,'0'),domain:body.domain,accountId,generation:'fiction',revision:1,number:label,date:'2026-11-04',addressKey:body.address||'A',amountKnown:true,totalCents:100,paidCents:0,balanceCents:100})),totals={rows:count,totalCents:count*100,paidCents:0,balanceCents:count*100,receivedCents:0,unknownAmounts:0};return {ok:true,json:async()=>({ok:true,domain:body.domain,accountId,generation:'fiction',revision,rows,totals,domainTotals:{...totals,rows:51},totalRows:count,completeAmounts:true,unlinkedRecords:0,hasMore:start===0&&count>50,cursor:start===0&&count>50?rows.at(-1).sort:null})};}});
 const host=Host.install(root,{reader,getAllowedDomains:()=>['ventas','pagos','presupuestos','tickets','equipos'],resolveClient:async()=>({accountId,identity:{label:'Cliente ficticio'},contact:{telefono:'<tel ficticio>',email:'ficticio@example.invalid',direccion:'<Domicilio ficticio>'},addresses:[{key:'A',label:'Domicilio A'}]}),...options});
 return {root,host,calls,controls,elements,listeners,legacy:()=>legacy,changeSource:()=>{label='Registro actualizado';revision++;},deny:()=>{deny=true;},allow:()=>{deny=false;},hold:()=>{let resolve;release=new Promise(done=>{resolve=done;});return resolve;}};
}
test('rollout apagado no reclama hook ni consulta',async()=>{const f=fixture(false);assert.equal(f.host.claimed,false);f.root.verHistorialCliente();assert.equal(f.legacy(),1);assert.equal(f.calls.length,0);});
test('DOM y lector real muestran 50 filas con total completo y página siguiente',async()=>{const f=fixture();await f.host.open('c');assert.equal(f.calls.length,1);assert.equal(f.elements.get('hc-ventas-body').children.length,50);assert.match(f.elements.get('hc-total').textContent,/51/);await f.host.load('ventas',1);assert.equal(f.calls[1].expectedRevision,1);assert.equal(f.calls[1].expectedGeneration,'fiction');assert.equal(f.elements.get('hc-ventas-body').children.length,1);assert.equal(f.legacy(),0);});
test('domicilio se conserva al cambiar de solapa y al volver al cliente',async()=>{const f=fixture();await f.host.open('c');await f.root.seleccionarDomicilioHistorial('A');await f.root.switchHistTab('pagos');assert.equal(f.calls.at(-1).address,'A');await f.host.open('c');assert.equal(f.calls.at(-1).domain,'pagos');assert.equal(f.calls.at(-1).address,'A');});
test('error retira filas y totales sin fallback legado',async()=>{const f=fixture();await f.host.open('c');f.deny();await f.host.load('ventas');assert.equal(f.elements.get('hc-total').textContent,'—');assert.match(f.elements.get('hc-ventas-body').textContent,/revocado/);assert.equal(f.legacy(),0);});
test('ocultar durante respuesta cancela y no repinta datos anteriores',async()=>{const f=fixture(),release=f.hold(),pending=f.host.open('c');await new Promise(setImmediate);f.root.document.hidden=true;f.listeners.visibilitychange();release();await pending;assert.equal(f.elements.get('hc-total').textContent,'—');assert.doesNotMatch(f.elements.get('hc-ventas-body').textContent,/Registro/);});
test('cargador retira identidad anterior y no muestra ceros mientras espera',async()=>{const f=fixture();await f.host.open('c');const release=f.hold(),pending=f.host.open('other');await new Promise(setImmediate);assert.equal(f.elements.get('hc-total').textContent,'—');assert.equal(f.elements.get('hc-email').textContent,'—');assert.doesNotMatch(f.elements.get('hc-ventas-body').textContent,/Registro/);release();await pending;});
test('timeline sin contrato autorizado no hace lecturas ni usa legado',async()=>{const f=fixture();await f.host.open('c');const before=f.calls.length;await f.host.load('timeline');assert.equal(f.calls.length,before);assert.equal(f.legacy(),0);assert.match(f.elements.get('hc-timeline-body').textContent,/no está disponible/);});
for(const name of ['sisventas:session-ended','sisventas:role-changed'])test('evento real '+name+' retira datos inmediatamente',async()=>{const f=fixture();await f.host.open('c');f.root.document.dispatchEvent(new Event(name));assert.equal(f.elements.get('hc-total').textContent,'—');assert.doesNotMatch(f.elements.get('hc-ventas-body').textContent,/Registro/);});
test('navegación lateral durante respuesta retira y no repinta historial',async()=>{const f=fixture();await f.host.open('c');const release=f.hold(),pending=f.host.load('ventas');await new Promise(setImmediate);f.root.showPage('ctaemp');release();await pending;assert.equal(f.elements.get('hc-total').textContent,'—');assert.doesNotMatch(f.elements.get('hc-ventas-body').textContent,/Registro/);});
test('volver visible revalida preservando domicilio y solapa',async()=>{const f=fixture();await f.host.open('c');await f.root.seleccionarDomicilioHistorial('A');await f.root.switchHistTab('pagos');f.root.document.hidden=true;f.root.document.dispatchEvent(new Event('visibilitychange'));f.root.document.hidden=false;await f.listeners.visibilitychange();assert.equal(f.calls.at(-1).domain,'pagos');assert.equal(f.calls.at(-1).address,'A');assert.equal(f.elements.get('hc-nombre').textContent,'Cliente ficticio');});
test('credenciales sin contexto preparado no delegan al cliente anterior',async()=>{const f=fixture();await f.host.open('c');const before=f.calls.length;await f.root.switchHistTab('cred');assert.equal(f.calls.length,before);assert.match(f.root.notifications.at(-1),/No se mostraron credenciales anteriores/);});
test('contacto sanitario se presenta sólo como texto y se retira durante otra carga',async()=>{const f=fixture();await f.host.open('c');assert.equal(f.elements.get('hc-tel').textContent,'<tel ficticio>');assert.equal(f.elements.get('hc-email').textContent,'ficticio@example.invalid');assert.equal(f.elements.get('hc-dir').textContent,'<Domicilio ficticio>');assert.equal(f.elements.get('hc-dir').children.length,0);const release=f.hold(),pending=f.host.open('other');await new Promise(setImmediate);assert.equal(f.elements.get('hc-email').textContent,'—');assert.equal(f.elements.get('hc-total').textContent,'—');release();await pending;});
test('retorno externo revalida una sola vez sin reiniciar su propio showPage',async()=>{const f=fixture();await f.host.open('c');await f.root.seleccionarDomicilioHistorial('A');await f.root.switchHistTab('pagos');const before=f.calls.length;f.root.showPage('detalle');f.root.showPage('historialcliente');await f.host.ensure();assert.equal(f.calls.length,before+1);assert.equal(f.calls.at(-1).domain,'pagos');assert.equal(f.calls.at(-1).address,'A');});
test('runtime ensure comparte apertura y Readiness espera primera página',async()=>{const f=fixture(),states=[];f.root.SVDataReadiness={invalidate:keys=>assert.deepEqual(keys,['historialcliente']),beginSource:(source,reference)=>{assert.equal(source,'historialcliente');assert.equal(reference,'client-history/identity');states.push('pending');return {ready:()=>states.push('ready'),cancel:()=>states.push('cancel'),error:()=>states.push('error')};}};const release=f.hold(),task=f.host.open('c');assert.equal(f.root.SVClientHistoryRuntime,f.host);assert.equal(f.host.ensure(),task);await new Promise(setImmediate);assert.deepEqual(states,['pending']);release();await task;assert.deepEqual(states,['pending','ready']);f.host.dispose();assert.equal(f.root.SVClientHistoryRuntime,undefined);});
test('Readiness real publica error H7 inmediato y retry no completa raíces financieras',async()=>{const f=fixture(),vm=require('node:vm'),fs=require('node:fs');Object.assign(f.root,{requestAnimationFrame:()=>0,addEventListener(){},setTimeout,clearTimeout});f.root.window=f.root;const context=vm.createContext(f.root);vm.runInContext(fs.readFileSync('js/core/data-readiness.js','utf8'),context);f.deny();await f.host.open('c');const failed=f.root.SVDataReadiness.statusFor('historialcliente');assert.equal(failed.ready,false);assert.ok(failed.errors.includes('historialcliente'));assert.ok(failed.messages.some(message=>message.includes('revocado')));f.allow();await f.host.refresh();assert.equal(f.root.SVDataReadiness.statusFor('historialcliente').ready,true);assert.equal(f.root.SVDataReadiness.status(['ventas']).ready,false);assert.equal(f.root.SVDataReadiness.status(['pagos']).ready,false);f.host.dispose();});

test('credentials callbacks bind only verified client and current domicile and reset on leave',async()=>{let bound=null,secret=false;const events=[],f=fixture(true,{canReadCredentials:()=>true,onReset:()=>{bound=null;secret=false;events.push('reset');},onResolved:(client,address)=>{bound={client,address};events.push('bound');},openCredentials:async()=>{assert.ok(bound);secret=true;events.push('credentials');return {ok:true};}});await f.host.open('c');assert.ok(bound);await f.root.switchHistTab('credenciales');assert.equal(secret,true);assert.equal(events.at(-1),'credentials');await f.root.seleccionarDomicilioHistorial('A');assert.equal(bound.address,'A');assert.equal(secret,true);f.root.showPage('detalle');assert.equal(bound,null);assert.equal(secret,false);});
test('Tickets conserves distinct ticket and claim rows with the same physical key and no dead actions',async()=>{const calls=[],reader={reset(){},page:async(account,options)=>{calls.push(options);return {rows:[{key:'same',sourceDomain:'tickets',number:'T1',description:'Ticket ficticio',amountKnown:true,totalCents:0},{key:'same',sourceDomain:'reclamos',number:'R1',description:'Reclamo ficticio',amountKnown:true,totalCents:0}],totalRows:2,hasMore:false};}},f=fixture(true,{ticketReader:reader});await f.host.open('c');await f.root.switchHistTab('tickets');assert.equal(f.elements.get('hc-tickets-body').children.length,2);assert.match(f.elements.get('hc-tickets-body').textContent,/Ticket · T1.*Reclamo · R1/);assert(!f.elements.get('hc-tickets-body').textContent.includes('Ver'));assert.equal(calls.length,1);});
test('address controls are actually visible after verified resolution and hidden during reset',async()=>{const f=fixture();await f.host.open('c');assert.equal(f.elements.get('hc-sedes').style.display,'');f.host.reset();assert.equal(f.elements.get('hc-sedes').style.display,'none');assert.equal(f.elements.get('hc-saldo-sub').textContent,'Pendiente de verificar');});

test('retained history blocks old actions until fresh authorization and clears late same-revision permission changes',async()=>{
 let actions=0;const f=fixture(true,{navigateOriginal:()=>actions++});await f.host.open('c');
 const row=f.elements.get('hc-ventas-body').children[0],button=row.children.at(-1).children[0];
 assert.equal(f.host.canRetainView('historialcliente'),true);
 f.root.document.hidden=true;f.listeners.visibilitychange();button.onclick();assert.equal(actions,0);
 const release=f.hold();f.root.document.hidden=false;const pending=f.listeners.visibilitychange();await new Promise(setImmediate);
 button.onclick();assert.equal(actions,0,'old view is not an authorization capability');
 f.root.PERMISOS_ROLES={[f.root.currentRole]:{indiceRevision:1,indiceModulos:{clientes:false}}};release();await pending;
 assert.equal(f.host.canRetainView('historialcliente'),false);assert.equal(f.elements.get('hc-total').textContent,'—');assert.equal(actions,0);
});

test('credential tab is retired on hide and not reopened automatically on resume',async()=>{
 let secret=false,opens=0;const f=fixture(true,{canReadCredentials:()=>true,onReset:()=>{secret=false;},onResolved(){},openCredentials:async()=>{secret=true;opens++;return true;}});
 await f.host.open('c');await f.root.switchHistTab('credenciales');assert.equal(secret,true);
 f.root.document.hidden=true;f.listeners.visibilitychange();assert.equal(secret,false);assert.equal(f.host.canRetainView('historialcliente'),false);
 f.root.document.hidden=false;await f.listeners.visibilitychange();assert.equal(secret,false);assert.equal(opens,1);assert.equal(f.calls.at(-1).domain,'ventas');
});

test('unchanged page retains rows but replacement database invalidates its authority',async()=>{
 const f=fixture();await f.host.open('c');const body=f.elements.get('hc-ventas-body'),original=body.children[0];
 f.root.document.hidden=true;f.listeners.visibilitychange();
 f.root.document.hidden=false;await f.listeners.visibilitychange();assert.equal(body.children[0],original);
 assert.equal(f.calls.at(-1).cursor,null);assert.equal(f.host.canRetainView('historialcliente'),true);
 f.root.fbDB={};assert.equal(f.host.canRetainView('historialcliente'),false);
 await f.host.load('ventas');assert.equal(f.elements.get('hc-total').textContent,'—');
});

test('fresh authorized revision updates retained page instead of keeping stale rows or old revision authority',async()=>{
 const f=fixture();await f.host.open('c');await f.host.load('ventas',1);
 const body=f.elements.get('hc-ventas-body'),old=body.children[0];
 f.root.document.hidden=true;f.listeners.visibilitychange();f.changeSource();
 f.root.document.hidden=false;await f.listeners.visibilitychange();
 assert.notEqual(body.children[0],old);assert.match(body.textContent,/Registro actualizado/);
 assert.equal(f.calls.at(-1).expectedRevision,undefined,'fresh server response is the revision authority');
 assert.ok(f.calls.at(-1).cursor,'selected second page remains selected');
 assert.equal(f.host.canRetainView('historialcliente'),true);
});


test('bootstrap credentials eligibility retains hidden ordinary history without IO and revocation clears it',async()=>{
 const fs=require('node:fs'),vm=require('node:vm');let options;
 const root={document:{readyState:'complete',hidden:false},navigator:{onLine:true},currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},location:{hash:'#/historialcliente'},PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:()=>true,tienePermiso:()=>true,SVDomainReads:{allows:()=>true},SVClientHistoryAudience:{plan:()=>({originals:'all'})},SV_CLIENT_HISTORY_ROLLOUT:{schema:1,enabled:true},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},SVClientHistoryServiceReader:{create:()=>({})},SVClientHistoryTimelineReader:{create:()=>({reset(){}})},SVClientHistoryCredentialsContext:{create:()=>({})},SVClientHistoryCredentialsHost:{create:()=>({begin(){},reset(){},dispose(){}})},SVClientHistoryHost:{install:(_,value)=>{options=value;return {dispose(){}};}}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/modules/client-history-bootstrap.v1.js'),'utf8'),{window:root});
 let secrets=0;const f=fixture(true,{canReadCredentials:()=>options.canReadCredentials(),canRetainCredentials:()=>options.canRetainCredentials?options.canRetainCredentials():options.canReadCredentials(),openCredentials:()=>{secrets++;}});
 root.document=f.root.document;await f.host.open('c');
 const body=f.elements.get('hc-ventas-body'),row=body.children[0],reads=f.calls.length;
 assert.equal(options.canReadCredentials(),true);
 f.root.document.hidden=true;f.listeners.visibilitychange();
 assert.equal(options.canReadCredentials(),false,'hidden cannot authorize secret reads');
 assert.equal(f.host.canRetainView('historialcliente'),true);
 assert.equal(body.children[0],row);
 await f.host.load('ventas');await f.root.switchHistTab('credenciales');
 assert.equal(f.calls.length,reads,'hidden performs no history IO');assert.equal(secrets,0);
 root.tienePermiso=()=>false;f.listeners.visibilitychange();
 assert.equal(f.host.canRetainView('historialcliente'),false);
 assert.notEqual(body.children[0],row);assert.equal(f.elements.get('hc-total').textContent,'—');
 assert.equal(f.calls.length,reads);assert.equal(secrets,0);
});
test('Historial vuelve a la fila verificada de segunda página con foco y scroll',async()=>{
 const f=fixture(true,{navigateOriginal:()=>f.root.showPage('detalle')});
 const doc=f.root.document,content={scrollTop:412},focus=[];
 doc.querySelector=()=>content;doc.scrollingElement={scrollTop:51};
 await f.host.open('c');await f.host.load('ventas',1);
 const body=f.elements.get('hc-ventas-body');
 function buttons(node){return node.children.flatMap(c=>c.textContent==='Ver'&&c.onclick?[c]:buttons(c));}
 body.querySelectorAll=()=>buttons(body).map(b=>{b.focus=opts=>focus.push([b.historyKey,opts.preventScroll]);return b;});
 const button=buttons(body)[0];assert.ok(button);button.onclick();
 content.scrollTop=0;doc.scrollingElement.scrollTop=0;
 f.root.showPage('historialcliente');await f.host.ensure();
 assert.equal(f.calls.at(-1).cursor,f.calls[1].cursor);assert.ok(f.calls.at(-1).cursor);
 assert.deepEqual(focus,[['r50',true]]);assert.equal(content.scrollTop,412);assert.equal(doc.scrollingElement.scrollTop,51);
});
for(const change of ['db','role','session'])test('Historial descarta apertura pendiente al cambiar '+change,async()=>{
 const f=fixture(),opening=f.host.open('c');
 if(change==='db')f.root.fbDB={};
 if(change==='role')f.root.currentRole='nuevo';
 if(change==='session')f.root.document.dispatchEvent(new Event('sisventas:session-ended'));
 await opening;assert.equal(f.calls.length,0);assert.equal(f.root.location.hash,'#clientes');
});
test('la sede de origen gobierna el encabezado, el filtro, la vuelta y el foco',async()=>{
 const data={accountId:'a'.repeat(64),identity:{label:'Cliente',recordKey:'root'},selectedClientKey:'B',contact:{direccion:'Principal 1'},addresses:[{key:'root',label:'Principal 1'},{key:'B',label:'Sucursal 2'}]};
 const f=fixture(true,{resolveClient:async()=>data}),el=id=>f.elements.get(id);
 const doc=f.root.document,create=doc.createElement;doc.body={};doc.activeElement=doc.body;
 doc.createElement=tag=>{const node=create(tag);node.focus=opts=>{assert.equal(opts.preventScroll,true);doc.activeElement=node};return node;};
 await f.host.open('B');assert.equal(el('hc-dir').textContent,'Sucursal 2');assert.equal(f.calls.at(-1).address,'B');
 const old=el('hc-sedes').children[2];assert.equal(old.getAttribute('aria-pressed'),'true');
 await f.root.switchHistTab('pagos');await f.host.open('B');assert.equal(el('hc-dir').textContent,'Sucursal 2');
 await el('hc-sedes').children[0].onclick();assert.equal(el('hc-dir').textContent,'Principal 1');assert.equal(f.calls.at(-1).address,null);
 assert.equal(doc.activeElement,el('hc-sedes').children[0]);const count=f.calls.length;
 await old.onclick();assert.equal(f.calls.length,count);
 doc.activeElement=doc.body;await el('hc-sedes').children[2].onclick();assert.equal(el('hc-dir').textContent,'Sucursal 2');
 assert.equal(doc.activeElement,el('hc-sedes').children[2]);assert.equal(f.calls.at(-1).domain,'pagos');
 data.addresses=data.addresses.slice(0,1);const total=f.calls.length;
 await f.host.open('B');assert.equal(f.calls.length,total);assert.equal(el('hc-dir').textContent,'—');
});
test('la sede sin calle no toma la dirección principal ni roba foco a otro campo',async()=>{
 const f=fixture(true,{resolveClient:async()=>({accountId:'a'.repeat(64),identity:{recordKey:'r'},contact:{direccion:'Principal 1'},addresses:[{key:'B',label:''}]})});
 await f.host.open('r');const doc=f.root.document,otro={};doc.body={};doc.activeElement=otro;
 await f.elements.get('hc-sedes').children[1].onclick();assert.equal(f.elements.get('hc-dir').textContent,'—');assert.equal(doc.activeElement,otro);
});
test('al volver de otra pestaña el botón conservado sigue seleccionando la sede verificada',async()=>{
 const f=fixture();await f.host.open('c');const doc=f.root.document;
 const btn=f.elements.get('hc-sedes').children[1];
 doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));doc.hidden=false;
 await f.listeners.visibilitychange();
 assert.equal(f.elements.get('hc-sedes').children[1],btn);
 await btn.onclick();assert.equal(f.calls.at(-1).address,'A');
 assert.equal(f.elements.get('hc-dir').textContent,'Domicilio A');
});
test('Historial retira el destino de baja antes de leer otra ficha',async()=>{
 const f=fixture();
 await f.host.open('c');
 const button=f.elements.get('hc-eliminar-cliente');
 Object.assign(button,{dataset:{cid:'sede-anterior',alcance:'domicilio'},disabled:false,_svHistorialVigente:()=>true});
 button.style.display='';
 const release=f.hold(),pending=f.host.open('other');
 try{
  assert.equal(button.style.display,'none');
  assert.equal(button.disabled,true);
  assert.equal(button.dataset.cid,undefined);
  assert.equal(button.dataset.alcance,undefined);
  assert.equal(button._svHistorialVigente,undefined);
 }finally{release();await pending;}
 assert.equal(button.dataset.cid,undefined);
 assert.equal(button.disabled,true);
});
