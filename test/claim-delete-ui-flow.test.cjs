'use strict';const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),{functionSource}=require('./helpers/app-functions.cjs');
function fixture({confirm=true,missing=false,role='admin',retire=false,hold=false,fail=false}={}){const alerts=[],calls=[],confirms=[],renders=[],attrs=new Map(),button={disabled:false,innerHTML:'Eliminar reclamo',isConnected:true,setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k)};let active=true,release;
 const record={id:'R-FICTICIO',ventaKey:'sale',otKey:'ot'},root={currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},fbDB:{},location:{hash:'#/soporte'},tienePermiso:()=>true,svCapturarContextoOperacion:()=>()=>active,fbRef:(_,p)=>p,fbGet:async p=>{calls.push(['read',p]);if(retire)active=false;return{val:()=>missing?null:record};},SVFinancialCommands:{deleteClaim:async original=>{calls.push(['command',structuredClone(original)]);if(hold)await new Promise(r=>{release=r;});if(fail)throw Error('Rechazo ficticio');return{reclamoKey:'claim',ventaKey:'sale'};}},fbRemove:()=>a.fail('SDK delete forbidden'),fbUpdate:()=>a.fail('SDK update forbidden')};const c={window:root,currentRole:role,SP_MODAL_KEY:'claim',SP_DATA:{claim:{descripcion:'stale cache'}},document:{getElementById:()=>button},Set,notify:m=>alerts.push(m),svConfirm:async m=>{confirms.push(m);return confirm;},spCerrarModal:()=>{renders.push('closed');c.SP_MODAL_KEY=null;},spRenderLista:()=>renders.push('list'),spActualizarMetricas:()=>renders.push('metrics')};vm.createContext(c);vm.runInContext(functionSource('spEliminarReclamo'),c);return{c,root,calls,alerts,confirms,renders,button,attrs,run:()=>c.spEliminarReclamo(),release:()=>release?.()};}
test('claim deletion reads the original, confirms the full hierarchy once and only removes UI after ACK',async()=>{const f=fixture();await f.run();a.equal(f.confirms.length,1);a.match(f.confirms[0],/venta y OT/);a.match(f.confirms[0],/Agenda/);a.match(f.confirms[0],/stock/);a.deepEqual(f.calls.map(c=>c[0]),['read','command']);a.equal(f.calls[1][1].id,'R-FICTICIO');a.equal(f.calls[1][1].fbKey,'claim');a.deepEqual(f.renders,['closed','list','metrics']);a.equal(f.c.SP_DATA.claim,undefined);a.equal(f.button.disabled,false);a.equal(f.attrs.has('aria-busy'),false);});
for(const options of [{confirm:false},{missing:true},{retire:true},{role:'administrativo'}])test('cancel, missing source, stale session and non-admin never delete '+JSON.stringify(options),async()=>{const f=fixture(options);await f.run();a(!f.calls.some(c=>c[0]==='command'));a.deepEqual(f.renders,[]);a(f.c.SP_DATA.claim);a.equal(f.button.disabled,false);});
test('double clicks share the pending action, spinner and ACK without any SDK fallback',async()=>{const f=fixture({hold:true}),first=f.run();await new Promise(setImmediate);await f.run();a.equal(f.calls.filter(c=>c[0]==='command').length,1);a.equal(f.button.disabled,true);a.match(f.button.innerHTML,/ti-spin/);a.equal(f.attrs.get('aria-busy'),'true');a.deepEqual(f.renders,[]);f.release();await first;a.equal(f.button.disabled,false);});
test('a rejected command preserves the claim and every linked local row',async()=>{const f=fixture({fail:true});await f.run();a(f.c.SP_DATA.claim);a.deepEqual(f.renders,[]);a.match(f.alerts.at(-1),/No se eliminó/);});

