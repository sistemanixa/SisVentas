'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),G=require('../cotizador/labor-guard'),B=require('../cotizador/bonus-payment'),M=require('../cotizador/bonus-payment-model');
const NOW=Date.parse('2026-10-27T14:00:00Z'),clone=v=>structuredClone(v);
function fixture({paid=0,role='administrativo',actions={},approved=true,reimbursement=false,expense=false}={}){
 const metadata={bonificacionCantidad:5,bonificacionValorUnitario:35000,bonificacionGrupoId:'bonus-fixture-0001',bonificacionDestinatarios:['e'],bonificacionGrupoTotal:175000,bonificacionGrupoPersonas:1};
 const prior=paid?{old:{monto:paid,fecha:'2026-10-22',medio:'Efectivo',ts:1,nota:'HISTORICO'}}:{};
 const common={...metadata,monto:175000,montoPagado:paid,pagos:clone(prior),fecha:'2026-10-22',periodoComputo:'2026-10',estado:approved?'aprobado':'pendiente_aprobacion',requiereAprobacion:!approved,empleadoId:'e',empleadoFbKey:'e',legacyKey:'ctaemp/e/m',descripcion:'Bonificación ficticia',aprobadoTs:approved?1:null};
 const config={indiceVersion:2,indiceRevision:7,indiceModulos:{gastos:true,ctaemp:false,empleados:false},acciones:{gastos:{administrar:true,pagar:true,...actions},empleados:{verCuentas:false,pagarMovimiento:false}}};
 let data={sv_labor_config:{schema:1,ready:true},sv_chat_roles:{u:{activo:true,rol:role,nombre:'Operador ficticio'}},sv_permisos:{[role]:config},sisventas:{gastos:{g:{...common,tipo:'Variable',tipoPagable:'bonificacion',origen:'bonificacion',movimientoCtaKey:'m'}},ctaemp:{e:{m:{...common,tipo:'bonificacion',gastoFbKey:'g'},salary:{tipo:'sueldo',monto:999999,nota:'PRIVATE_SALARY'}},other:{private:{monto:456}}}}},sequence=0;
 const read=p=>G.child(data,G.parts(p)),set=(p,v)=>{data=G.put(data,G.parts(p),v);},calls={reads:[],user:[],commits:[],aborts:0};let onRead=()=>{},deny=false;
 const store={read:async p=>{calls.reads.push(p);onRead(p);return read(p);},readAsUser:async(p,actor)=>{calls.user.push(p);if(deny||actor.uid!=='u'||!p.startsWith('sisventas/gastos/'))throw Object.assign(Error('private read denied'),{statusCode:403});return read(p);},acquire:async lease=>set('sv_labor_guard',lease),abort:async()=>{calls.aborts++;set('sv_labor_guard',null);},commit:async(patch,lease,actor)=>{assert.equal(actor.mode,'command');assert.equal(read('sv_labor_guard/fence'),lease.fence);assert.equal(actor.permissionRevision,read('sv_permisos/'+role+'/indiceRevision'));calls.commits.push(clone(patch));for(const [p,v]of Object.entries(patch))set(p,v);}};
 if(reimbursement){set('sisventas/gastos/g/tipoPagable','gasto_empresa');set('sisventas/gastos/g/origen','gasto_empresa');set('sisventas/ctaemp/e/m/tipo','materiales');}
 const guard=G.createLaborGuard({store,now:()=>NOW,uuid:()=> 'bonus-guard-'+(++sequence)}),actor={uid:'u',claims:{uid:'u'}},service=B.createBonusPayment({authorize:async()=>actor,db:{},guard,store,enabled:true,now:()=>NOW,reimbursement,expense});
 const body=(amount=175000-paid)=>({id:'bonus-operation-'+(++sequence),items:[{key:'g',monto:amount,expectedHash:G.digest(M.revisionData(read('sisventas/gastos/g')))}],medio:'Transferencia',comprobante:{nombre:'Ficticio.png',tipo:'image/png',data:'data:image/png;base64,AA=='}});
 return {read,set,calls,store,actor,service,body,onRead:fn=>{onRead=fn;},deny:()=>{deny=true;}};
}
test('administrative bonus payout updates only the exact linked movement, preserving private accounts and all metadata',async()=>{const f=fixture(),before=clone(f.read('sisventas')),result=await f.service.execute(f.actor,f.body());assert.deepEqual(result.keys,['g']);assert.equal(result.updates[0].montoPagado,175000);assert.equal(f.calls.commits.length,1);assert.deepEqual(f.read('sisventas/gastos/g/pagos'),f.read('sisventas/ctaemp/e/m/pagos'));for(const p of ['sisventas/gastos/g','sisventas/ctaemp/e/m']){assert.equal(f.read(p+'/estado'),'pagado');for(const k of ['monto','periodoComputo','bonificacionCantidad','bonificacionValorUnitario','bonificacionGrupoId'])assert.equal(f.read(p+'/'+k),p.includes('/gastos/')?before.gastos.g[k]:before.ctaemp.e.m[k]);}assert.deepEqual(f.read('sisventas/ctaemp/e/salary'),before.ctaemp.e.salary);assert.deepEqual(f.read('sisventas/ctaemp/other'),before.ctaemp.other);assert.ok(f.calls.user.every(p=>p==='sisventas/gastos/g'));assert.ok(!f.calls.reads.some(p=>['sisventas','sisventas/ctaemp','sisventas/ctaemp/e','sisventas/gastos'].includes(p)));assert.ok(!JSON.stringify(result).includes('PRIVATE_SALARY'));const receipt=Object.values(f.read('sv_labor_receipts'))[0];assert.deepEqual(receipt.result,{ok:true,committed:true});assert.equal(f.read('sv_labor_guard'),null);});
test('partial and final payouts preserve previous payments byte-for-byte',async()=>{const f=fixture({paid:25000}),old=clone(f.read('sisventas/gastos/g/pagos/old'));await f.service.execute(f.actor,f.body(100000));assert.equal(f.read('sisventas/gastos/g/estado'),'pagado_parcial');assert.equal(f.read('sisventas/gastos/g/montoPagado'),125000);await f.service.execute(f.actor,f.body(50000));assert.equal(f.read('sisventas/gastos/g/estado'),'pagado');assert.deepEqual(f.read('sisventas/gastos/g/pagos/old'),old);assert.deepEqual(f.read('sisventas/ctaemp/e/m/pagos/old'),old);});
test('same operation replay after lost response does not append or commit a second payment',async()=>{const f=fixture(),body=f.body(),first=await f.service.execute(f.actor,body);assert.deepEqual(await f.service.execute(f.actor,body),first);assert.equal(f.calls.commits.length,1);assert.equal(Object.keys(f.read('sisventas/gastos/g/pagos')).length,1);});
test('a new operation cannot repay a bonus already paid by admin',async()=>{const f=fixture({paid:175000}),before=clone(f.read('sisventas'));await assert.rejects(f.service.execute(f.actor,f.body(175000)));assert.equal(f.calls.commits.length,0);assert.deepEqual(f.read('sisventas'),before);});
for(const action of ['pagar','administrar'])test('explicitly denied '+action+' cannot be replaced by another action',async()=>{const f=fixture({actions:{[action]:false}});await assert.rejects(f.service.execute(f.actor,f.body()),{statusCode:403});assert.equal(f.calls.commits.length,0);});
for(const variation of ['unapproved','overpayment','stale','not-bonus','wrong-link','wrong-owner','missing-movement','wrong-kind','different-paid','different-payments','period','no-read','retired','inactive','module','reset-permission','reuse-changed-body'])test('bonus payout fails closed for '+variation,async()=>{
 const f=fixture({approved:variation!=='unapproved'}),body=f.body();
 const set=f.set;
 if(variation==='overpayment')body.items[0].monto=175000.01;
 if(variation==='stale')body.items[0].expectedHash='a'.repeat(64);
 if(variation==='not-bonus')set('sisventas/gastos/g/tipoPagable','comision');
 if(variation==='wrong-link')set('sisventas/gastos/g/movimientoCtaKey','other');
 if(variation==='wrong-owner')set('sisventas/ctaemp/e/m/empleadoId','other');
 if(variation==='missing-movement')set('sisventas/ctaemp/e/m',null);
 if(variation==='wrong-kind')set('sisventas/ctaemp/e/m/tipo','sueldo');
 if(variation==='different-paid')set('sisventas/ctaemp/e/m/montoPagado',100);
 if(variation==='different-payments')set('sisventas/ctaemp/e/m/pagos',{old:{monto:0,nota:'Diferente'}});
 if(variation==='period')set('sisventas/ctaemp/e/m/periodoComputo','2026-11');
 if(variation==='no-read')f.deny();
 if(variation==='retired')set('sisventas/gastos/g/bajaAdministrativa',{motivo:'Ficticio'});
 if(variation==='inactive')set('sv_chat_roles/u/activo',false);
 if(variation==='module')set('sv_permisos/administrativo/indiceModulos/gastos',false);
 if(variation==='reset-permission'){let count=0;f.onRead(p=>{if(p==='sv_permisos/administrativo'&&++count>=3)set(p+'/acciones/gastos/pagar',false);});}
 if(variation==='reuse-changed-body'){await f.service.execute(f.actor,body);body.medio='Efectivo';}
 const before=clone(f.read('sisventas')),commits=f.calls.commits.length;await assert.rejects(f.service.execute(f.actor,body));assert.equal(f.calls.commits.length,commits);assert.deepEqual(f.read('sisventas'),before);
});
for(const variation of ['expense','movement','attachment','access'])test('last-moment '+variation+' change aborts before commit',async()=>{const f=fixture(),body=f.body();let userReads=0;const original=f.store.readAsUser;f.store.readAsUser=async(p,a)=>{if(variation==='access'&&userReads===1)f.deny();const result=await original(p,a);if(++userReads===2){if(variation==='expense')f.set('sisventas/gastos/g/montoPagado',1);if(variation==='movement')f.set('sisventas/ctaemp/e/m/medioPago','Cambio');if(variation==='attachment')f.set('sisventas/gastos_adjuntos/g/pagos/pago_bonus_'+body.id+'_0/comprobanteData','Ocupado');if(variation==='access')f.deny();}return result;};await assert.rejects(f.service.execute(f.actor,body));assert.equal(f.calls.commits.length,0);});
test('an unconfirmed-operation tombstone prevents a late request from creating a payment',async()=>{const f=fixture(),body=f.body();f.set('sv_labor_receipts/'+body.id,{actorUid:'u',digest:G.digest(body),result:{ok:false,committed:false}});await assert.rejects(f.service.execute(f.actor,body),{code:'SV_LABOR_CANCELLED'});assert.equal(f.calls.commits.length,0);});
test('disabled endpoint performs no business reads or writes',async()=>{const f=fixture(),service=B.createBonusPayment({authorize:async()=>f.actor,db:{},guard:{run(){assert.fail();}},store:f.store,enabled:false});await assert.rejects(service.execute(f.actor,f.body()),{code:'SV_BONUS_PAYMENT_DISABLED'});assert.equal(f.calls.reads.length,0);});
for(const change of [b=>{b.patch={};},b=>{b.items[0].monto=1.001;},b=>{b.items[0].key='../x';},b=>{b.items.push(clone(b.items[0]));},b=>{b.comprobante.data='https://fixture.invalid/x';}])test('malformed payout is rejected before the guard',async()=>{const f=fixture(),body=f.body();change(body);await assert.rejects(f.service.execute(f.actor,body));assert.equal(f.calls.commits.length,0);});

