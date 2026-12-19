'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {readActiveApp}=require('./helpers/active-app');
const overlay=require('../scripts/lib/active-action-feedback-overlay.cjs');
const changes=require('../scripts/lib/active-action-feedback-patch.json');
// V4 controla también el contexto entre la lectura y la escritura.
const reviewed={
 // Períodos completos con fechas válidas y días enteros.
 guardarPeriodoVac:'53299b7933f6a5392dff476e403b1fee7f08d4fbff1e2176ad9ac4ae5a3794ec',
 guardarKit:'57fdcfbe1da9213bacd09551e431a79c9f56a8a5ea601af9620259497a2a356b',
 // Actualización parcial sin aviso al cambiar de sesión en V4. Ver qa-action-feedback-v4.test.cjs.
 guardarDatosEmpresa:'0169482888a456608f9ec1642ed9c6f3d9d4c7d3e8375d55408fcfb08117a0f8',
 guardarAlicuotaIVA:'4d4206619f6aad61a32ca9cbe52c8b0651b1284bba3289723609bb1660641975',
 guardarImpuestosGenerales:'72cb8b86bee0de64775805058cd0661ead587f057b7fe2b5a4c9dd060f3f70d0',
 svGuardarImpuestosConfig:'96016693459547d76e656672fd84b020997fdc07d0f1ee4089508b8fdb5da26d',
};
const original=readActiveApp().source;
const digest=text=>require('node:crypto').createHash('sha256').update(text.replace(/\r\n/g,'\n')).digest('hex');
const already=changes.every(({name,after})=>{const actual=overlay.extract(original,name).text;return reviewed[name]?digest(actual)===reviewed[name]:actual===after;});
const patched=already?original:overlay.apply(original);
test('V4 verifica también el guardado compartido de impuestos',()=>assert.equal(digest(overlay.extract(original,'svGuardarImpuestosConfig').text),reviewed.svGuardarImpuestosConfig));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
for(const name of overlay.names)test(name+' patch is scoped and compiles',()=>{
 const before=overlay.extract(original,name).text,after=overlay.extract(patched,name).text;
 new vm.Script(after);const expected=require('../scripts/lib/active-action-feedback-patch.json').find(c=>c.name===name);if(reviewed[name])assert.equal(digest(after),reviewed[name]);else assert.equal(after,expected.after);if(before===after)return;
 if(!['spAgregarNota','guardarDatosEmpresa'].includes(name))assert.equal(after.replace(/return (window\.fb(?:Get|Set|Push|Update)\(|operacion\.then|op\.then)/g,'$1'),before);
});
test('unknown source fails closed',()=>assert.throws(()=>overlay.apply(original.replace('function guardarKit() {','function guardarKit() {\n// changed')),/review required/));
for(const name of ['guardarAlicuotaIVA','guardarImpuestosGenerales'])test(name+' awaits GET and SET and preserves prior fields',async()=>{
 const get=deferred(),set=deferred(),writes=[],notes=[];
 const context={document:{getElementById:()=>({value:'21'})},notify:x=>notes.push(x),fbDB:{},fbRef:(_,p)=>p,fbGet:()=>get.promise,fbSet:(p,v)=>{writes.push({p,v});return set.promise;}};context.window=context;context.currentUserUid='admin';context.tienePermiso=k=>k==='configuracion.editar';
 require('./helpers/app-functions.cjs').load(context,['svCapturarContextoOperacion','svVigenciaLecturaConfig','svGuardarImpuestosConfig',name]);
 const result=context[name]('imp-iva-general','ivaGeneral');let done=false;result.then(()=>done=true);get.resolve({val:()=>({historical:'keep'})});await new Promise(setImmediate);assert.equal(done,false);assert.equal(writes[0].v.historical,'keep');set.resolve();await result;assert.equal(done,true);assert.equal(notes.length,1);
});
for(const helper of [false,true])test('support note dedupes and preserves draft/history; helper='+helper,async()=>{
 const wait=deferred(),writes=[],calls=[];const inp={value:'Prueba ficticia',parentElement:{querySelector:()=>({})}};
 const context={document:{getElementById:()=>inp},SP_MODAL_KEY:'claim',svPuedeLeerDominio:d=>d==='reclamos',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},crypto:require('node:crypto').webcrypto,SP_DATA:{claim:{fbKey:'claim',historial:[{texto:'original'}]}},currentUser:'Ficticio',notify:()=>{},fbDB:{},fbRef:(_,p)=>p,fbRunTransaction:async(p,change)=>{const v=change({historial:[{texto:'original'}]});writes.push({p,v});await wait.promise;return {committed:true,snapshot:{val:()=>v}};}};context.window=context;
 if(helper)context.SisVentas={carga:{ejecutarAccion:(opts,task)=>{calls.push(opts);return task();}}};vm.createContext(context);require('./helpers/app-functions.cjs').load(context,['svCapturarContextoOperacion','spContextoVigente','spCoincideRegistro','spHistorialConNota','spConfirmarCambio']);vm.runInContext(overlay.extract(patched,'spAgregarNota').text,context);
 const a=context.spAgregarNota(),b=context.spAgregarNota();assert.equal(a,b);await new Promise(setImmediate);assert.equal(writes.length,1);assert.equal(writes[0].v.historial.length,2);assert.equal(context.SP_DATA.claim.historial.length,1);inp.value='Nuevo borrador';context.SP_MODAL_KEY='another';wait.resolve();await a;assert.equal(inp.value,'Nuevo borrador');assert.equal(inp._svSupportNotePending,undefined);if(helper)assert.equal(calls[0].clave,'support-note:claim');
});
for(const file of ['catalog-promotions-config.js','paraguay-budget-margin.js'])test(file+' shared helper and fallback lock until ACK',async()=>{
 const source=fs.readFileSync('js/modules/'+file,'utf8');const helperSource=source.slice(source.indexOf('function saveAction('),source.indexOf('\n}',source.indexOf('function saveAction('))+2);
 const context={window:{}};vm.createContext(context);vm.runInContext(helperSource,context);
 const wait=deferred(),attrs={},button={textContent:'Guardar',disabled:false,setAttribute:(k,v)=>attrs[k]=v,removeAttribute:k=>delete attrs[k]};let count=0;
 const a=context.saveAction(button,'key',()=>{count++;return wait.promise;}),b=context.saveAction(button,'key',()=>{count++;});assert.equal(a,b);assert.equal(button.disabled,true);assert.equal(button.textContent,'Guardando…');await new Promise(setImmediate);assert.equal(count,1);wait.reject(new Error('ficticio'));await assert.rejects(a);assert.equal(button.disabled,false);assert.equal(button.textContent,'Guardar');assert.equal(attrs['aria-busy'],undefined);
});
