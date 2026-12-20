const vm=require('node:vm'),fs=require('node:fs'),a=require('node:assert/strict'),Host=require('../js/modules/client-account-host.v1'),{functionSource}=require('./helpers/app-functions.cjs');
const fixtureText=fs.readFileSync(require('node:path').join(__dirname,'client-account-legacy-reconcile.test.cjs'),'utf8');
const fixture=Function('assert','vm','functionSource','install',fixtureText.slice(fixtureText.indexOf('function fixture()'),fixtureText.indexOf("\ntest('actual legacy"))+'\nreturn fixture;')(a,vm,functionSource,require('../js/modules/client-account-legacy-reconcile.v1').install);
const test=require("node:test");for(const event of ['epoch','revision','map','inputs','cold','session-changed','role-changed','permissions-changed','database-changed','ready-first','revoke','paged','logout'])test(event,async()=>{
 const f=fixture(),r=f.root,noop=()=>{};
 let route='dashboard',access=true;
 Object.assign(r,{_svPaginaDesdeRuta:()=>route,_svEsPaginaActiva:id=>route===id,permisoModulo:id=>id==='dashboard'||access,
 SV_CLIENT_ACCOUNTS_ROLLOUT:{schema:1,enabled:true},SVClientAccountWriterProof:{resolve:async()=>({config:null})},
 tienePermiso:()=>access,addEventListener:noop});
 const d=r.document;d.getElementById=id=>['cc-native-pages','cc-movimientos','modal-pago-cuenta','page-cuentacorriente'].includes(id)?null:f.node(id);
 f.node('cc-tbody').replaceChildren=noop;
 r.SVClientAccountHost=Host.install(r);a.equal(await r.SVClientAccountHost.start(),false);

 r.SVClientAccountLegacyReconcile=f.start();f.flush();
 const read=()=>f.node('kpi-deuda').textContent;
 const count=()=>f.node('kpi-deuda-sub').textContent;
 r.clientesData=[];
 if(event.endsWith('changed')){
  f.setReady(true);r.actualizarConciliacionComercial();a.equal(read(),'$80');
  if(event==='session-changed')f.emit('sisventas:session-ended');
  if(event==='database-changed')r.fbDB={};
  f.emit('sisventas:'+event);f.emit('sisventas:session-ready');
  r.actualizarConciliacionComercial();a.equal(read(),'—');
 }
 f.setReady(event==='ready-first');r.ventasList=[];r.clientesData=[];r._historialPagosCompleto=[];
 r.actualizarConciliacionComercial();
 if(event!=='ready-first'){a.equal(read(),'—');a.equal(count(),'—')}
 const calls=f.calculations();
 if(event==='epoch')r.SVDataReadiness.snapshotEpoch=()=>2;
 if(event==='revision')r.PERMISOS_ROLES.administrativo.indiceRevision++;
 if(event==='map')r._ccMapActual={};
 if(event==='inputs')r.ventasList=[];
 if(event==='revoke')r.tienePermiso=()=>false;
 if(event==='logout')f.emit('sisventas:session-ended');
 if(event==='paged'){r.SVCommercialPagesHost={activeRoute:()=>true};f.node('kpi-deuda').textContent='$22'}
 f.setReady(true);f.emit();f.flush();f.emit();f.flush();
 a.equal(f.calculations(),calls);
 if(event==='paged')return a.equal(read(),'$22');
 if(['epoch','revision','map','inputs','logout','revoke'].includes(event))return a.equal(read(),'—');
 a.equal(read(),'$80');a.equal(count(),'1 cliente con saldo');
 f.setErrors(['ventas']);f.emit();f.flush();a.equal(read(),'—');a.equal(count(),'—');
});
