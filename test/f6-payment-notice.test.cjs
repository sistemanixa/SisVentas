'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const fn=require('./helpers/app-functions.cjs'),src=fs.readFileSync(require.resolve('./payment-role-cross.test.cjs'),'utf8');
const {fixture,visor}=Function('require',src.slice(0,src.indexOf('for(const kind of [\'cuenta\',\'cobranzas\'])for(const mode'))+src.slice(src.indexOf('function visorDePrueba()'),src.indexOf("for(const event of ['database-changed'"))+';return {fixture,visor:visorDePrueba}')(require);
for(const event of ['permissions-changed','role-changed','database-changed','session-ended','session-changed']){
 if(['permissions-changed','role-changed'].includes(event))test('Cambio durante PDF '+event,async()=>{
  const f=visor(),task=f.child.pdfRecibo(false,{});
  if(event==='role-changed')f.c.currentRole='tecnico';else f.c.PERMISOS_ROLES.admin.indiceRevision++;
  f.events.dispatchEvent(new Event('sisventas:'+event));
  a.equal(f.dialog.removed,true);f.finish();await task;a.deepEqual(f.effects,[]);
  a.equal(f.frame.reciboVigente(),false);
 });
 for(const kind of ['cuenta','cobranzas'])for(const phase of ['durante','despues'])test(kind+' '+phase+' '+event,async()=>{
  const f=fixture(kind),{c}=f,gate=Promise.withResolvers(),entered=Promise.withResolvers();
  const classes=new Set(),n={style:{},classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)},setAttribute(){},replaceChildren(...children){this.label=children.map(x=>x.textContent||'').join('')}};
  f.setError(null);f.nodes.notif=n;const q=c.document.querySelector;c.document.querySelector=selector=>selector==='.main'?null:q(selector);
  Object.assign(c.document,{createElement:()=>({style:{},setAttribute(){}}),createTextNode:textContent=>({textContent})});
  Object.assign(c,{notifT:null,clearTimeout(){},generarComisionesVenta:()=>{entered.resolve();return gate.promise}});
  fn.load(c,['notify','_svConfirmarGeneracionComision','_svMensajeConfirmacionComisiones']);
  const register=c.registrarCobrosCanonicos;
  c.registrarCobrosCanonicos=async opts=>(await register(opts)).map(item=>({...item,venta:{...item.venta,estadoPago:'pago_total',totalPagado:100,comisionHabilitada:true}}));
  const task=f.start();
  await Promise.race([entered.promise,task.then(()=>a.fail('No alcanzó comisión '+n.label))]);
  const done=()=>gate.resolve({status:'generada'});
  if(phase==='despues'){done();await task;a.match(n.label,/Comisión pendiente de aprobación/);a.ok(classes.has('show'))}
  if(event==='role-changed')c.currentRole='tecnico';
  if(event==='permissions-changed')c.PERMISOS_ROLES.admin.indiceRevision++;
  if(event==='database-changed')c.fbDB={};
  if(event.startsWith('session-'))c.fbAuth.currentUser={uid:'u'};
  c.document.dispatchEvent({type:'sisventas:'+event});
  if(phase==='durante'){done();await task}
  a.equal(f.calls.length,1);
  a.equal(classes.has('show'),false,n.label);
  a.doesNotMatch(n.label||'',/Comisión pendiente de aprobación/);
 });
}



for(const event of ['role-changed','database-changed'])for(const order of ['antes','despues'])test('Aviso entrante '+order+' de '+event,()=>{
 const {c,nodes}=fixture('cobranzas'),callbacks=[],cleared=[],events=new EventTarget();
 const classes=new Set(),node=nodes.notif={classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)},setAttribute(){},replaceChildren(...parts){this.text=parts.map(p=>p.textContent||'').join('')}};
 c.document=Object.assign(events,{querySelector:()=>null,getElementById:()=>node,createElement:()=>({style:{},setAttribute(){}}),createTextNode:textContent=>({textContent})});
 const journal=Object.freeze({id:'pending'}),queue=Object.freeze(['acción']);
 Object.assign(c,{notifT:null,SVLaborWriteRecovery:journal,queue,setTimeout:fn=>callbacks.push(fn),clearTimeout:id=>cleared.push(id)});
 fn.load(c,['notify']);
 const incoming=()=>c.notify('Sesión entrante',5000,{page:'dashboard'});
 if(order==='antes')events.addEventListener('sisventas:'+event,incoming,true);
 c.notify('Pago anterior',8000,{paymentNotice:true});
 const old=node._svHideNotice;
 if(order==='despues')events.addEventListener('sisventas:'+event,incoming,true);
 events.dispatchEvent(new Event('sisventas:'+event));
 a.ok(cleared.includes(1));old();callbacks[0]();
 a.equal(node.text.trim(),'Sesión entrante');a.equal(node._svPageScope,'dashboard');a.ok(classes.has('show'));
 a.equal(c.SVLaborWriteRecovery,journal);a.equal(c.queue,queue);
 callbacks[1]();a.equal(classes.has('show'),false);
});
for(const sequence of [['database-changed','role-changed'],['role-changed','database-changed']])test('Aviso de sesión entre dos eventos '+sequence.join(' / '),()=>{
 const {c,nodes}=fixture('cuenta'),timers=[],classes=new Set();
 const n=nodes.notif={classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)},setAttribute(){},replaceChildren(...parts){this.text=parts.map(p=>p.textContent||'').join('')}};
 Object.assign(c.document,{querySelector:()=>null,createElement:()=>({style:{},setAttribute(){}}),createTextNode:textContent=>({textContent})});
 Object.assign(c,{notifT:null,setTimeout:fn=>timers.push(fn),clearTimeout(){}});
 fn.load(c,['notify']);
 const emit=event=>c.document.dispatchEvent({type:'sisventas:'+event});
 c.notify('Pago A',1000,{paymentNotice:true});const hide=n._svHideNotice;
 emit(sequence[0]);a.equal(n.text,'');a.ok(!classes.has('show'));
 c.notify('Aviso de la nueva sesión');emit(sequence[1]);hide();timers[0]();
 a.ok(classes.has('show'));a.match(n.text,/nueva sesión/);
 c.notify('Pago B',1000,{paymentNotice:true});timers[1]();
 a.match(n.text,/Pago B/);a.ok(classes.has('show'));timers[2]();a.equal(n.text,'');a.ok(!classes.has('show'));
});