for(const variation of ['password','required','version'])test('bonus payout respects access reset '+variation,async()=>{const f=fixture();if(variation==='password')f.actor.claims.svPasswordChangeRequired=true;if(variation==='required')f.set('sv_access_resets/u',{required:true});if(variation==='version')f.set('sv_access_resets/u',{version:2});await assert.rejects(f.service.execute(f.actor,f.body()),{statusCode:403});assert.equal(f.calls.commits.length,0);});
for(const fails of [false,true])test('multi-bonus payout is one atomic lot, failure leaves every bonus untouched: '+fails,async()=>{const f=fixture(),g=clone(f.read('sisventas/gastos/g')),m=clone(f.read('sisventas/ctaemp/e/m'));g.legacyKey='ctaemp/e/n';g.movimientoCtaKey='n';m.legacyKey='ctaemp/e/n';m.gastoFbKey='g2';if(fails)g.estado='rechazado';f.set('sisventas/gastos/g2',g);f.set('sisventas/ctaemp/e/n',m);const body=f.body();body.items.push({key:'g2',monto:175000,expectedHash:G.digest(M.revisionData(g))});const before=clone(f.read('sisventas'));if(fails){await assert.rejects(f.service.execute(f.actor,body));assert.equal(f.calls.commits.length,0);assert.deepEqual(f.read('sisventas'),before);}else{const result=await f.service.execute(f.actor,body);assert.equal(result.updates.length,2);assert.equal(f.calls.commits.length,1);assert.equal(f.read('sisventas/gastos/g2/montoPagado'),175000);assert.equal(f.read('sisventas/pagos_realizados/lote_bonus_'+body.id+'/monto'),350000);}});

