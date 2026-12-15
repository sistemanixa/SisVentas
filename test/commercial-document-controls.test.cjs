'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('vm'),fs=require('fs');
const source=fs.readFileSync('js/modules/commercial-document-controls.js','utf8');
function fixture(base,choice=false){let called=0,asked=0;const input={value:base?.fecha||'2026-10-01'},c={window:null,document:{getElementById:()=>input},currentUserUid:'a',currentUser:'Persona a',_ventaEditandoOriginal:base,_pptoEditorBase:base,svFechaLocalISO:()=>'2026-10-16',svConfirm:async()=>{asked++;return choice;},actualizarValoresVenta:()=>called++,actualizarValoresPpto:()=>called++,SVCommercialOwnership:{clean:r=>Object.fromEntries(Object.entries(r).filter(([k])=>!k.startsWith('_sv')))}};c.window=c;vm.runInNewContext(source,c);return {root:c,api:c.SVCommercialDocument,input,called:()=>called,asked:()=>asked};}
test('guardar sin cambio de fecha conserva autor, fecha, instante original y responsable',()=>{const {api}=fixture();const base={creadaPor:'Original',usuario:'Original',creadorOriginalUid:'a',creadorOriginalNombre:'Original',responsableUid:'b',fecha:'01/01/2020',ts:10,creadoEn:10};const saved=api.preserve({creadaPor:'Editor',usuario:'Editor',fecha:'2026-10-16',ts:999,responsableUid:'a',total:120,_svOwnerUid:'a'},base);for(const [key,value]of Object.entries(base))assert.equal(saved[key],value);assert.equal(saved.total,120);assert.equal(saved._svOwnerUid,undefined);});
for(const type of ['venta','presupuesto'])for(const update of [true,false])test(type+': fecha manual '+(update?'reutiliza actualización del catálogo':'conserva importes')+' y deja auditoría',async()=>{const {api,input,called,asked}=fixture({fecha:'2026-10-01',fbKey:'one'},update);input.value='2026-10-02';const choice=await api.dateChoice(type),record={fecha:'2026-10-01',audit:[{accion:'Original'}]};api.auditDate(record,choice);assert.equal(called(),update?1:0);assert.equal(asked(),1);assert.equal(record.fecha,'2026-10-02');assert.equal(record.fechaCambioManual.anteriorValor,'2026-10-01');assert.equal(record.audit.length,2);await api.dateChoice(type);assert.equal(asked(),1);assert.equal(called(),update?1:0);});
test('sin cambio manual no pregunta ni actualiza productos',async()=>{const {api,asked,called}=fixture({fecha:'2026-10-01'});const choice=await api.dateChoice('presupuesto');assert.equal(choice.event,undefined);assert.equal(asked(),0);assert.equal(called(),0);});
test('la vinculación histórica y la edición conservan ambas entradas de auditoría',()=>{const {api}=fixture(),initial={accion:'Creado'},link={accion:'Vinculación de identidad'},edit={accion:'Editado'};const saved=api.preserve({audit:[initial,edit]}, {audit:[initial,link],fecha:'2026-10-01'});assert.deepEqual(JSON.parse(JSON.stringify(saved.audit)),[initial,link,edit]);});
test('adaptador permite fecha manual documentada, nunca cambios de autor o instante',async()=>{let saved;const adapter=require('../js/v3/firebase-record-adapter').create({fbDB:{},fbRef:(_,p)=>p,fbUpdate:async(p,data)=>saved=data});await adapter.update('ventas','one',{fecha:'2026-10-02',fechaOrden:'2026-10-02',fechaCambioManual:{nueva:'2026-10-02'},creadaPor:'Editor',ts:99});assert.equal(saved.fecha,'2026-10-02');assert.equal(saved.creadaPor,undefined);assert.equal(saved.ts,undefined);});
test('cancelar libera scroll inmediatamente aunque el navegador difiera el evento close',async()=>{const nodes=[],body={style:{overflow:'auto'},append(){}};const c={window:null,currentRole:'admin',ventasList:[{fbKey:'one'}],Option:function(text,value){return {text,value};},document:{body,createElement:tag=>{const node={tag,style:{},isConnected:true,append(){},setAttribute(){},addEventListener(){},showModal(){},close(){},focus(){},remove(){this.isConnected=false;}};nodes.push(node);return node;}},SVCommercialOwnership:{author:()=>'Autor original',options:async()=>[]}};c.window=c;vm.runInNewContext(source,c);await c.SVCommercialDocument.assignDialog('venta','one');assert.equal(body.style.overflow,'hidden');nodes.find(n=>n.textContent==='Cancelar').onclick();assert.equal(body.style.overflow,'auto');assert.equal(nodes.find(n=>n.tag==='dialog').isConnected,false);});

for(const changed of [null,'fecha','sesión','documento']){
 test('confirmación simultánea de fecha '+(changed||'vigente'),async()=>{
  const {root,api,input,called}=fixture({fecha:'2026-10-01',fbKey:'one'});
  input.value='2026-10-02';
  let release,asked=0;
  root.svConfirm=()=>{asked++;return new Promise(resolve=>{release=resolve;});};
  const first=api.dateChoice('venta'),second=api.dateChoice('venta');
  await Promise.resolve();
  assert.equal(asked,1);
  if(changed==='fecha')input.value='2026-10-03';
  if(changed==='sesión')root._svOperacionesSesionEpoch=1;
  if(changed==='documento')root._ventaEditandoOriginal={...root._ventaEditandoOriginal};
  release(true);
  const results=await Promise.all([first,second]);
  if(changed){assert.deepEqual(results,[null,null]);assert.equal(called(),0);}
  else{assert.equal(results[0],results[1]);assert.equal(called(),1);}
 });
}
