'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const Host=require('../js/modules/client-account-host.v1');
function fixture(){
 const frames=[],listeners=new Map(),classes=new Set(['active']),attrs={},reads=[],events=[];
 const page={classList:{contains:c=>classes.has(c),toggle(c,on){if(on)classes.add(c);else classes.delete(c);}},setAttribute(k,v){attrs[k]=v;},removeAttribute(k){delete attrs[k];}};
 const doc={hidden:false,getElementById:id=>id==='page-cuentacorriente'?page:null,
  addEventListener(k,fn){if(!listeners.has(k))listeners.set(k,[]);listeners.get(k).push(fn);},
  dispatchEvent(e){for(const fn of listeners.get(e.type)||[])fn(e);}};
 let release,permitted=true;
 const config=new Promise(resolve=>{release=()=>resolve({config:null});});
 const r={document:doc,currentRole:'admin',currentUserUid:'a',fbAuth:{currentUser:{uid:'a'}},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},
  SV_CLIENT_ACCOUNTS_ROLLOUT:{schema:1,enabled:true},SVClientAccountWriterProof:{resolve:()=>config},
  SVPurchaseProjectionAvailability:{subscribe(_,opts){opts.onState({status:'ready',revision:'1'});return ()=>{};}},
  permisoModulo:()=>permitted,svPuedeLeerDominio:()=>true,_svPaginaDesdeRuta:()=>'cuentacorriente',addEventListener(){},svCargarDatosDePaginaActual(){reads.push('legacy');}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/core/data-readiness'),'utf8'),{window:r,document:doc,requestAnimationFrame:f=>frames.push(f),URL,CustomEvent:class{constructor(type){this.type=type;}}});
 const api=r.SVDataReadiness,host=r.SVClientAccountHost=Host.install(r);
 doc.addEventListener('sisventas:data-state-changed',()=>events.push(api.statusFor('cuentacorriente').ready));
 doc.dispatchEvent({type:'sisventas:session-ready'});
 for(const k of ['ventas','clientes','pagos'])api.beginSource(k,'full').ready();
 return {r,api,host,release,reads,events,classes,attrs,flush(){while(frames.length)frames.shift()();},revoke(){permitted=false;doc.dispatchEvent({type:'sisventas:permissions-changed'});}};
}
for(const first of [true,false])test('Cuenta clásica · disponibilidad antes de decidir modo '+first,async()=>{
 const f=fixture(),opening=f.host.ensure();
 if(first){f.flush();assert.ok(f.classes.has('sv-data-pending'));assert.equal(f.attrs['aria-busy'],'true');}
 f.release();await opening;f.flush();
 assert.equal(f.api.statusFor('cuentacorriente').ready,true);
 assert.equal(f.api.status(['clientAccounts']).ready,false);
 assert.equal(f.classes.has('sv-data-pending'),false);
 assert.equal(f.attrs['aria-busy'],'false');assert.deepEqual(f.reads,['legacy']);
});
test('Revocar durante la decisión no reabre el lector anterior',async()=>{
 const f=fixture(),opening=f.host.ensure();f.flush();f.revoke();f.release();await opening;f.flush();
 assert.deepEqual(f.reads,[]);assert.equal(f.host.claimed,false);
});
test('La entrega al lector clásico sigue bloqueada si falta pagos',async()=>{
 const f=fixture(),opening=f.host.ensure();f.api.invalidate(['pagos']);f.flush();f.release();await opening;f.flush();
 assert.equal(f.classes.has('sv-data-pending'),true);
 assert.equal(f.attrs['aria-busy'],'true');
 f.api.beginSource('pagos','full').ready();f.flush();
 assert.equal(f.classes.has('sv-data-pending'),false);
 assert.deepEqual(f.reads,['legacy']);
});
test('Permiso revocado después del traspaso y antes del cuadro no repinta datos',async()=>{
 const f=fixture(),frames=[],paint=[];
 Object.assign(f.r,{requestAnimationFrame:cb=>frames.push(cb),_svEsPaginaActiva:()=>true,
  actualizarConciliacionComercial:()=>paint.push('datos'),renderTablaCuentaCorriente:()=>paint.push('tabla')});
 f.r.document.removeEventListener=()=>{};
 const opening=f.host.ensure();
 const legacy=f.r.SVClientAccountLegacyReconcile=require('../js/modules/client-account-legacy-reconcile.v1').install(f.r);
 f.flush();f.release();await opening;f.revoke();f.flush();while(frames.length)frames.shift()();
 assert.deepEqual(paint,[]);assert.equal(f.host.claimed,false);legacy.dispose();
});