test('un centavo pendiente no se declara pagado y fracciones de centavo no se guardan',async()=>{const f=fixture();await assert.rejects(f.service.execute(f.actor,f.body(.001)),{statusCode:400});assert.equal(f.calls.commits.length,0);await f.service.execute(f.actor,f.body(174999.99));assert.equal(f.read('sisventas/gastos/g/estado'),'pagado_parcial');await f.service.execute(f.actor,f.body(.01));assert.equal(f.read('sisventas/gastos/g/montoPagado'),175000);assert.equal(f.read('sisventas/gastos/g/estado'),'pagado');});

test('administrativo reembolsa materiales sin leer cuentas privadas ni modificar salario',async()=>{const f=fixture({reimbursement:true}),before=clone(f.read('sisventas/ctaemp/e/salary'));await f.service.execute(f.actor,f.body());assert.equal(f.read('sisventas/gastos/g/estado'),'pagado');assert.equal(f.read('sisventas/ctaemp/e/m/montoPagado'),175000);assert.deepEqual(f.read('sisventas/ctaemp/e/salary'),before);assert.ok(!f.calls.reads.includes('sisventas/ctaemp/e'));assert.ok(f.calls.user.every(p=>p==='sisventas/gastos/g'));});
for(const kind of ['sueldo','bonificacion','comision','adelanto'])test('reembolso rechaza movimiento privado de tipo '+kind,async()=>{const f=fixture({reimbursement:true});f.set('sisventas/ctaemp/e/m/tipo',kind);await assert.rejects(f.service.execute(f.actor,f.body()));assert.equal(f.calls.commits.length,0);});
test('reembolso sin permiso pagar no escribe',async()=>{const f=fixture({reimbursement:true,actions:{pagar:false}});await assert.rejects(f.service.execute(f.actor,f.body()));assert.equal(f.calls.commits.length,0);});
test('reembolso conserva cuotas previas y no repite un comando confirmado',async()=>{const f=fixture({reimbursement:true,paid:25000}),body=f.body(),before=clone(f.read('sisventas/gastos/g/pagos/old'));await f.service.execute(f.actor,body);await f.service.execute(f.actor,body);assert.equal(f.calls.commits.length,1);assert.deepEqual(f.read('sisventas/gastos/g/pagos/old'),before);});

