'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {createLaborWriteGateway}=require('../cotizador/labor-write-gateway');
const {createPaymentCommands,summary}=require('../cotizador/payment-commands');
const Membership=require('../cotizador/payment-membership-index');
const {load}=require('./helpers/app-functions.cjs');
const {createCommissionOperations}=require('../cotizador/commission-operations');
const Calc=require('../cotizador/commission-calculations'),Money=require('../js/core/commercial-money.v1');
const copy=x=>structuredClone(x);
function pendingSales(rows){
 const text=fs.readFileSync(require.resolve('../js/modules/client-account-host.v1.js'),'utf8');
 const fn=text.split(/\r?\n/).find(line=>line.startsWith(' function pendingSales(rows)'));
 assert.ok(fn,'Actual pending-sales mapper must exist');const context={rows};vm.createContext(context);vm.runInContext(fn+';result=pendingSales(rows)',context);return JSON.parse(JSON.stringify(context.result));
}
async function accountPending(f){
 const Reader=require('../js/core/client-account-reader.v1'),Projection=require('../cotizador/client-account-projection');
 const context={uid:'u',role:'admin',auth:{},db:{},route:'cuentacorriente',permissionRevision:1,canReadAccounts:true,online:true};
 const reader=Reader.create({capture:()=>context,read:async p=>f.get(p),query:async(p,{after,limit})=>{assert.equal(limit,50);return Object.fromEntries(Object.entries(f.get(p)||{}).filter(([k])=>!after||k>after).sort(([a],[b])=>a.localeCompare(b)).slice(0,limit));}});
 const page=await reader.members(Projection.hash('client:c'),'sales');assert.equal(page.hasMore,false);assert.equal(page.rows.length,1);return pendingSales(page.rows);
}
const sale=()=>({id:'V-FICTICIA',fecha:'2026-12-13',cliente:'Cliente ficticio',clienteFbKey:'c',responsableUid:'u',subtotal:200.03,total:200.03,descuento:0,iva:0,conIva:false,totalPagado:50.01,estadoPago:'seniado',comisionHabilitada:true,items:[{cod:'P-FICTICIO',qty:1,punit:200.03,costoUnitarioAntesPreparacion:100,costoUnitarioCompra:90}],costoTotal:90});
async function payments(){
 const f=await createCoordinatedBackend({ventas:{v:sale()},pagos:{old:{ventaFbKey:'v',monto:50.01,fecha:'2026-12-12'}},inventario_operativo:{p:{general:7,stockFlowRevision:1}},comisiones:{untouched:{monto:5.01}}});
 f.state.sv_chat_roles.second={activo:true,rol:'admin'};
 const tokens={'fixture-first':{uid:'u',name:'Operador ficticio A',passwordAccessVersion:1},'fixture-second':{uid:'second',name:'Operador ficticio B',passwordAccessVersion:1}};
 const db={ref:p=>({get:async()=>({val:()=>f.get(p)})})};
 // Synthetic read transport only; real gateway/guard validate identity and actions.
 f.store.readAsUser=async(p,a)=>{assert.ok(tokens[Object.keys(tokens).find(k=>tokens[k].uid===a.uid)]);assert.equal(f.state.sv_chat_roles[a.uid]?.activo,true);return f.store.read(p);};
 const gateway=createLaborWriteGateway({auth:{verifyIdToken:async(t,revoked)=>{assert.equal(revoked,true);assert.ok(tokens[t]);return tokens[t];}},db,store:f.store,guard:f.guard,enabled:true});
 const service=()=>createPaymentCommands({authorize:gateway.authorize,db,guard:f.guard,store:f.store,enabled:true,now:()=>1797163200000});
 const actors=await Promise.all(Object.keys(tokens).map(t=>gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer '+t}})));
 const body=(suffix)=>({id:'v4-payment-'+suffix,kind:'registrar',opciones:{grupoPago:'v4-group-'+suffix,montoTotal:150.02,solicitudes:[{ventaFbKey:'v',pagoKey:'payment-'+suffix,monto:150.02,pago:{fecha:'2026-12-13'}}]}});
 return {f,actors,service,body};
}
function assertMembership(f){const coverage=f.get(Membership.COVERAGE_PATH),rebuilt=Membership.buildIndex(f.get('sisventas/pagos'),{generation:coverage.generation,sequence:coverage.sequence,ready:true});assert.deepEqual(coverage,rebuilt.coverage);for(const[p,v]of Object.entries(rebuilt.patch))assert.deepEqual(f.get(p),v,p);}
test('V4-06 two real command instances and distinct synthetic actors collect the same remaining balance once',async()=>{
 const {f,actors,service,body}=await payments(),before=copy(f.state.sisventas),accountBefore=copy(f.get('sv_client_accounts/v1/records')),a=body('a'),b=body('b');
 const initialPending=await accountPending(f);assert.equal(initialPending.length,1);assert.equal(initialPending[0]._svAccountBalanceCents,15002);
 const results=await Promise.allSettled([service().execute(actors[0],a),service().execute(actors[1],b)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected').length,1);
 assert.equal(f.commits.length,1);const paid=f.get('sisventas/pagos');assert.equal(Object.keys(paid).length,2);assert.deepEqual(summary(f.get('sisventas/ventas/v'),Object.values(paid)),{total:200.03,pagado:200.03,estadoPago:'pago_total'});
 assert.equal(Object.keys(f.state.sv_labor_receipts).length,1);assert.equal(Object.keys(f.get('sisventas/cobros_grupos')).length,1);const group=Object.values(f.get('sisventas/cobros_grupos'))[0];assert.equal(group.monto,150.02);assert.equal(Object.keys(group.pagoKeys).length,1);assert.ok(f.state.sv_labor_receipts[group.commandId]);const loser=results[0].status==='rejected'?0:1;await assert.rejects(service().execute(actors[loser],loser===0?a:b));assert.equal(f.commits.length,1);
 assert.equal(f.get('sisventas/ventas/v/totalPagado'),200.03);assert.equal(f.get('sisventas/ventas/v/estadoPago'),'pago_total');assertMembership(f);
 for(const k of ['inventario_operativo','comisiones'])assert.deepEqual(f.get('sisventas/'+k),before[k]);
 for(const k of ['total','subtotal','items','costoTotal'])assert.deepEqual(f.get('sisventas/ventas/v/'+k),before.ventas.v[k]);
 const rebuild=await require('../cotizador/client-account-projections').prepare({sales:f.get('sisventas/ventas'),payments:paid,customers:{clients:f.get('sisventas/clientes'),index:{},structures:{}},budgets:{},owner:r=>r.responsableUid||'u',generation:'fixture-accounts'});
 for(const[p,v]of Object.entries(rebuild.patch))if(p.includes('/records/')){const parts=p.split('/'),scope=parts.at(-2),key=parts.at(-1);assert.deepEqual(f.get(p),{...v,revision:accountBefore[scope][key].revision+1},p);assert.equal(f.get(p).balanceCents,0);}
 assert.deepEqual(await accountPending(f),[],'Fresh genuine reader must remove the paid sale from pending');
});
test('V4-06 persisted receipt survives lost ACK and new command instance; altered replay cannot debit again',async()=>{
 const {f,actors,service,body}=await payments(),request=body('lost'),commit=f.store.commit;let lost=true;
 f.store.commit=async(...args)=>{await commit(...args);if(lost){lost=false;throw Object.assign(Error('Synthetic lost ACK'),{code:'SV_LABOR_COMMIT_UNCONFIRMED',statusCode:503});}};
 await assert.rejects(service().execute(actors[0],request));const before=copy(f.state.sisventas),receipts=copy(f.state.sv_labor_receipts);
 const result=await service().execute(actors[0],copy(request));assert.equal(result.replayed,true);assert.equal(f.commits.length,1);assert.deepEqual(f.state.sisventas,before);assert.deepEqual(f.state.sv_labor_receipts,receipts);
 const changed=copy(request);changed.opciones.montoTotal=1;changed.opciones.solicitudes[0].monto=1;await assert.rejects(service().execute(actors[0],changed),{statusCode:409});assert.equal(f.commits.length,1);assertMembership(f);
});
function commissionFixture(){
 const originalSale=sale(),g={tipoPagable:'comision',ventaId:originalSale.id,ventaFbKey:'v',cliente:'Cliente ficticio',gananciaBase:100.03,pct:5,monto:5,estado:'aprobado',aprobadoPor:'Anterior',legacyKey:'ctaemp/e/m'},m={...copy(g),tipo:'comision',gastoFbKey:'g'};
 let tree={config:{maxComisionPct:10},ventas:{v:originalSale},pagos:{p:{ventaFbKey:'v',monto:50.01}},gastos:{g},ctaemp:{e:{m}},inventario_operativo:{p:{general:7}}},commits=0;
 const db={ref:p=>({get:async()=>({val:()=>p==='sv_chat_roles/u'?{activo:true,rol:'admin'}:p==='sv_permisos/admin'?{indiceRevision:1,acciones:{comisiones:{distribuir:true}}}:null})})};
 const service=()=>createCommissionOperations({auth:{verifyIdToken:async(t,r)=>{assert.equal(t,'fixture');assert.equal(r,true);return{uid:'u',name:'Operador ficticio'};}},db,now:()=>200,transaction:async transform=>{const next=transform(copy(tree));if(!next)return{committed:false};tree=next;commits++;return{committed:true};}});
 return {get tree(){return tree;},get commits(){return commits;},service};
}
function commissionUI(f,pct){
 const notes=[],inputs=[{dataset:{gasto:'g'},value:String(pct)}],button={innerHTML:'Guardar',disabled:false};
 const c={console,Date,Math,JSON,Number,Array,Object,parseFloat,document:{getElementById:()=>button,querySelectorAll:()=>inputs},detalleActual:{clave:'v',ventaId:'V-FICTICIA',items:[{...copy(f.tree.gastos.g),fbKey:'g'}]},movimientosDetalle:{g:{...copy(f.tree.ctaemp.e.m),empFbKey:'e',movFbKey:'m'}},guardandoDetalle:false,detalleRequiereActualizar:false,altaPendienteDetalle:false,APROBACION_CONFIG:{maxComisionPct:10},currentUser:'Operador ficticio',tienePermiso:k=>k==='comisiones.distribuir',SVCommercialMoney:Money,estado:Calc.normalizarEstadoGasto,porcentaje:Calc.porcentaje,baseGanancia:Calc.baseGanancia,SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},SVServiceAuth:{headers:async()=>({Authorization:'Bearer fixture'})},notify:n=>notes.push(n),cerrarDetalleComision(){},renderModuloComisiones(){},estadoDetalleComision(){},conflictoDetalleComision:e=>e.statusCode===409,bloquearDetalleHastaActualizar(){},bloquearControlesDetalle(){},comprobarDetalleAbierto(){}};
 c.window=c;c.fetch=async(url,opts)=>{assert.equal(url,'https://fixture.invalid/comisiones/redistribuir');assert.equal(opts.method,'POST');const s=f.service(),identity=await s.authorize({headers:{authorization:opts.headers.Authorization}});try{const result=await s.redistribute(identity,JSON.parse(opts.body));return{ok:true,json:async()=>({ok:true,...result})};}catch(e){return{ok:false,status:e.statusCode,json:async()=>({ok:false,mensaje:e.message})};}};
 vm.createContext(c);vm.runInContext(fs.readFileSync(require.resolve('../js/core/guarded-writes.js'),'utf8'),c);
 const text=fs.readFileSync(require.resolve('../js/modules/commissions.js'),'utf8'),start=text.indexOf('  async function guardarDistribucionComision()'),end=text.indexOf('  async function agregarParticipanteComision()',start);assert(start>=0&&end>start);vm.runInContext(text.slice(start,end),c);return {c,notes};
}
test('V4-05 real commission editor/operation preserves partially-paid sale and reloads exact base/rounding',async()=>{
 const f=commissionFixture(),before=copy(f.tree),ui=commissionUI(f,6.665),economics={};load(economics,['_calcularBaseComisionVenta']);assert.equal(economics._calcularBaseComisionVenta(before.ventas.v).ganancia,100.03);
 await ui.c.guardarDistribucionComision();assert.equal(f.commits,1);assert.match(ui.notes[0],/Distribución actualizada/);
 const reloaded=copy(f.tree);for(const k of ['ventas','pagos','inventario_operativo'])assert.deepEqual(reloaded[k],before[k]);
 for(const row of [reloaded.gastos.g,reloaded.ctaemp.e.m]){assert.equal(row.gananciaBase,100.03);assert.equal(row.pct,6.665);assert.equal(row.monto,6.67);assert.equal(Money.percentage(row.gananciaBase,row.pct),6.67);}
 assert.equal(reloaded.gastos.g.estado,'pendiente_aprobacion');assert.equal(reloaded.ctaemp.e.m.estado,'pendiente');assert.equal(Object.hasOwn(reloaded.gastos.g,'aprobadoPor'),false);
 const stale=commissionUI(f,8);stale.c.detalleActual.items[0]=copy(ui.c.detalleActual.items[0]);await stale.c.guardarDistribucionComision();assert.equal(f.commits,1);assert.deepEqual(f.tree,reloaded);
});
test('V4-05 partially paid commission itself cannot be silently redistributed',async()=>{
 const f=commissionFixture();f.tree.gastos.g.pagos={p:{monto:1}};f.tree.gastos.g.montoPagado=1;f.tree.ctaemp.e.m.pagos={p:{monto:1}};const before=copy(f.tree),s=f.service();await assert.rejects(s.redistribute({nombre:'Ficticio'},{grupo:{clave:'v',items:[{...copy(f.tree.gastos.g),fbKey:'g'}]},valores:[{fbKey:'g',pct:7.5}],movimientos:{g:copy(f.tree.ctaemp.e.m)}}),{statusCode:409});assert.equal(f.commits,0);assert.deepEqual(f.tree,before);
});
test('V4-05 detalle.comision genuine manual form persists once and refuses a second generated commission',async()=>{
 const {createBackend}=require('./helpers/labor-ui-flow.cjs'),f=createBackend({ventas:{v:sale()},pagos:{old:{ventaFbKey:'v',monto:50.01}},inventario_operativo:{p:{general:7,stockFlowRevision:1}}});f.state.sv_permisos=require('../js/core/permission-index').build({admin:{indiceRevision:1,acciones:{comisiones:{crear:true,aprobar:true},ventas:{configurarComision:true}}}});const p=f.page();p.refresh();
 p.load(['svCapturarContextoOperacion','_comisionManualResolverVenta','_comisionManualEmpleadoSeleccionado','guardarComisionManualVenta']);
 p.context._comisionManualVentasMap={Sale:{...copy(sale()),fbKey:'v'}};p.node('comision-manual-venta').value='Sale';p.node('comision-manual-empleado').value='e';p.node('comision-manual-pct').value='6.665';p.node('comision-manual-fecha').value='2026-12-13';
 p.context.svConfirm=async()=>true;p.context.cerrarModalComisionVenta=()=>{};
 const before=copy(f.state.sisventas);await p.context.guardarComisionManualVenta();
 assert.equal(f.commits.length,1,p.messages.join('\n'));assert.match(p.messages.at(-1),/Comisión registrada/);
 const reloaded=f.page();reloaded.refresh();const expense=reloaded.context.gastosData.find(g=>g.ventaFbKey==='v');assert.ok(expense);assert.equal(expense.monto,6.67);assert.equal(expense.pct,6.665);assert.equal(expense.gananciaBase,100.03);
 assert.deepEqual(f.get('sisventas/pagos'),before.pagos);assert.deepEqual(f.get('sisventas/inventario_operativo'),before.inventario_operativo);
 for(const k of ['total','subtotal','totalPagado','items','costoTotal'])assert.deepEqual(f.get('sisventas/ventas/v/'+k),before.ventas.v[k],k);
 const confirmed=copy(f.state.sisventas);await p.context.guardarComisionManualVenta();assert.equal(f.commits.length,1);assert.deepEqual(f.state.sisventas,confirmed);assert.deepEqual(f.direct,[]);
});
