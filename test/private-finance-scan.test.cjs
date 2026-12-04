'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto'),Q=require('../js/core/private-finance-import-queue');
const source=fs.readFileSync('js/modules/private-finance-ui.js','utf8');
function fixture(){
 const requests=[],counts={render:0,preview:0,calls:0};
 const context={state:{documents:[],statements:[],cards:[],movements:[]},stage:null,dead:false,scanContext:null,aiController:null,page:'imports',crypto:webcrypto,structuredClone,TextDecoder,Uint8Array,AbortController,btoa:s=>Buffer.from(s,'binary').toString('base64'),document:{getElementById:id=>id==='dialog'?{open:false}:null},render(){counts.render++;},previewRender(){counts.preview++;},toast(){},bridge:{analyzePDF:async()=>{counts.calls++;return new Promise((resolve,reject)=>requests.push({resolve,reject}));}}};
 context.window={};vm.createContext(context);
 vm.runInContext(source.slice(source.indexOf('function pdfCardMatches('),source.indexOf('function readReview(')),context);
 vm.runInContext(source.slice(source.indexOf('function queueChanged('),source.indexOf('async function downloadOriginal(')),context);
 context.importQueue=Q.create({scan:(entry,signal)=>context.readQueuedFile(entry,signal),changed:()=>context.queueChanged()});
 const file=(name='ficticio.pdf')=>({name,size:30,arrayBuffer:async()=>new TextEncoder().encode('%PDF-test '+name+' %%EOF').buffer});
 const result={fields:{total:{value:25000},minimum:{value:2500},due:{value:'2026-10-05'}},movements:[{date:'2026-09-15',concept:'Ejemplo',currency:'ARS',amount:25000,kind:'Consumo'}],warnings:[]};
 return {context,counts,file,result,requests,resolve:(value=result,index=0)=>requests[index].resolve(structuredClone(value)),reject:(error,index=0)=>requests[index].reject(error)};
}
const settle=()=>new Promise(r=>setTimeout(r,15));
test('importación toma próximos del PDF y los transfiere al resumen sin cambiar las fechas actuales',async()=>{
 const f=fixture(),P=require('../js/core/private-finance-pdf');
 f.context.window.SVPrivateFinancePDF={...P,extract:async()=>({cycleEvidence:P.cycleEvidence(['Próximo cierre: 22/10/2026\nPróximo vencimiento: 02/11/2026'],'2026-09-24')})};
 f.result.fields.close={value:'2026-09-24',original:'24/09/2026',page:1};
 const task=f.context.processFiles([f.file()]);await waitFor(()=>f.counts.calls===1);f.resolve();await task;
 const st=f.context.importQueue.entries[0].result.statement;assert.equal(st.nextClose,'2026-10-22');assert.equal(st.nextDue,'2026-11-02');assert.equal(st.close,'2026-09-24');assert.equal(st.due,'2026-10-05');assert.equal(st.extracted.nextClose.page,1);assert.equal(f.context.state.statements.length,0);
});
async function waitFor(predicate){const deadline=Date.now()+3000;while(!predicate()){assert.ok(Date.now()<deadline,'La lectura ficticia no alcanzó el estado esperado');await new Promise(setImmediate);}}
test('tres PDF se leen de a uno, sin guardar, y conservan resultados separados',async()=>{const f=fixture(),task=f.context.processFiles(['a','b','c'].map(n=>f.file(n+'.pdf')));await waitFor(()=>f.counts.calls===1);assert.equal(f.counts.calls,1);assert.deepEqual(f.context.importQueue.entries.map(e=>e.status),['reading','waiting','waiting']);for(let i=0;i<3;i++){f.resolve({...f.result,fields:{total:{value:(i+1)*100}}},i);if(i<2)await waitFor(()=>f.counts.calls===i+2);assert.equal(f.counts.calls,Math.min(i+2,3));}await task;assert.deepEqual(f.context.importQueue.entries.map(e=>e.result.statement.total),[100,200,300]);assert.equal(new Set(f.context.importQueue.entries.map(e=>e.result.statement.id)).size,3);assert.equal(f.counts.preview,0);assert.equal(f.context.stage,null);});
test('abrir el primer resultado no es reemplazado por la lectura de los siguientes',async()=>{const f=fixture(),task=f.context.processFiles([f.file('a.pdf'),f.file('b.pdf')]);await settle();f.resolve();await settle();const first=f.context.importQueue.entries[0].result;f.context.stage=first;f.context.page='statement';f.resolve({...f.result,fields:{total:{value:90000}}},1);await task;assert.equal(f.context.stage,first);assert.equal(first.statement.total,25000);assert.equal(f.context.page,'statement');});
test('otro archivo durante escaneo se agrega a la cola sin reemplazar el actual',async()=>{const f=fixture(),a=f.context.processFiles([f.file('a.pdf')]);await waitFor(()=>f.counts.calls===1);const b=f.context.processFiles([f.file('b.pdf')]);assert.equal(f.context.importQueue.entries.length,2);assert.equal(f.counts.calls,1);f.resolve();await waitFor(()=>f.counts.calls===2);f.resolve(f.result,1);await Promise.all([a,b]);assert.equal(f.context.importQueue.entries.filter(e=>e.status==='ready').length,2);});
test('fallo en un PDF no frena el siguiente y reintentar conserva los otros resultados',async()=>{const f=fixture(),task=f.context.processFiles([f.file('a.pdf'),f.file('b.pdf')]);await settle();f.reject(Error('Proveedor no disponible'));await settle();f.resolve(f.result,1);await task;const second=f.context.importQueue.entries[1].result;assert.equal(f.context.importQueue.entries[0].status,'error');const retry=f.context.importQueue.retry('pdf-1');await settle();f.resolve(f.result,2);await retry;assert.equal(f.context.importQueue.entries[0].status,'ready');assert.equal(f.context.importQueue.entries[1].result,second);});
test('cancelar pendientes conserva listos y descarta respuesta tardía',async()=>{const f=fixture(),task=f.context.processFiles([f.file('a.pdf'),f.file('b.pdf'),f.file('c.pdf')]);await settle();f.resolve();await settle();f.context.cancelScan();await task;assert.deepEqual(f.context.importQueue.entries.map(e=>e.status),['ready','cancelled','cancelled']);f.resolve(f.result,1);await settle();assert.equal(f.context.importQueue.entries[1].result,null);assert.equal(f.counts.calls,2);});
test('cancelar mientras se lee el archivo evita enviar ese PDF',async()=>{const f=fixture();let finish;const task=f.context.processFiles([{...f.file(),arrayBuffer:()=>new Promise(r=>finish=r)}]);await settle();f.context.cancelScan();finish(new TextEncoder().encode('%PDF-test').buffer);await task;assert.equal(f.counts.calls,0);});
test('archivo inválido se marca con error y el próximo PDF sigue leyendo',async()=>{const f=fixture(),task=f.context.processFiles([{...f.file('no.pdf'),arrayBuffer:async()=>new TextEncoder().encode('no es PDF').buffer},f.file('si.pdf')]);await settle();assert.equal(f.context.importQueue.entries[0].status,'error');assert.equal(f.counts.calls,1);f.resolve();await task;assert.equal(f.context.importQueue.entries[1].status,'ready');});
test('mismo PDF con otro nombre se omite durante la tanda y al volver a subirlo',async()=>{
 const f=fixture(),original=f.file(),copy={...original,name:'otro-nombre.pdf'},messages=[];
 f.context.toast=message=>messages.push(message);
 const task=f.context.processFiles([original,copy]);await waitFor(()=>f.counts.calls===1);f.resolve();await task;
 const [entry]=f.context.importQueue.entries;
 await f.context.processFiles([copy]);
 assert.equal(f.counts.calls,1);
 assert.deepEqual(f.context.importQueue.entries,[entry]);
 assert.equal(entry.name,original.name);
 assert.deepEqual(messages,Array(2).fill('PDF omitido porque ya está en la cola.'));
});
test('PDF asociado a un resumen guardado no se analiza ni queda pendiente',async()=>{
 const f=fixture(),bytes=await f.file().arrayBuffer(),hash=Buffer.from(await webcrypto.subtle.digest('SHA-256',bytes)).toString('hex'),messages=[];
 f.context.toast=message=>messages.push(message);
 f.context.state.documents=[{id:'doc',sha256:hash}];
 f.context.state.statements=[{id:'existing',file:'doc',total:12345}];
 await f.context.processFiles([f.file()]);
 assert.equal(f.counts.calls,0);
 assert.equal(f.context.importQueue.entries.length,0);
 assert.equal(f.context.state.statements[0].id,'existing');
 assert.deepEqual(messages,['PDF omitido porque ya está guardado.']);
});
test('relectura reclasifica débito con evidencia sin duplicar el consumo anterior',async()=>{const f=fixture(),P=require('../js/core/private-finance-pdf'),m={...f.result.movements[0],page:1};f.result.movements=[m];f.context.window.SVPrivateFinancePDF={extract:async()=>({automaticDebits:[{date:m.date,description:m.concept,amount:m.amount,page:1}]}),classifyAutomaticDebits:P.classifyAutomaticDebits};f.context.stage={statement:{id:'s'},newFile:{bytes:new Uint8Array([1]).buffer},movements:[{...m,id:'original',ref:'vinculo'}]};const task=f.context.analyzeStagePDF();await settle();f.resolve();await task;assert.equal(f.context.stage.movements.length,1);assert.equal(f.context.stage.movements[0].kind,'Débito a confirmar');assert.equal(f.context.stage.movements[0].id,'original');assert.equal(f.context.stage.movements[0].ref,'vinculo');});
test('PDF reconoce banco y marca sin guardar la tarjeta',async()=>{const f=fixture();f.context.state.cards=[{id:'master',bank:'Banco Ejemplo',brand:'Master'}];f.result.fields.bank={value:'Ejemplo'};f.result.fields.brand={value:'Mastercard Gold'};const task=f.context.processFiles([f.file()]);await settle();f.resolve();await task;assert.equal(f.context.importQueue.entries[0].result.statement.card,'master');assert.equal(f.context.state.cards.length,1);});
test('relectura sin guardar reemplaza errores previos del lector sin acumular cargos; conserva manuales y revisados',async()=>{for(const reviewed of [false,true]){const f=fixture();f.context.stage={saved:reviewed,statement:{id:'reread',reviewed},newFile:{bytes:new Uint8Array([1]).buffer},movements:[{...f.result.movements[0],id:'old',origin:'PDF',amount:999},{...f.result.movements[0],id:'manual',origin:'Manual',amount:7}]};const task=f.context.analyzeStagePDF();await settle();f.resolve();await task;assert.equal(f.context.stage.movements.length,reviewed?3:2);assert.ok(f.context.stage.movements.some(m=>m.id==='manual'));assert.equal(f.context.stage.movements.some(m=>m.id==='old'),reviewed);}});
test('cerrar el espacio privado cancela toda la tanda y libera archivos',async()=>{const f=fixture(),task=f.context.processFiles([f.file('a'),f.file('b')]);await settle();f.context.dead=true;f.context.importQueue.destroy();await task;f.resolve();await settle();assert.equal(f.context.importQueue.entries.length,0);assert.equal(f.counts.calls,1);});