function standaloneFixture(){const f=fixture({reimbursement:true});f.set('sisventas/gastos/g',{fecha:'2026-10-28',descripcion:'Mechas ficticias',tipo:'Variable',categoria:'Materiales',empleadoId:'e',empleadoFbKey:'e',usuarioUid:'tecnico-ficticio',monto:17600,montoPagado:0,estado:'pendiente',reembolsado:false,esFijoBase:false});return f;}
test('gasto directo de técnico sin tipoPagable ni movimiento se paga sin leer ni modificar cuentas privadas',async()=>{const f=standaloneFixture(),cta=clone(f.read('sisventas/ctaemp'));await f.service.execute(f.actor,f.body(17600));assert.equal(f.read('sisventas/gastos/g/montoPagado'),17600);assert.equal(f.read('sisventas/gastos/g/estado'),'pagado');assert.deepEqual(f.read('sisventas/ctaemp'),cta);assert.ok(!f.calls.reads.includes('sisventas/ctaemp/e'));assert.ok(!f.calls.reads.includes('sisventas/ctaemp/e/m'));assert.ok(f.calls.user.every(p=>p==='sisventas/gastos/g'));});
test('gasto directo admite cuotas y reintento idempotente sin crear movimientos ficticios',async()=>{const f=standaloneFixture(),body=f.body(7600);await f.service.execute(f.actor,body);await f.service.execute(f.actor,body);assert.equal(f.calls.commits.length,1);assert.equal(f.read('sisventas/gastos/g/estado'),'pagado_parcial');await f.service.execute(f.actor,f.body(10000));assert.equal(f.read('sisventas/gastos/g/montoPagado'),17600);assert.equal(Object.keys(f.read('sisventas/gastos/g/pagos')).length,2);});
for(const variation of ['approval','private-kind','linked','employee-change'])test('gasto directo rechaza caso '+variation,async()=>{const f=standaloneFixture();if(variation==='approval')f.set('sisventas/gastos/g/requiereAprobacion',true);if(variation==='private-kind')f.set('sisventas/gastos/g/descripcion','Sueldo ficticio');if(variation==='linked')f.set('sisventas/ctaemp/e/gasto_empresa_g',{tipo:'gasto_empresa',gastoFbKey:'g'});if(variation==='employee-change')f.set('sisventas/gastos/g/empleadoFbKey','other');await assert.rejects(f.service.execute(f.actor,f.body(17600)));assert.equal(f.calls.commits.length,0);});
test('vínculo creado concurrentemente impide pagar un gasto directo ignorando su movimiento',async()=>{const f=standaloneFixture();let count=0;f.onRead(p=>{if(p==='sisventas/ctaemp/e/gasto_empresa_g'&&++count===2)f.set(p,{tipo:'gasto_empresa',gastoFbKey:'g'});});await assert.rejects(f.service.execute(f.actor,f.body(17600)));assert.equal(f.calls.commits.length,0);});

