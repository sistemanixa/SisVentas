'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load}=require('./helpers/app-functions.cjs');
const read=p=>fs.readFileSync(require.resolve('../js/'+p+'.js'),'utf8');
const input= require('./helpers/active-app').readActiveApp().index.match(/id="cob-venta"[^>]*oninput="([^"]+)"/)[1];
function setup(){
 const nodes=new Map(),el=()=>({style:{},dataset:{},value:'',children:[],classList:{contains:()=>true},replaceChildren(){this.children=[];this.innerHTML=''},appendChild(n){this.children.push(n)},contains(n){return this.children.includes(n)},removeAttribute(){}});
 const get=id=>{if(!nodes.has(id))nodes.set(id,el());return nodes.get(id)};
 const document=Object.assign(new EventTarget(),{hidden:false,getElementById:get,createElement:el,querySelector:()=>null});
 const c={document,location:{hash:'#/cobranzas'},fbDB:{app:{options:{databaseURL:'A'}}},currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},queueMicrotask,clearTimeout,setTimeout,clientesData:[],allowed:true,
 permisoModulo:()=>c.allowed,svPuedeLeerDominio:()=>c.allowed,SVCommercialPagesHost:{activeRoute:()=>false},_hide:id=>get(id).style.display='none',_setMontoInput(){},iniciarMonedaCobranza(){}};
 c.window=c;vm.createContext(c);
 load(c,['svCapturarContextoOperacion','_svEsPaginaActiva','_cobroObservarContexto','_cobroLimpiarIntentosSesion','previewDocumentoCobro','buscarVentaCob','selVentaCob','ventaEsSinCargo','ventaSubtotalBruto','_svTotalVentaCanonico','_svMontoPagadoVenta','_svResumenVentaCanonico','_svModeloVentasCanonico','ventasPagosV3Activo','ventasPagosV3Invocar','_svPagosGlobalesRelacionadosVenta','_svPagoValido','_svPagosEmbebidosVenta','_svResumenPagoLegacyVenta','escapeHTML','svTextoLegible','nombreClienteVigente','_svResolverClienteDocumento']);
 vm.runInContext(read('core/commercial-ownership'),c);
 vm.runInContext(read('modules/collections-indexed-host.v1'),c);
 c._cobroObservarContexto();c.SVCommercialOwnership.contextChanged();
 c.ventasList=[{id:'V100',fbKey:'s',cliente:'Norte',total:100,totalPagado:20}];c.pptoData=[{id:'P1'}];
 const type=vm.runInContext('(function(){'+input+'})',c);
 const search=(value='100')=>{const box=get('cob-venta');box.value=value;type.call(box);const drop=get('cob-drop');
  if(drop.children.length)return drop.children[0];
  // En el control previo el DOM compilaba el atributo de la fila ficticia.
  const legacy=drop.innerHTML?.match(/onmousedown="(selVentaCob\([^"]+\))"/);
  if(legacy&&drop.style.display==='block')return {innerHTML:drop.innerHTML,onmousedown:vm.runInContext('()=>'+legacy[1],c)};
 };
 return {c,get,search,emit:name=>document.dispatchEvent(new Event('sisventas:'+name))};
}
for(const event of ['permissions-changed','role-changed','session-changed','database-changed','session-ended'])test('Retira Cobranzas, conserva diario de operación '+event,()=>{
 const {c,get,search,emit}=setup(),pending={id:'op-123456',status:'unknown'};
 c.SVLaborWriteRecovery={state:()=>pending};
 const item=search();a.match(item.innerHTML,/80,00/);item.onmousedown();
 a.equal(get('cob-cliente').value,'Norte');a.match(get('cob-saldo').value,/80,00/);
 const late=search();c._svPagedCollectionSelected=c.ventasList[0];c._svPagedPaymentDetail={monto:20};
 get('cob-venta')._svCobroOrigen={key:'s'};get('cob-monto').dataset.raw='80';get('cob-documento-nombre').textContent='Norte.pdf';
 c._cobroIntento={datos:{ventaId:'V100'}};c._ultimoPago={monto:20};
 if(event==='permissions-changed')c.allowed=false;
 if(event==='role-changed'){c.currentRole='vendedor';c.SVCommercialOwnership.contextChanged()}
 if(event==='session-changed'){c.currentUserUid='b';c.fbAuth.currentUser={uid:'b'}}
 if(event==='database-changed')c.fbDB={};
 emit(event);late.onmousedown();
 for(const id of ['venta','cliente','total-venta','ya-cobrado','saldo','monto'])a.equal(get('cob-'+id).value,'');
 a.equal(get('cob-monto').dataset.raw,undefined);a.equal(get('cob-venta')._svCobroOrigen,undefined);
 a.doesNotMatch(get('cob-documento-nombre').textContent,/Norte/);
 a.equal(get('cob-drop').children.length,0);a.equal(c._svPagedCollectionSelected,null);a.equal(c._svPagedPaymentDetail,null);
 a.equal(c._ultimoPago,null);a.equal(c._cobroIntento,null);a.equal(c._cobroFormularioRetirado,true);a.equal(c.SVLaborWriteRecovery.state(),pending);
 a.equal(c.ventasList.length,0);a.equal(search(),undefined);
 if(event==='permissions-changed'||event==='database-changed')a.equal(c.pptoData[0].id,'P1');
});
for(const mode of ['privilegio','base','sesion','ciclo','nueva consulta','saldo'])test('Descarta selección antigua '+mode,()=>{
 const {c,get,search}=setup(),item=search();
 if(mode==='privilegio')c.allowed=false;
 if(mode==='base')c.fbDB.app.options.databaseURL='B';
 if(mode==='sesion')c.fbAuth.currentUser={uid:'u'};
 if(mode==='ciclo')c.ventasList[0].conversionId='otro';
 if(mode==='nueva consulta')search('Norte');
 if(mode==='saldo')c.ventasList[0].totalPagado=50;
 item.onmousedown();a.equal(get('cob-saldo').value,'');
});
test('El segundo actor puede elegir sólo su nueva venta',()=>{
 const {c,get,search,emit}=setup(),old=search();c.currentUserUid='b';c.fbAuth.currentUser={uid:'b'};emit('session-changed');
 c.ventasList=[{id:'V100',fbKey:'n',cliente:'Sur',total:55,totalPagado:5}];
 search().onmousedown();old.onmousedown();a.equal(get('cob-cliente').value,'Sur');a.match(get('cob-saldo').value,/50,00/);
});
for(const allowed of [false,true])test('Recarga sólo suscripción previa aún autorizada '+allowed,async()=>{
 const {c,emit}=setup();let calls=0;const previous=c.pptoData;
 c.SVCommercialOwnership.onValue('ventas',()=>a.fail('No reinstalar snapshot retirado'),()=>{});
 c.fbCargarVentas=()=>calls++;c.allowed=allowed;c.PERMISOS_ROLES.admin.indiceRevision++;
 emit('permissions-changed');await Promise.resolve();a.equal(calls,allowed?1:0);
 a.equal(c.pptoData,previous);a.equal(c.SVCommercialOwnership.cachedRecords('ventas'),null);
});
test('La suscripción de pagos retirada no repuebla el DOM ni el historial de otro usuario',async()=>{
 const {c,emit}=setup(),reads=[],paints=[];let stopped=0;
 load(c,['fbCargarPagos']);
 Object.assign(c,{fbRef:(_,p)=>p,fbOnValue:(p,ok,fail)=>{reads.push({p,ok,fail});return ()=>stopped++},svMarcarDatoInicialListo(){},actualizarConciliacionComercial(){},renderHistorialCobranzas(){paints.push(c._historialPagosActual[0].monto)}});
 c.SVCommercialPagesHost={ready:true,activeRoute:()=>false};
 const point=monto=>({val:()=>({p:{monto}})});
 c.fbCargarPagos();reads[0].ok(point(20));a.deepEqual(paints,[20]);
 c.currentUserUid='b';c.fbAuth.currentUser={uid:'b'};emit('session-changed');
 a.equal(stopped,1);a.equal(c._historialPagosCompleto,null);
 c.fbCargarPagos();reads[1].ok(point(15));reads[0].ok(point(40));reads[0].fail(Error('anterior'));
 a.equal(c._pagosListenerActivo,true);a.deepEqual(paints,[20,15]);
 c.PERMISOS_ROLES.admin.indiceRevision++;emit('permissions-changed');
 await Promise.resolve();a.equal(reads.length,3);a.equal(stopped,2);
 c.fbCargarPagos();a.equal(reads.length,3);
 c.allowed=false;emit('permissions-changed');await Promise.resolve();a.equal(reads.length,3);a.equal(stopped,3);
});
for(const mode of ['detached','late','changed','granted','late-error'])test('Selector paginado '+mode,async()=>{
 const source=read('modules/collections-indexed-host.v1');
 const code=source.split('node.onclick=async()=>').find(x=>x.includes('const selected=await reader.selection(')).split(';box.appendChild(node)')[0];
 const row={number:'V1',key:'s',totalCents:10000,paidCents:2000,balanceCents:8000,client:'Norte'};
 let resolve,reject,calls=0,shown=0,notices=0;
 const gate=new Promise((ok,fail)=>{resolve=ok;reject=fail});
 const ctx={node:{isConnected:mode!=='detached'},reader:{selection(){calls++;return gate}},version:1,selectionEpoch:mode==='changed'?2:1,row,
 root:{selVentaCob(){shown++},notify(){notices++}},money:String,context:{},same:()=>true,capture:()=>({})};
 const click=vm.runInNewContext('(async()=>'+code+')',ctx);
 const pending=click();
 if(mode.startsWith('late'))ctx.selectionEpoch++;
 if(mode==='late-error')reject(Error('aviso de otra cuenta'));else resolve({row});
 await pending;
 a.equal(calls,mode==='detached'||mode==='changed'?0:1);a.equal(shown,mode==='granted'?1:0);
 a.equal(notices,0);a.equal(!!ctx.root._svPagedCollectionSelected,mode==='granted');
});
