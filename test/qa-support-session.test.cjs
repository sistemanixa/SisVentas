'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const source=require('./helpers/active-app').readActiveApp().source;
const base={clienteFbKey:'c',cliente:'Persona ficticia',creadorUid:'original',estado:'nuevo',historial:[{texto:'Inicial',ts:1}],evidenciaUrl:'data:image/png;base64,AA=='};
async function setup(){
 const b=await createCoordinatedBackend({reclamos:{old:base}}),p=b.page(),c=p.context;
 const opened=[],events={};
 c.clientesData=[{...b.get('sisventas/clientes/c'),fbKey:'c',dir:'Domicilio de ensayo 123'}];
 c.clientesUnificadosIndice={};
 Object.assign(c,{refrescarHistorialClienteLectura(){},isAuthenticated:true,SP_DATA:{old:{...structuredClone(base),fbKey:'old'}},SP_MODAL_KEY:'old',SP_ESTADOS:{},spRenderLista(){},spActualizarMetricas(){},spAbrirModal:key=>opened.push(key),permisoModulo:m=>m==='soporte',svPuedeLeerDominio:d=>['tickets','reclamos'].includes(d),spSubirEvidenciaNueva:async()=>({url:base.evidenciaUrl,nombre:'foto.png',path:null,tipo:'image/png',bytes:1,metodo:'adjunto_base64'})});
 c.document.addEventListener=(type,fn)=>(events[type]??=[]).push(fn);
 p.node('sp-modal-nuevo').style.display='flex';
 p.node('sp-nuevo-cli').value=base.cliente;p.node('sp-nuevo-cli-id').value='c';
 p.node('sp-nuevo-desc').value='Falla';p.node('sp-nuevo-evidencia').files=[{name:'foto.png'}];
 p.node('sp-modal-nota').value='Nota nueva';
 p.load(['_clienteCategoriaSede','clienteVinculoOperacion','spSedeExacta','svCapturarContextoOperacion','spGuardarNuevo','spAgregarNota','spCambiarEstado','spQuitarEvidenciaNueva','spCerrarModal','spCargar','fbCargarTickets','_suscribirModuloUnaVez']);
 const i=source.indexOf('function spContextoVigente(');
 if(i>=0)vm.runInContext(source.slice(i,source.indexOf('function spCargar()',i)),c);
 return {b,c,p,opened,emit:event=>(events['sisventas:'+event]||[]).forEach(fn=>fn())};
}
for(const change of ['database','role','view','denied','account'])test('Adjunto pendiente se retira al cambiar '+change,async()=>{
 const {b,c,opened}=await setup(),file=Promise.withResolvers(),read=c.spSubirEvidenciaNueva;
 c.spSubirEvidenciaNueva=()=>file.promise;
 const run=c.spGuardarNuevo();
 if(change==='database')c.fbDB={};
 if(change==='role')c.currentRole='visitante';
 if(change==='account')c.currentUserUid='otro';
 if(change==='view')c._impersonacionOriginal={usuarioFbKey:'otra'};
 if(change==='denied')c.svPuedeLeerDominio=()=>false;
 file.resolve(await read());await run;await new Promise(setImmediate);
 a.equal(b.commands.length,0);a.deepEqual(opened,[]);
});
test('Alta con adjunto y doble gesto guarda un solo reclamo sin cambiar el original',async()=>{
 const {b,c,opened,p}=await setup();
 await Promise.all([c.spGuardarNuevo(),c.spGuardarNuevo()]);
 a.equal(b.commits.length,1,p.messages.join(' '));a.equal(opened.length,1);
 const row=b.get('sisventas/reclamos/'+opened[0]);
 a.equal(row.creadorUid,'u');a.equal(row.evidenciaUrl,base.evidenciaUrl);
 a.equal(row.historial[0].fotoUrl,row.evidenciaUrl);a.deepEqual(b.get('sisventas/reclamos/old'),base);
});
for(const action of ['alta','nota'])test(action+' con acuse perdido se comprueba sin reenviar',async()=>{
 const {b,c,p,opened}=await setup(),send=c.fetch;
 c.fetch=async(...args)=>{const response=await send(...args);if(response.ok&&args[0].endsWith('/escritura'))throw Error('respuesta interrumpida');return response};
 const go=()=>action==='alta'?c.spGuardarNuevo():c.spAgregarNota();
 await go();await new Promise(setImmediate);
 a.equal(b.commits.length,1,p.messages.join(' '));const saved=structuredClone(b.state.sisventas);
 c.fetch=send;
 if(action==='alta'?!opened.length:p.node('sp-modal-nota').value)await go();
 a.deepEqual(b.state.sisventas,saved);a.equal(b.commands.length,1);
 if(action==='alta')a.equal(opened.length,1);else a.equal(p.node('sp-modal-nota').value,'');
});
test('Acuse de otra cuenta no abre evidencia ni cambia el formulario nuevo',async()=>{
 const {b,c,p,opened,emit}=await setup(),send=c.fetch,at=Promise.withResolvers(),release=Promise.withResolvers();
 c.fetch=async(...args)=>{const result=await send(...args);at.resolve();await release.promise;return result;};
 const run=c.spGuardarNuevo();await at.promise;c.currentUserUid='otro';emit('session-ended');
 p.node('sp-nuevo-desc').value='otra cuenta';release.resolve();await run;await new Promise(setImmediate);
 a.equal(b.commits.length,1);a.deepEqual(opened,[]);a.equal(p.node('sp-nuevo-desc').value,'otra cuenta');a.equal(Object.keys(c.SP_DATA).length,0);
});
test('Nota sobre historial de mapa preserva la evidencia, el responsable y las claves',async()=>{
 const {b,c,p}=await setup();
 b.state.sisventas.reclamos.old.historial={0:base.historial[0],4:{texto:'Posterior'}};
 c.SP_DATA.old.historial=structuredClone(b.state.sisventas.reclamos.old.historial);
 await c.spAgregarNota();
 const row=b.get('sisventas/reclamos/old');
 a.equal(row.historial[4].texto,'Posterior');a.equal(row.historial[5].texto,'Nota nueva',p.messages.join(' '));
 a.equal(row.creadorUid,base.creadorUid);a.equal(row.evidenciaUrl,base.evidenciaUrl);
});
for(const action of ['nota','estado'])test('Conflicto de historial anterior a '+action+' conserva el cambio ajeno',async()=>{
 const {b,c}=await setup();
 b.state.sisventas.reclamos.old.historial.push({texto:'Otro operador'});
 const before=structuredClone(b.state.sisventas);
 if(action==='nota')await c.spAgregarNota();else await c.spCambiarEstado('diagnostico');
 a.deepEqual(b.state.sisventas,before);a.equal(b.commits.length,0);
});
for(const event of ['session-ended','session-changed','role-changed','permissions-changed','database-changed'])test('Retiro inmediato de evidencia, nota y tickets '+event,async()=>{
 const {c,p,emit}=await setup(),listeners=[];
 c.fbOnValue=(_,fn)=>{listeners.push(fn);return ()=>{}};
 c.spCargar();c.fbCargarTickets();c._historialTickets=[{cliente:'Viejo'}];
 p.node('sp-modal-historial').innerHTML='Viejo';p.node('sp-modal').style.display='flex';
 emit(event);
 for(const next of listeners)next({val:()=>({old:base})});
 a.equal(c.SP_MODAL_KEY,null);a.deepEqual(Object.keys(c.SP_DATA),[]);a.equal(c._historialTickets,null);
 a.equal(p.node('sp-modal-nota').value,'');a.equal(p.node('sp-modal-historial').innerHTML,'');a.equal(p.node('sp-modal').style.display,'none');
});

