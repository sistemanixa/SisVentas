'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
function fixture(){
 let finish;const attempts=[],nodes={'sp-nuevo-cli':{value:'Cliente ficticio'},'sp-nuevo-cli-id':{value:'c'},'sp-nuevo-desc':{value:'Falla ficticia'},'sp-nuevo-evidencia':{files:[{name:'fixture.png'}]},'sp-nuevo-guardar':{},'sp-modal-nuevo':{style:{}}};
 const c={clientesData:[{fbKey:'c',nombre:'Cliente ficticio',dir:'Lugar 42'}],clientesUnificadosIndice:{},svPuedeLeerDominio:key=>key==='reclamos',currentUser:'Ficticio',currentUserUid:'u',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},fbAuth:{currentUser:{uid:'u'}},fbDB:{},document:{getElementById:id=>nodes[id]},notify(){},SP_DATA:{},spRenderLista(){},spActualizarMetricas(){},spAbrirModal(){},fbRef:(_db,p)=>p,fbPush:async(p,r)=>{attempts.push({path:p,record:structuredClone(r)});return {key:'c1'};},spSubirEvidenciaNueva:()=>new Promise(r=>finish=r)};c.window=c;
 load(c,['_clienteCategoriaSede','clienteVinculoOperacion','spSedeExacta','svCapturarContextoOperacion','spContextoVigente','spCoincideRegistro','spQuitarEvidenciaNueva','spGuardarNuevo']);
 return {c,attempts,nodes,finish:()=>finish({url:'data:image/png;base64,AA==',path:'',nombre:'fixture.png',tipo:'image/png',bytes:1,metodo:'adjunto_base64'})};
}
test('V4-31 alta real conserva cliente y evidencia sin escribir venta, OT ni cantidades',async()=>{
 const f=fixture(),task=f.c.spGuardarNuevo();assert.equal(f.nodes['sp-nuevo-guardar'].disabled,true);assert.equal(f.attempts.length,0);f.finish();await task;await new Promise(setImmediate);
 assert.equal(f.attempts.length,1);const a=f.attempts[0];assert.equal(a.path,'sisventas/reclamos');assert.equal(a.record.clienteFbKey,'c');assert.equal(a.record.creadorUid,'u');assert.equal(a.record.evidenciaNombre,'fixture.png');assert.equal(a.record.historial[0].fotoUrl,a.record.evidenciaUrl);assert.equal(a.record.estado,'nuevo');
 assert.equal(Object.hasOwn(a.record,'ventaFbKey'),false);assert.equal(Object.hasOwn(a.record,'materiales'),false);
});
test('V4-31 cambio de actor mientras se prepara adjunto impide enviar el reclamo como otra cuenta',async()=>{
 const f=fixture(),task=f.c.spGuardarNuevo();f.c.currentUserUid='other';f.c.fbAuth.currentUser={uid:'other'};f.finish();await task;assert.equal(f.attempts.length,0);assert.equal(f.nodes['sp-nuevo-guardar'].disabled,false);
});
