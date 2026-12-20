'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {readActiveApp}=require('./helpers/active-app'),{extract}=require('../scripts/lib/active-action-feedback-overlay.cjs');
const overlay=require('../scripts/lib/active-action-feedback-remainder-overlay.cjs'),changes=require('../scripts/lib/active-action-feedback-remainder-patch.json');
// Historical overlay input: the immutable application on which its exact pins were reviewed.
const source=fs.readFileSync(require('node:path').join(__dirname,'../js/app.v3.21.14.js'),'utf8').replace(/\r\n/g,'\n'),patched=overlay.apply(source),active=readActiveApp().source;
// The v3 overlay remains byte-checked below. These v4 actions now guard the
// sending session and preserve the identity of warranties across retries.
// V4 prints the selected record using its database key before the displayed number.
const v4Reviewed={
 // V4 conserva el acuse para el grupo o domicilio elegido en Historial.
 eliminarClienteDesdeHistorial:'e1171080faa13161d3efc7683c2d6aa69d18f5220e2e8163200d8b9d8ac3d590',
 // La limpieza exige la clave técnica, el mismo contexto y una ruta propia.
 firmaLimpiar:'504680bfedddf9cebbc5207f0e258815ee88141bd18ef73757305f78805b6142',
 firmaTecnicoLimpiar:'9532d13583b64651e641dfa92f003e82880c439cfbfaa55adbc894984b076452',
 // V4 invalida el resultado y libera el botón al retirarse el contexto.
 guardarPreferenciasSistema:'ce2af7d55089e616100d9bd12a0d812b8644b316cf454956fbf5786b7f27698c',
 guardarTipoCambio:'8c8cfa779dbcafedd2c7998caa4b93542b17eecdc4658342bed9dee8200b4979',
 // Selección de salida local o de detalle en V4. Ver qa-action-feedback-v4.test.cjs.
 imprimirComprobanteVentaActual:'7a09d3d5540034059765fd9e2960dc713901e9912f4ab253005f0cbe62b11d7e',
 // La respuesta tardía ya no repone el mensaje en otra sesión o carga del canal.
 chatEnviar:'65ef71098ec33408b88fa2e2f7d9278fc5044b668feaad88fbe069eade87f0fc',
 // V4 valida campos y conserva la identidad previa antes de delegar en guardarClienteDesdeModal.
 guardarNuevoGenerico:'3f7c1d3db5c13d573d33f408a6cc8283174f5e483526e010fdd2ab68015d99f0',
 guardarGarantia:'ac6fbf2b94ace3758c1d99b5c9cf8be14cf236bc229ad571af4d8de684ea4dcb'
};
for(const change of changes.filter(change=>!['registrarMovCaja','toggleChecklistFase'].includes(change.name)))test(change.name+' active action retains the reviewed acknowledged operation',()=>{
 const current=extract(active,change.name).text;
 if(v4Reviewed[change.name])assert.equal(require('node:crypto').createHash('sha256').update(current.replace(/\r\n/g,'\n')).digest('hex'),v4Reviewed[change.name]);
 else assert.equal(current,change.after);
});
test('active phase checklist returns the dedicated acknowledged save instead of the retired general OT write',async()=>{const row={fbKey:'fictional',checks:{preparacion:[false,false,false,false,false]}},calls=[],ack=Promise.resolve('confirmed'),context={otActualId:'fictional',otData:[row],CHECKLISTS:{preparacion:Array(5)},normalizarChecklistOT(){},otGuardarChecklistDirecto(...args){calls.push(args);return ack;},fbGuardarOT(){throw Error('General OT write forbidden');}};vm.createContext(context);vm.runInContext(extract(active,'toggleChecklistFase').text,context);assert.equal(context.toggleChecklistFase('preparacion'),ack);assert.equal(await ack,'confirmed');assert.equal(calls.length,1);assert.deepEqual(calls[0],[row,'preparacion',null,true]);});
for(const change of changes)test(change.name+' exact historical action patch preserves existing operations',()=>{
 const actual=extract(patched,change.name).text;assert.equal(actual,change.after);new vm.Script(actual);
 const before=extract(source,change.name).text;if(before===actual)return;
 const canonical=s=>s.replace(/\breturn\s+/g,'').replace(/\s*var _svPromesaAccion;/g,'').replace(/_svPromesaAccion = /g,'').replace(/\s*_svPromesaAccion;(?=\s*}$)/,'').replace(/\breturn\s*;/g,'').replace(/\s+/g,'');
 if(!['guardarTipoCambio','guardarFilaConfig'].includes(change.name))assert.equal(canonical(actual),canonical(before));
 else {assert.equal(actual.slice(0,actual.lastIndexOf('}')).replace('return window.fbSet','window.fbSet').trim(),before.slice(0,before.indexOf(change.name==='guardarTipoCambio'?'  var orig =':'  var icon =')).trim());}
});
test('patches are idempotent and reject unknown edits',()=>{assert.equal(overlay.apply(patched),patched);assert.throws(()=>overlay.apply(source.replace('function cargosGuardar() {','function cargosGuardar() {\n// unreviewed')),/review required/);});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function load(name,extra){const c={console,Date,Promise,notify(){},...extra};c.window=c;vm.createContext(c);vm.runInContext(extract(patched,name).text,c);return c;}
for(const name of ['eliminarClienteDesdeHistorial','eliminarProductoDesdeDetalle','imprimirPresupuestoActual'])test(name+' returns delegated operation with original arguments',()=>{
 const pending=deferred(),args=[];const c=load(name,{clienteActualId:'ficticio',editingProdId:'p',eliminarCliente:x=>{args.push(x);return pending.promise;},eliminarProductoPorId:(...x)=>{args.push(x);return pending.promise;},_pptoRegistroFormularioImpresion:()=>({items:[{qty:1}]}),imprimirPresupuesto:x=>{args.push(x);return pending.promise;}});
 assert.equal(c[name](),pending.promise);assert.equal(args.length,1);if(name==='eliminarProductoDesdeDetalle')assert.equal(args[0][1],true);if(name==='eliminarClienteDesdeHistorial')assert.equal(args[0].dataset.cid,'ficticio');
});
test('checklist stays pending until ACK and preserves rollback/history on failure',async()=>{
 const pending=deferred(),ot={id:'OT-FICTICIA',fbKey:'ot',checks:{preparacion:[false]},audit:[{accion:'original'}]},updates=[];
 const c=load('toggleChecklistFase',{otData:[ot],otActualId:'ot',CHECKLISTS:{preparacion:['a']},_otChecklistGuardando:{},otEstaCerrada:()=>false,normalizarChecklistOT(){},actualizarProgreso(){},renderChecklist(){},fbGuardarOT:o=>{updates.push(o);return pending.promise;},currentUser:'Ficticio'});
 const result=c.toggleChecklistFase('preparacion');assert.equal(typeof result.then,'function');assert.equal(c._otChecklistGuardando['ot:preparacion'],true);c.toggleChecklistFase('preparacion');assert.equal(updates.length,1);pending.reject(Error('ficticio'));await result;assert.deepEqual(ot.checks.preparacion,[false]);assert.equal(ot.audit.length,1);assert.equal(c._otChecklistGuardando['ot:preparacion'],undefined);
});
test('configuration returns actual write instead of a premature saved label',async()=>{
 const pending=deferred(),writes=[],button={innerHTML:'Guardar',disabled:false};const c=load('guardarTipoCambio',{document:{getElementById:()=>({value:'1600'})},fbDB:{},fbRef:(_,p)=>p,fbSet:(...x)=>{writes.push(x);return pending.promise;},actualizarDolarDashboard(){}});
 const result=c.guardarTipoCambio(button);assert.equal(typeof result.then,'function');assert.equal(button.innerHTML,'Guardar');assert.equal(writes[0][0],'sisventas/config/tipoCambio');pending.resolve();await result;assert.equal(writes.length,1);
});
test('wizard module patch returns existing commit and keeps rollback intact',()=>{const file='js/modules/ot-workflow.js',before=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),after=overlay.applyModule(file,before);assert.equal(overlay.applyModule(file,after),after);assert.ok(after.includes('return prom.then('));if(before!==after)assert.equal(after.replace('return prom.then(','prom.then('),before);new vm.Script(after);});
test('Historial V4 delega la sede seleccionada sin sustituirla por la ficha principal',()=>{
 const sent=[],ack=Promise.resolve('ok');
 const c={clienteActualId:'principal',document:{getElementById(id){
  assert.equal(id,'hc-eliminar-cliente');return {_svHistorialVigente:()=>true,dataset:{cid:'sede2'}};
 }},eliminarCliente(el){sent.push(el.dataset.cid);return ack;},revisarBorradoClienteV4:assert.fail};
 c.window=c;
 vm.runInNewContext(extract(active,'eliminarClienteDesdeHistorial').text,c);
 assert.equal(c.eliminarClienteDesdeHistorial(),ack);
 assert.deepEqual(sent,['sede2']);
});