function reindexFixture(f){for(const [p,v]of Object.entries(require('../cotizador/labor-index').buildIndex(f.read('sisventas'))))f.set(p,v);}
// Unified entry uses the same authorization, version and concurrency fence.
for(const kind of ['comision','bonificacion','gasto_empresa','company','hextra','aguinaldo','haberes'])test('unified payout preserves original classification: '+kind,async()=>{
 const f=fixture({expense:true}),g=clone(f.read('sisventas/gastos/g')),m=clone(f.read('sisventas/ctaemp/e/m'));
 if(['company','hextra','aguinaldo','haberes'].includes(kind)){delete g.legacyKey;delete g.movimientoCtaKey;g.tipoPagable=kind==='company'?'':kind;delete g.origen;if(kind==='company'){delete g.empleadoId;delete g.empleadoFbKey;}}
 else {g.tipoPagable=kind;g.origen=kind;m.tipo=kind==='gasto_empresa'?'materiales':kind;f.set('sisventas/ctaemp/e/m',m);}
 f.set('sisventas/gastos/g',g);reindexFixture(f);const before=clone(g);await f.service.execute(f.actor,f.body(175000));
 for(const k of ['monto','fecha','periodoComputo','tipoPagable','categoria','empleadoId'])assert.deepEqual(f.read('sisventas/gastos/g')[k],before[k]);
 assert.ok(!f.calls.reads.includes('sisventas/ctaemp/e'));assert.ok(f.calls.user.every(p=>p==='sisventas/gastos/g'));
});
test('mixed batch pays bonus and commission together atomically without account roots',async()=>{const f=fixture({expense:true}),g=clone(f.read('sisventas/gastos/g')),m=clone(f.read('sisventas/ctaemp/e/m'));Object.assign(g,{tipoPagable:'comision',origen:'comision',legacyKey:'ctaemp/e/n',movimientoCtaKey:'n'});Object.assign(m,{tipo:'comision',legacyKey:'ctaemp/e/n',gastoFbKey:'g2'});f.set('sisventas/gastos/g2',g);f.set('sisventas/ctaemp/e/n',m);reindexFixture(f);const body=f.body();body.items.push({key:'g2',monto:175000,expectedHash:G.digest(M.revisionData(g))});await f.service.execute(f.actor,body);assert.equal(f.calls.commits.length,1);assert.equal(f.read('sisventas/gastos/g2/estado'),'pagado');assert.ok(!f.calls.reads.includes('sisventas/ctaemp/e'));});
test('historical direct expense resolves only verified canonical reverse link',async()=>{const f=fixture({expense:true});const g={tipo:'Variable',categoria:'Materiales',empleadoId:'e',monto:175000,montoPagado:0,estado:'pendiente',fecha:'2026-01-01'};f.set('sisventas/gastos/g',g);f.set('sisventas/ctaemp/e/gasto_empresa_g',{tipo:'gasto_empresa',gastoFbKey:'g',monto:175000,montoPagado:0,estado:'aprobado'});await f.service.execute(f.actor,f.body());assert.equal(f.read('sisventas/ctaemp/e/gasto_empresa_g/montoPagado'),175000);assert.ok(!f.calls.reads.includes('sisventas/ctaemp/e'));});
for(const variation of ['unapproved','missing-link','wrong-kind','wrong-reverse','history','permission','retired'])test('unified commission fails closed: '+variation,async()=>{const f=fixture({expense:true,actions:variation==='permission'?{pagar:false}:{}});f.set('sisventas/gastos/g/tipoPagable','comision');f.set('sisventas/gastos/g/origen','comision');f.set('sisventas/ctaemp/e/m/tipo','comision');if(variation==='unapproved'){f.set('sisventas/gastos/g/estado','pendiente_aprobacion');f.set('sisventas/gastos/g/requiereAprobacion',true);}if(variation==='missing-link')f.set('sisventas/ctaemp/e/m',null);if(variation==='wrong-kind')f.set('sisventas/ctaemp/e/m/tipo','sueldo');if(variation==='wrong-reverse')f.set('sisventas/ctaemp/e/m/gastoFbKey','other');if(variation==='history')f.set('sisventas/ctaemp/e/m/montoPagado',1);if(variation==='retired')f.set('sisventas/gastos/g/bajaAdministrativa',{});const before=clone(f.read('sisventas'));await assert.rejects(f.service.execute(f.actor,f.body()));assert.deepEqual(f.read('sisventas'),before);assert.equal(f.calls.commits.length,0);});
const Adjust=require('../cotizador/expense-payment-adjustment');
function correctionFixture(actions={corregirPago:true}){const f=fixture({paid:25000,expense:true,actions}),service=Adjust.createExpensePaymentAdjustment({authorize:async()=>f.actor,guard:G.createLaborGuard({store:f.store,now:()=>NOW,uuid:()=> 'adjust-fence'}),store:f.store,enabled:true,now:()=>NOW});const body=()=>({id:'adjust-operation-fixture',key:'g',paymentKey:'old',expectedHash:G.digest(M.revisionData(f.read('sisventas/gastos/g'))),action:'edicion',reason:'Corrección ficticia',changes:{monto:25000,fecha:'2026-09-30',medio:'Efectivo'}});return {...f,adjust:service,correction:body};}
for(const action of ['edicion','anulacion'])test('unified adjustment '+action+' preserves salary, classification and historical proof',async()=>{const f=correctionFixture(),body=f.correction(),salary=clone(f.read('sisventas/ctaemp/e/salary'));if(action==='anulacion'){body.action=action;body.changes={};}await f.adjust.execute(f.actor,body);assert.deepEqual(f.read('sisventas/ctaemp/e/salary'),salary);assert.deepEqual(f.read('sisventas/gastos/g/pagos'),f.read('sisventas/ctaemp/e/m/pagos'));assert.equal(f.read('sisventas/gastos/g/monto'),175000);assert.equal(f.read('sisventas/gastos/g/periodoComputo'),'2026-10');assert.equal(f.read('sisventas/gastos/g/pagos/old/nota'),'HISTORICO');assert.equal(f.calls.commits.length,1);assert.ok(!f.calls.reads.includes('sisventas/ctaemp/e'));await f.adjust.execute(f.actor,body);assert.equal(f.calls.commits.length,1);});
for(const variation of ['permission','overpayment','stale','date','compensated','wrong-link'])test('adjustment blocks '+variation+' with no mutation',async()=>{const f=correctionFixture(variation==='permission'?{corregirPago:false}:{corregirPago:true}),body=f.correction();if(variation==='overpayment')body.changes.monto=200000;if(variation==='stale')body.expectedHash='a'.repeat(64);if(variation==='date')body.changes.fecha='2026-02-31';if(variation==='compensated'){f.set('sisventas/ctaemp/e/m/montoCompensado',25000);body.changes.monto=1;}if(variation==='wrong-link')f.set('sisventas/ctaemp/e/m/gastoFbKey','other');const before=clone(f.read('sisventas'));await assert.rejects(f.adjust.execute(f.actor,body));assert.deepEqual(f.read('sisventas'),before);assert.equal(f.calls.commits.length,0);});