for(const stale of [false,true]) test('unresolved repair refreshes after ACK, with first read stale: '+stale, async()=>{
 const closes=[],writes=[],reads=[],paints=[],notices=[];
 const initial={id:'R-TEST',estado:'cerrado',resolucion:'sin_resolver',ventaKey:'sale',otKey:'ot',historial:[{texto:'Cerrado'}]};
 const retained={id:initial.id,estado:'cerrado',resolucion:'sin_resolver',historial:initial.historial};
 const root={fbDB:{},location:{hash:'#/soporte'},tienePermiso:()=>true,svCapturarContextoOperacion:()=>()=>true,
  fbRef:(_,p)=>p,fbGet:async p=>{reads.push(p);return {val:()=>writes.length&&(!stale||reads.length>=3)?retained:initial};},
  SVFinancialCommands:{closeUnresolvedClaim:async claim=>{writes.push(claim);return {closedUnresolved:true};}}};
 const c={window:root,SP_MODAL_KEY:'claim',SP_DATA:{claim:initial},currentRole:'admin',Set,setTimeout,
  svConfirm:async message=>{closes.push(message);return true;},notify:message=>notices.push(message),
  spRenderLista:()=>paints.push('list'),spActualizarMetricas:()=>paints.push('metrics'),spAbrirModal:key=>paints.push(key),
  spCambiarEstado:()=>a.fail('repair must use coordinated closure')};
 vm.createContext(c);
 for(const name of ['spTieneDerivadosCierre','spCerrarSinResolver'])vm.runInContext(functionSource(name),c);
 await c.spCerrarSinResolver();
 a.equal(closes.length,1);a.match(closes[0],/Se conservarán el reclamo/);a.match(closes[0],/Agenda/);
 a.equal(writes.length,1);a.equal(writes[0].fbKey,'claim');a.equal(reads.length,stale?3:2);
 a.equal(c.SP_DATA.claim.estado,'cerrado');a.equal(c.SP_DATA.claim.ventaKey,undefined);a.equal(c.SP_DATA.claim.otKey,undefined);
 a.deepEqual(paints,['list','metrics','claim']);a.match(notices.at(-1),/venta y OT retiradas/);
 await c.spCerrarSinResolver();a.equal(writes.length,1);
});

test('the actual claim modal displays an unlinked state and retains sparse history after removal',()=>{
 const nodes=new Map();
 const element=id=>{
  if(!nodes.has(id))nodes.set(id,{style:{},querySelector:()=>null});
  return nodes.get(id);
 };
 const claim={estado:'cerrado',resolucion:'sin_resolver',historial:{0:{texto:'Cerrado'},3:{texto:'Retiradas'}}};
 const c={window:{SVPostventaDemand:{name:()=> 'Consumidor Final'}},SP_DATA:{claim},SP_MODAL_KEY:null,
  SP_ESTADOS:{cerrado:{badge:'',label:'Cerrado'}},document:{getElementById:element},
  _svResolverClienteDocumento:()=>null,_buscarOTCanonicaPorClave:()=>null,
  spFormatFecha:()=>'',escapeHTML:String,spTextoHistorialLegible:String,spRenderAcciones:()=>{}};
 vm.createContext(c);
 vm.runInContext(functionSource('spLimpiarAdjunto')+'\n'+functionSource('spAbrirModal'),c);
 c.spAbrirModal('claim');
 a.equal(element('sp-modal-ot-link').textContent,'Sin OT ni venta vinculadas');
 a.match(element('sp-modal-historial').innerHTML,/Cerrado.*Retiradas/);
 claim.ventaKey='sale';
 for(const [detail,sales] of [[false,false],[true,false],[false,true]]){
  c.window.permisoModulo=name=>name==='detalle'&&detail;
  c.window.svPuedeLeerDominio=name=>name==='ventas'&&sales;
  c.spAbrirModal('claim');
  a.doesNotMatch(element('sp-modal-ot-link').innerHTML,/Ver venta|Reparar venta/i);
  a.match(element('sp-modal-historial').innerHTML,/Cerrado.*Retiradas/);
 }
 c.window.permisoModulo=name=>name==='detalle';
 c.window.svPuedeLeerDominio=name=>name==='ventas';
 c.spAbrirModal('claim');
 a.match(element('sp-modal-ot-link').innerHTML,/Sin OT vinculada.*Ver venta/);
});
