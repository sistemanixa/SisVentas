'use strict';
const vm=require('vm'),fs=require('fs'),a=require('node:assert/strict');
const {test}=require('node:test'),{source:src}=require('./helpers/active-app').readActiveApp();
const {functionSource}=require('./helpers/app-functions.cjs');
const defs=['normalizarPermisosRolesGuardados','aplicarPermisosRolesGuardados','cargarPermisosRoles','applyRole','rolActualNormalizado','_bloquearInterfazSinSesion','_cerrarInterfacesAlSalir','_limpiarDatosSesionEnMemoria','notify','_svMensajeConfirmacionComisiones'];
async function check(origin,mode,incoming){
 const doc=new EventTarget(),classes=new Set(),n={classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)},replaceChildren(...children){this.label=children.map(x=>x.textContent||'').join('').trim()},setAttribute(){}};
 Object.assign(doc,{getElementById:id=>id==='notif'?n:null,querySelector:()=>null,querySelectorAll:()=>[],body:{classList:{add(){},remove(){}}},createElement:()=>({style:{},setAttribute(){}}),createTextNode:textContent=>({textContent})});
 let data={_version:7,administrativo:{bloqueados:[],indiceVersion:2,indiceModulos:{cobranzas:true},indiceRevision:1}};
 const events=[],c={document:doc,CustomEvent,currentRole:'administrativo',currentUserUid:'a',fbAuth:{currentUser:{uid:'a'}},fbDB:{},svRutaPermisos:()=> 'roles',fbRef:(_,k)=>k,fbGet:async k=>{a.equal(k,'roles');return{val:()=>data}},tienePermiso:()=>false,svActualizarMasUsados(){},svDetenerEscuchasModulo(){},svReiniciarBanderasLectura(){},svReiniciarCargaInicial(){},invalidarCacheClientes(){},notifT:null,setTimeout:(fn,ms)=>setTimeout(fn,ms).unref(),clearTimeout,PERMISOS_ROLES:{}};
 c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync(require.resolve('../js/core/access-control.js'),'utf8'),c);
 vm.runInContext(src.slice(src.indexOf('var PERMISOS_DEFAULT ='),src.indexOf('function normalizarPermisosRolesGuardados'))+defs.map(functionSource).join('\n'),c);
 for(const name of ['role-changed','permissions-changed','session-ended'])doc.addEventListener('sisventas:'+name,()=>events.push(name));
 a.equal(await c.cargarPermisosRoles(),true);events.length=0;
 const result={pendiente:true,texto:'Comisión pendiente de revisión: DEMO-A'};
 const journal=Object.freeze({id:'intento-pendiente'}),queue=Object.freeze(['pendiente']);
 Object.assign(c,{confirmacionComisionVenta:result,error:Error('DEMO-A'),e:Error('DEMO-A'),SVLaborWriteRecovery:journal,queue});
 const line=src.split('\n').find(l=>l.includes('notify(')&&l.includes(origin));
 const start=line.indexOf('notify(');
 const event=mode==='lectura'?'role-changed':mode==='politica'?'permissions-changed':'session-ended';
 if(incoming)doc.addEventListener('sisventas:'+event,()=>c.notify('Nueva sesión',undefined,{page:'dashboard'}),true);
 vm.runInContext(line.slice(start,line.indexOf(';',start)+1),c);
 const old=n._svHideNotice;
 a.ok(classes.has('show'));a.match(n.label,/DEMO-A/);
 if(mode==='salida'){c._bloquearInterfazSinSesion();a.equal(c.currentUserUid,'');c.currentUserUid='b';c.fbAuth.currentUser={uid:'b'};c.currentRole='tecnico';c.applyRole();}
 else{
 data={_version:7,administrativo:{bloqueados:['cobranzas'],indiceVersion:2,indiceRevision:2,indiceModulos:{cobranzas:false}}};
 if(mode==='lectura')a.equal(await c.cargarPermisosRoles(),true);
 else c.aplicarPermisosRolesGuardados(data,true);
 a.equal(c.PERMISOS_ROLES.administrativo.indiceModulos.cobranzas,false);
 }
 clearTimeout(c.notifT);
 a.ok(events.includes(event));
 a.equal(c.SVLaborWriteRecovery,journal);
 a.equal(c.queue,queue);
 a.equal(classes.has('show'),incoming);
 a.equal(n.label,incoming?'Nueva sesión':'');
 old();
 a.equal(n.label,incoming?'Nueva sesión':'');
}
for(const origin of ['[confirmacionComisionVenta]', 'El cobro se guardó. No se pudo completar','El pago se guardó. No se pudo completar'])
 for(const mode of ['lectura','politica','salida'])for(const incoming of [false,true])
  test(origin+' · '+mode+' · entrante '+incoming,()=>check(origin,mode,incoming));