test('paying, correcting and annulling preserve salary coverage and original labor/product profit',async()=>{
 const f=fixture({expense:true}),Coverage=require('../js/core/salary-coverage-model.v1');
 const input=()=>({month:'2026-10',staff:[{id:'e',name:'Ficticio'}],haberes:{e:{'2026_10':{sueldoBase:1000,bonificacion:0,sueldoBruto:1000}}},expenses:clone(f.read('sisventas/gastos')),sales:{v:{fecha:'2026-10-01',subtotal:1000,iva:210,total:1210,items:[{esManoDeObra:true,sub:600,costoTotalCompra:300},{esManoDeObra:false,sub:400,costoTotalCompra:200}]}},coverage:{}});
 const before=Coverage.calculate(input()),margins=Coverage.grossMargins(input());await f.service.execute(f.actor,f.body(100000));assert.deepEqual(Coverage.calculate(input()),before);assert.deepEqual(Coverage.grossMargins(input()),margins);
 const service=Adjust.createExpensePaymentAdjustment({authorize:async()=>f.actor,guard:G.createLaborGuard({store:f.store,now:()=>NOW,uuid:()=> 'metric-fence'}),store:f.store,enabled:true,now:()=>NOW});f.set('sv_permisos/administrativo/acciones/gastos/corregirPago',true);const payKey=Object.keys(f.read('sisventas/gastos/g/pagos'))[0];
 for(const action of ['edicion','anulacion']){await service.execute(f.actor,{id:'metric-correction-'+action,key:'g',paymentKey:payKey,expectedHash:G.digest(M.revisionData(f.read('sisventas/gastos/g'))),action,reason:'Prueba ficticia',changes:action==='anulacion'?{}:{monto:90000,fecha:'2026-09-30',medio:'Transferencia'}});assert.deepEqual(Coverage.calculate(input()),before);assert.deepEqual(Coverage.grossMargins(input()),margins);}
});
test('ordinary expense is counted once in its category before and after partial and full payment',async()=>{
 const f=fixture({expense:true}),Coverage=require('../js/core/salary-coverage-model.v1'),g={monto:100.25,montoPagado:0,estado:'aprobado',categoria:'Servicios',tipo:'Variable',fecha:'2026-09-01'};f.set('sisventas/gastos/g',g);const total=()=>Coverage.businessTotal(f.read('sisventas/gastos'),['Servicios'],Coverage.period('2026-09')).total;assert.equal(total(),100.25);await f.service.execute(f.actor,f.body(.1));assert.equal(total(),100.25);await f.service.execute(f.actor,f.body(.2));assert.equal(total(),100.25);await f.service.execute(f.actor,f.body(99.95));assert.equal(total(),100.25);assert.equal(f.read('sisventas/gastos/g/montoPagado'),100.25);assert.equal(f.read('sisventas/gastos/g/estado'),'pagado');assert.equal(f.read('sisventas/gastos/g/fecha'),'2026-09-01');
});

