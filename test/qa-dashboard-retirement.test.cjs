'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(name){
 const text=fs.readFileSync(require.resolve('./dashboard-'+name+'.test.cjs'),'utf8');
 return Function('require',text.slice(0,text.indexOf("\ntest('"))+';return fixture;')(require);
}
for(const event of ['session-ended','session-changed','database-changed','role-changed','permissions-changed','view-as']){
 test('Dashboard retira contenido y descripciones de la identidad anterior '+event,()=>{
  const f=setup('privacy')();
  f.setAll(true);
  const writes=f.writes;
  if(event==='view-as')f.root._impersonacionOriginal={usuarioFbKey:'another'};
  if(event==='role-changed')f.root.currentRole='vendedor';
  f.event('sisventas:'+(event==='view-as'?'role-changed':event));
  f.root.currentUserUid='other';f.root.currentRole='admin';f.root._impersonacionOriginal=null;
  f.event('sisventas:session-ready');
  a.doesNotMatch(f.page.textContent,/123\.456|987\.654|395\.061|60%|20%/);
  for(const n of f.page.querySelectorAll('*'))a.doesNotMatch(JSON.stringify(n.attributes),/123\.456|987\.654|395\.061/);
  a.equal(f.writes,writes);
 });
}
for(const event of ['database-changed','session-changed','permissions-changed']){
 test('Cuenta personal cancela lectura '+event,async()=>{
  const f=setup('personal-hours-flow')();f.c.renderDashMiCuenta();await f.resolveCTA();
  const request=f.calls('fetch')[0];
  f.emit('sisventas:'+event);
  a.equal(request.options.signal.aborted,true);a.equal(f.c._dashHorasPropias,null);
  await f.resolveHours([]);a.equal(f.calls('fetch').length,1);a.deepEqual(f.writes,[]);
 });
}
test('Actividad cancela al anunciar cambio de base aun antes del relevo del objeto',async()=>{
 const f=await setup('activity-host')();
 const started=Promise.withResolvers(),gate=Promise.withResolvers();
 try{
  f.hook(()=>{started.resolve();return gate.promise});
  const result=f.host.ensure().then(()=>false,()=>true);
  await started.promise;
  f.r.document.emit('sisventas:database-changed');
  const retired=f.host.peek().data===null&&f.host.peek().status!=='loading';
  gate.resolve();a.equal(await result,true);a.ok(retired);a.equal(f.host.peek().data,null);
 }finally{gate.resolve();f.host.dispose()}
});
test('Presupuestos retira el origen ya publicado al cambiar de base',async()=>{
 const f=setup('budget-host')({on:true});
 try{await f.host.ensure();a.ok(f.r._svDashboardBudgetSource);
 f.r.document.emit('sisventas:database-changed');a.equal(typeof f.r._svDashboardBudgetSource,'undefined');}
 finally{f.host.dispose()}
});
function report(){
 const listeners={},stops=new Set(),started=Promise.withResolvers(),gate=Promise.withResolvers();
 const element=()=>({dataset:{},style:{},children:[],append(child){this.children.push(child)},replaceChildren(){this.children=[]},setAttribute(){},removeAttribute(){},querySelectorAll:()=>[],querySelector(){return this.box},prepend(box){this.box=box}});
 const page=element();
 const r={location:{hash:'#/reportes'},currentUserUid:'u',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},
  fbAuth:{currentUser:{uid:'u'}},fbDB:{app:{options:{databaseURL:'https://first.invalid'}}},
  document:{getElementById:id=>id==='page-reportes'?page:null,createElement:element,addEventListener(k,fn){(listeners[k]??=[]).push(fn)}},
  addEventListener(){},svFechaLocalISO:()=>new Date().toISOString().slice(0,10),_periodoActualReportes:()=>new Date().toISOString().slice(0,7),
  SVPurchaseProjectionAvailability:require('../js/core/purchase-projection-availability.v1'),
  SVCommercialReportRead:{create:()=>({allowed:()=>!r._impersonacionOriginal,load(){started.resolve();return gate.promise}})},
  fbRef:(_,p)=>p,fbOnValue(path,ok){const sub={path,ok};stops.add(sub);return ()=>stops.delete(sub)},
  paints:0,renderReportes(){r.paints++}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/modules/commercial-report-host.v1.js'),'utf8'),{window:r});
 return {r,page,gate,stops,emit:event=>listeners['sisventas:'+event].forEach(fn=>fn()),async begin(){
  await r.SVCommercialReportHost.ensure('reportes');
  for(const sub of stops)sub.ok({val:()=>({schema:1,ready:true,generation:'first'})});
  await started.promise;
  return {done:r.SVCommercialReportHost.ensure('reportes')};
 }};
}
for(const event of ['database-changed','session-ended','role-changed','permissions-changed','session-changed','url']){
 test('Reportes descarta consulta y aviso anterior '+event,async()=>{
  const f=report(),{done}=await f.begin();
  if(event==='url')f.r.fbDB.app.options.databaseURL='https://second.invalid';
  else f.emit(event);
  f.gate.resolve({generation:'first',revision:1,expenseFingerprint:null});
  await done;
  a.equal(f.r.paints,0);
  a.equal(f.r.SVCommercialReportHost.current('reportes'),null);
  a.equal(f.stops.size,0);
  a.equal(f.page.box.hidden,true);
 });
}
test('Dashboard conserva controles y descarta filas de ventas, agenda e importes al cambiar de cuenta',()=>{
 const f=setup('privacy')(),doc=f.root.document;
 const nodes=['dash-ultimas-ventas','dash-ventas-mobile-lista','dash-vacaciones-titulo','dash-aumento-hora-titulo','dash-historial-mes-body','dash-agenda-lista','bar-0'].map(id=>{
  const n=doc.createElement('div');n.id=id;n.style={};n.textContent='Anterior';f.page.append(n);return n;
 });
 const bar=nodes.pop();bar.title='$77';bar.onclick=()=>{};bar.dataset.fechaIso='anterior';
 f.root.currentUserUid='nuevo';f.event('sisventas:session-ready');
 for(const n of nodes)a.notEqual(n.textContent,'Anterior',n.id);
 a.equal(bar.onclick,null);a.equal(bar.dataset.fechaIso,undefined);a.equal(bar.getAttribute('title'),null);
 a.equal(f.page.querySelectorAll('.dashboard-eye').length,6);
});
