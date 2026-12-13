'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/report-publication-dom-fixture.cjs');
for(const path of ['sv_commercial_pages_config','sv_client_accounts_config'])test('informe visible retira datos sin await y conserva Actualizando hasta recovery: '+path,async t=>{
 const f=await fixture();t.after(()=>f.r.SVCommercialReportHost.reset());await f.r.SVCommercialReportHost.ensure('reportes');await f.settle(()=>f.page().metrics[0].textContent==='121.01');
 f.data[path].ready=false;f.emit(path);assert.equal(f.page().metrics[0].textContent,'—');assert.equal(f.page().tables[0].textContent,'');assert.ok(f.page().labels.every(n=>n.textContent==='—'));assert.match(f.status(),/Actualizando/);assert.equal(f.r.SVCommercialReportHost.current('reportes'),null);
 await new Promise(setImmediate);assert.match(f.status(),/Actualizando/);assert.equal(f.watches.filter(w=>w.active&&['sv_commercial_pages_config','sv_client_accounts_config'].includes(w.path)).length,2);
 await f.recover();await f.settle(()=>f.page().metrics[0].textContent==='222.02');assert.ok(f.r.SVCommercialReportHost.current('reportes'));assert.equal(f.nodes.get('rent-periodo').value,'mes_actual');
});
test('error de disponibilidad y cambio de actor nunca restauran el informe previo',async t=>{
 const f=await fixture();t.after(()=>f.r.SVCommercialReportHost.reset());await f.r.SVCommercialReportHost.ensure('reportes');await f.settle(()=>f.page().metrics[0].textContent==='121.01');f.error('sv_commercial_pages_config');
 assert.equal(f.page().metrics[0].textContent,'—');assert.match(f.status(),/Actualizando/);f.r.currentUserUid='other';f.r.fbAuth.currentUser={uid:'other'};f.event('sisventas:session-changed');await f.recover();await new Promise(setImmediate);
 assert.equal(f.page().metrics[0].textContent,'—');assert.equal(f.r.SVCommercialReportHost.current('reportes'),null);assert.equal(f.watches.filter(w=>w.active).length,0);
});
test('respuesta vieja en vuelo no repinta tras ready false, y no hay reintentos por reloj',async t=>{
 const f=await fixture();t.after(()=>f.r.SVCommercialReportHost.reset());await f.r.SVCommercialReportHost.ensure('reportes');await f.settle(()=>f.page().metrics[0].textContent==='121.01');
 let release,reached;const barrier=new Promise(r=>release=r),entered=new Promise(r=>reached=r),get=f.r.fbGet;
 t.after(()=>release());f.r.fbGet=async q=>{const snapshot=await get(q);if(q==='sv_commercial_pages/v1/totals/all'){reached();await barrier;}return snapshot;};
 const old=f.r.SVCommercialReportHost.ensure('reportes',true);await entered;f.data.sv_client_accounts_config.ready=false;f.emit('sv_client_accounts_config');assert.equal(f.page().metrics[0].textContent,'—');assert.match(f.status(),/Actualizando/);
 const reads=f.calls.length;for(let i=0;i<3;i++)await new Promise(setImmediate);assert.equal(f.calls.length,reads);release();await old;assert.equal(f.page().metrics[0].textContent,'—');assert.equal(f.r.SVCommercialReportHost.current('reportes'),null);
 f.r.fbGet=get;await f.recover();await f.settle(()=>f.page().metrics[0].textContent==='222.02');
});
test('error de un indicador no se limpia con la respuesta del otro',async t=>{
 const f=await fixture();t.after(()=>f.r.SVCommercialReportHost.reset());await f.r.SVCommercialReportHost.ensure('reportes');await f.settle(()=>f.page().metrics[0].textContent==='121.01');
 f.error('sv_commercial_pages_config');assert.equal(f.page().metrics[0].textContent,'—');f.emit('sv_client_accounts_config');await new Promise(setImmediate);assert.equal(f.page().metrics[0].textContent,'—');assert.match(f.status(),/Actualizando/);
 await f.recover();await f.settle(()=>f.page().metrics[0].textContent==='222.02');
});
test('ocultar o salir retira escuchas y ninguna notificación vieja publica datos',async t=>{
 const f=await fixture();t.after(()=>f.r.SVCommercialReportHost.reset());await f.r.SVCommercialReportHost.ensure('reportes');await f.settle(()=>f.page().metrics[0].textContent==='121.01');
 f.data.sv_commercial_pages_config.ready=false;f.emit('sv_commercial_pages_config');f.r.document.hidden=true;f.event('visibilitychange');assert.equal(f.watches.filter(w=>w.active).length,0);
 f.r.document.hidden=false;f.event('visibilitychange');await new Promise(setImmediate);assert.match(f.status(),/Actualizando/);assert.equal(f.page().metrics[0].textContent,'—');
 f.r.location.hash='#/dashboard';f.event('sisventas:page-changed');assert.equal(f.watches.filter(w=>w.active).length,0);await f.recover();await new Promise(setImmediate);assert.equal(f.page().metrics[0].textContent,'—');
});
for(const page of ['estadisticas','rentabilidad'])test('retiro inmediato conserva controles del período: '+page,async t=>{
 const f=await fixture();t.after(()=>f.r.SVCommercialReportHost.reset());f.r.location.hash='#/'+page;await f.r.SVCommercialReportHost.ensure(page);const node=f.nodes.get('page-'+page);await f.settle(()=>node.metrics[0].textContent==='121.01');
 f.data.sv_client_accounts_config.ready=false;f.emit('sv_client_accounts_config');assert.equal(node.metrics[0].textContent,'—');assert.equal(node.tables[0].textContent,'');assert.ok(node.labels.every(n=>n.textContent==='—'));assert.match(node.querySelector('[data-commercial-report-status]').textContent,/Actualizando/);assert.equal(f.nodes.get('rent-periodo').value,'mes_actual');
});
test('Reintentar explícito restablece sólo escucha fallida y dispara una lectura fresca',async t=>{
 const f=await fixture();t.after(()=>f.r.SVCommercialReportHost.reset());await f.r.SVCommercialReportHost.ensure('reportes');await f.settle(()=>f.page().metrics[0].textContent==='121.01');f.error('sv_commercial_pages_config');
 assert.equal(f.page().metrics[0].textContent,'—');const before=f.calls.filter(q=>q==='sv_commercial_pages_config').length;
 const button=f.page().querySelector('[data-commercial-report-status]').children.find(n=>n.tagName==='BUTTON');assert.ok(button);button.onclick();assert.match(f.status(),/Actualizando/);
 await f.settle(()=>f.page().metrics[0].textContent==='121.01');assert.equal(f.calls.filter(q=>q==='sv_commercial_pages_config').length-before,2,'un load real inicia y cierra config, no dos ensure paralelos');
 assert.equal(f.watches.filter(w=>w.active&&['sv_commercial_pages_config','sv_client_accounts_config'].includes(w.path)).length,2);
});