test('periodic employee expense remains directly payable without inventing a private movement',async()=>{const f=fixture({expense:true});f.set('sisventas/gastos/g',{tipo:'Variable',tipoPagable:'gasto_empresa',origen:'periodico_empleado',recurrenciaGenerada:true,reglaPeriodicaFbKey:'regla-ficticia',empleadoId:'e',monto:100,montoPagado:0,estado:'aprobado'});const before=clone(f.read('sisventas/ctaemp'));await f.service.execute(f.actor,f.body(100));assert.equal(f.read('sisventas/gastos/g/montoPagado'),100);assert.deepEqual(f.read('sisventas/ctaemp'),before);});

test('historical annulment spelling cannot be edited into a new payment',async()=>{const f=correctionFixture();f.set('sisventas/gastos/g/pagos/old/estado','ANULADO');f.set('sisventas/ctaemp/e/m/pagos/old/estado','ANULADO');const body=f.correction(),before=clone(f.read('sisventas'));await assert.rejects(f.adjust.execute(f.actor,body));assert.equal(f.calls.commits.length,0);assert.deepEqual(f.read('sisventas'),before);});
for(const role of ['admin','administrativo'])test('monthly generated service pays without altering its template '+role,async()=>{const f=fixture({expense:true,role});f.set('sv_permisos/'+role,f.read('sv_permisos/administrativo'));const g={tipo:'Fijo',categoria:'Servicios',descripcion:'Servicio ficticio noviembre',esFijoBase:true,fijoGenerado:true,fijoBaseFbKey:'template',fijoMes:'2026-11',fecha:'2026-11-15',monto:5975.02,montoPagado:0,estado:'pendiente',pagos:{}};f.set('sisventas/gastos/g',g);f.set('sisventas/gastos/template',{tipo:'Fijo',esFijoBase:true,monto:5975.02});const before=clone(f.read('sisventas/gastos/template'));await f.service.execute(f.actor,f.body(5975.02));assert.equal(f.read('sisventas/gastos/g/montoPagado'),5975.02);assert.deepEqual(f.read('sisventas/gastos/template'),before);assert.equal(f.calls.user.some(p=>p.includes('ctaemp')),false);});
test('fixed template is never a payable monthly expense',async()=>{const f=fixture({expense:true});f.set('sisventas/gastos/g',{tipo:'Fijo',esFijoBase:true,monto:100,montoPagado:0,estado:'pendiente'});await assert.rejects(f.service.execute(f.actor,f.body(100)));assert.equal(f.calls.commits.length,0);});