const originalFixture=fs.readFileSync(require.resolve('./postventa-original-integrity.test.cjs'),'utf8');
const point=Function('require',originalFixture.slice(0,originalFixture.indexOf("\ntest('"))+';return fixture;')(require);
const actual={conversionId:'segunda',presupuestoFbKey:'b',clienteFbKey:'cliente'};
const link={ventaFbKey:'sale',ventaId:'V-FICTION',ventaConversionId:'segunda',clienteFbKey:'cliente'};
for(const [label,claim,ot] of [
 ['mismo presupuesto con otro número',{...link,ventaId:'V-anterior'}],
 ['misma clave sin prueba de ciclo',{ventaFbKey:'sale'}],
 ['ciclo anterior',{...link,ventaConversionId:'primera'}],
 ['otro cliente',{...link,clienteFbKey:'otro'}],
 ['presupuesto ajeno',{...link,presupuestoFbKey:'otro'}],
 ['otra OT',{...link},{ventaId:'V-anterior'}]
])test('Postventa rechaza '+label,async()=>{
 const f=point(actual),before=structuredClone(f.raw);
 await a.rejects(f.api.begin().sale(claim,ot),/venta vinculada/);
 a.equal(await f.api.open(claim,ot),false);a.equal(f.shown,null);a.deepEqual(f.raw,before);
});
test('Vínculo vigente preserva titular, original y auditoría',async()=>{
 const f=point(actual),before=structuredClone(f.raw);
 await f.api.open(link);a.equal(f.shown.id,'V-FICTION');a.equal(f.shown.responsableUid,'u');
 a.deepEqual(f.raw,before);
});
test('Ver como no lee la venta',async()=>{
 const f=point(actual);f.root._impersonacionOriginal={};
 a.equal(await f.api.open(link),false);a.equal(f.shown,null);a.equal(f.calls.length,0);
});
for(const same of [true,false])test('Retiro del visor compartido sólo para foto de Soporte '+same,async()=>{
 const {c,p,emit}=await setup();
 p.load(['otCerrarFoto']);
 const enlarged=p.node('ot-foto-ampliada'),viewer=p.node('modal-ver-foto-ot'),anchor=p.node('ot-foto-original');
 p.node('sp-modal-evidencia')._spFoto=base.evidenciaUrl;
 viewer.style.display='flex';enlarged.src=same?base.evidenciaUrl:'otra';anchor.href='original';
 enlarged.removeAttribute=k=>delete enlarged[k];anchor.removeAttribute=k=>delete anchor[k];
 p.node('hc-tickets-body').innerHTML='Anterior';
 emit('session-ended');
 a.equal(viewer.style.display,same?'none':'flex');a.equal(enlarged.src,same?undefined:'otra');
 a.equal(anchor.href,same?undefined:'original');a.equal(p.node('hc-tickets-body').innerHTML,'');
});