for(const mode of ['bonus','expense','reimbursement','adjust']){
 test('autorización independiente por fase y sin duplicar pago: '+mode,async()=>{
  const f=mode==='adjust'?correctionFixture():fixture({expense:mode==='expense',reimbursement:mode==='reimbursement'});
  const service=f.adjust||f.service,body=f.adjust?f.correction():f.body();
  let active=0,peak=0,resets=0;
  const read=f.store.read;
  f.store.read=async path=>{
   if(!/^sv_(permisos|access_resets)\//.test(path))return read(path);
   if(path.startsWith('sv_access_resets/'))resets++;
   peak=Math.max(peak,++active);
   await new Promise(resolve=>setImmediate(resolve));active--;
   return read(path);
  };
  await service.execute(f.actor,body);
  assert.equal(peak,2);assert.ok(resets>=3);
  assert.equal(active,0);assert.equal(f.calls.commits.length,1);
 });
 test('reinicio de acceso tardío cancela sin commit: '+mode,async()=>{
  const f=mode==='adjust'?correctionFixture():fixture({expense:mode==='expense',reimbursement:mode==='reimbursement'});
  const service=f.adjust||f.service,body=f.adjust?f.correction():f.body();
  let resets=0;
  const read=f.store.read;
  f.store.read=async path=>path==='sv_access_resets/u'&&++resets===3?{required:true}:read(path);
  await assert.rejects(service.execute(f.actor,body));
  assert.equal(resets,3);assert.equal(f.calls.commits.length,0);
 });
}
for(const reimbursement of [false,true])test('pending linked approval blocks payment even if expense approved '+reimbursement,async()=>{
 const f=fixture({reimbursement});
 f.set('sisventas/ctaemp/e/m/requiereAprobacion',true);
 const original=clone(f.read('sisventas'));
 await assert.rejects(f.service.execute(f.actor,f.body()),{code:'SV_CAS_CONFLICT'});
 assert.deepEqual(f.read('sisventas'),original);assert.equal(f.calls.commits.length,0);
});
test('two authorized operators review the same balance, only first payment survives and stale reimbursement cannot recost',async()=>{
 const f=fixture({reimbursement:true}),second={uid:'v',claims:{uid:'v'}};
 f.set('sv_chat_roles/v',{...f.read('sv_chat_roles/u'),nombre:'Operador dos'});
 const oldRead=f.store.readAsUser;
 f.store.readAsUser=(path,actor)=>actor.uid==='v'&&path==='sisventas/gastos/g'?Promise.resolve(f.read(path)):oldRead(path,actor);
 const first=f.body(100),stale=f.body(90);
 const sentinel={items:[{qty:2,costoUnitarioCompra:7,costoTotalCompra:14,punit:50}],total:100};
 f.set('sisventas/ventas/s',clone(sentinel));
 await f.service.execute(f.actor,first);
 const after=clone(f.read('sisventas'));
 await assert.rejects(f.service.execute(second,stale),{code:'SV_CAS_CONFLICT'});
 await assert.rejects(f.service.execute(second,first),{statusCode:409});
 assert.deepEqual(f.read('sisventas'),after);
 assert.deepEqual(f.read('sisventas/ventas/s'),sentinel);
 assert.equal(f.calls.commits.length,1);
});
