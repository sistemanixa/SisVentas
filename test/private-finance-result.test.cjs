'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),{webcrypto}=require('node:crypto');
const {M,seed,run}=require('./helpers/private-finance-fixtures.cjs');
const source=fs.readFileSync('js/modules/private-finance-ui.js','utf8');
function fixture({failSave=false,newCard=false}={}){
 const calls=[],errors=[],state=seed(),s={id:'pdf-result',card:newCard?'__new_card__':'card-a',period:'2026-09',close:'2026-09-15',due:'2026-10-05',previous:0,total:25000,usd:0,minimum:2500,minimumCurrency:'ARS',tem:6.123,source:'PDF + revisión manual',extracted:{tem:{value:6.123,original:'TEM 6,123%',page:1,origin:'PDF · IA'},period:{value:'2026-09',original:'Explicación técnica que no pertenece a la interfaz',page:1,origin:'PDF · IA'}}};
 const context={M,state,stage:{statement:s,newFile:{name:'ficticio.pdf',bytes:new Uint8Array([37,80,68,70]).buffer},movements:[{id:'movement-result',date:'2026-09-15',concept:'Compra ficticia',amount:25000,currency:'ARS',kind:'Consumo',current:null,total:null,page:1}],warnings:['Observación técnica privada'],...(newCard?{proposedCard:{bank:'Banco nuevo',brand:'Mastercard'}}:{})},saving:false,aiController:null,dead:false,uploadQueue:[],page:'statement',crypto:webcrypto,structuredClone,sum:xs=>xs.reduce((a,b)=>a+b,0),card:id=>context.state.cards.find(c=>c.id===id),money:(n,c='ARS')=>c+' '+n,date:s=>s||'Sin fecha',month:s=>s,esc:s=>String(s??''),head:(title,sub,buttons)=>`<h1>${title}</h1><p>${sub}</p>${buttons}`,button:(label,action)=>`<button data-action="${action}">${label}</button>`,tag:s=>`<span>${s}</span>`,panel:(title,body)=>`<section><h2>${title}</h2>${body}</section>`,notice:s=>`<aside>${s}</aside>`,select:()=>'<select></select>',cardOptions:()=>'',options:(pairs,selected)=>pairs.map(([v,t])=>'<option value='+JSON.stringify(v)+(v===selected?' selected':'')+'>'+t+'</option>').join(''),base64:bytes=>Buffer.from(bytes).toString('base64'),document:{querySelector:()=>null},render(){},toast(){},showError:e=>errors.push(e),previewRender(){},async mutate(type,data){calls.push(type);if(type==='statement-save'&&failSave){failSave=false;throw Error('Network error');}context.state=run(context.state,type,data);},bridge:{async request(path){assert.equal(path,'/documentos');calls.push('upload');const id='a'.repeat(64);context.state.documents.push({id,name:'ficticio.pdf',size:4});return {state:context.state,document:{id}};}}};
 vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function resultChecks('),source.indexOf('function renderScan(){')),context);return {context,calls,errors};
}
test('resultado muestra lectura sin campos editables por defecto y corrección separada, preservando tasas internas',()=>{const f=fixture(),html=f.context.statementPage();assert.match(html,/Compra ficticia/);assert.match(html,/Vencimiento/);assert.doesNotMatch(html,/<input|<textarea|<select|Observación técnica|Explicación técnica|6\.123/);assert.match(html,/<details><summary>Corregir lectura<\/summary>/);assert.equal(f.context.stage.statement.tem,6.123);assert.equal(f.context.stage.statement.extracted.tem.value,6.123);});
test('corregir año de resumen guardado conserva movimiento, importe y original sin volver a subir o leer PDF',async()=>{
 const f=fixture(),s=f.context.stage.statement;f.context.window={SVPrivateFinancePDF:{calendar:r=>require('../js/core/private-finance-pdf').calendar(r,'2026-10-20')}};
 s.period='2024-09';s.close='2024-09-15';s.due='2024-10-05';s.extracted.close={value:s.close,original:'15 de septiembre',page:1};s.extracted.period={value:s.period,original:'Septiembre',page:1};f.context.stage.movements[0].date='2024-09-15';
 await f.context.saveResult();const id=f.context.stage.movements[0].id,file=f.context.stage.statement.file;assert.match(f.context.statementPage(),/Corregir año a 2026/);assert.equal(f.calls.length,2);
 await f.context.correctSavedCalendar();assert.deepEqual(f.errors,[]);assert.equal(f.context.stage.saved,true);assert.equal(f.context.stage.statement.period,'2026-09');assert.equal(f.context.stage.statement.file,file);assert.equal(f.context.stage.movements[0].id,id);assert.equal(f.context.stage.movements[0].date,'2026-09-15');assert.equal(f.context.stage.movements[0].amount,25000);assert.deepEqual(f.calls,['upload','statement-save','statement-save']);
});
test('guardar el resultado usa datos originales y conserva los metadatos de análisis',async()=>{const f=fixture({newCard:true});await f.context.saveResult();assert.deepEqual(f.errors,[]);assert.deepEqual(f.calls,['card-save','upload','statement-save']);const s=f.context.state.statements.find(s=>s.id==='pdf-result');assert.equal(s.total,25000);assert.equal(s.tem,6.123);assert.equal(s.extracted.tem.value,6.123);assert.equal(f.context.stage.saved,true);await f.context.saveResult();assert.equal(f.calls.length,3);});
test('reintentar un guardado fallido no vuelve a crear tarjeta ni subir el PDF',async()=>{const f=fixture({newCard:true,failSave:true});await f.context.saveResult();assert.equal(f.errors.length,1);assert.equal(f.context.saving,false);await f.context.saveResult();assert.equal(f.context.stage.saved,true);assert.deepEqual(f.calls,['card-save','upload','statement-save','statement-save']);});
test('tarjeta reconocida durante la revisión se reutiliza al guardar sin duplicarla',async()=>{const f=fixture({newCard:true});f.context.state=run(f.context.state,'card-save',{id:'known-master',bank:'Banco nuevo',brand:'Master',color:'#abcdef',status:'Activa',policy:'Sin nuevos consumos'});await f.context.saveResult();assert.deepEqual(f.errors,[]);assert.deepEqual(f.calls,['upload','statement-save']);assert.equal(f.context.stage.statement.card,'known-master');assert.equal(f.context.state.cards.length,2);});
test('dos resultados pendientes del mismo banco y marca crean una sola tarjeta al guardar',async()=>{const f=fixture({newCard:true}),second=structuredClone(f.context.stage);second.statement.id='second-result';second.statement.period='2026-10';second.statement.close='2026-10-15';second.statement.due='2026-11-05';second.movements[0].date='2026-10-15';second.movements[0].id='second-movement';second.proposedCard.brand='Master';await f.context.saveResult();const cardId=f.context.stage.statement.card;f.context.stage=second;await f.context.saveResult();assert.deepEqual(f.errors,[]);assert.equal(f.calls.filter(x=>x==='card-save').length,1);assert.equal(f.context.stage.statement.card,cardId);assert.equal(f.context.state.cards.length,2);assert.equal(f.context.state.statements.filter(s=>s.card===cardId).length,2);});
test('una lectura con faltantes o importes que no cierran no produce escrituras',async()=>{for(const mutate of [s=>s.total=null,s=>s.total++,s=>s.due='']){const f=fixture();mutate(f.context.stage.statement);assert.equal(f.context.resultChecks(f.context.stage).blocked,true);await f.context.saveResult();assert.deepEqual(f.calls,[]);}});
test('continuidad ambigua bloquea antes de subir PDF; elegir fichas conserva seguro y avanza cuota',async()=>{
 const f=fixture(),c=f.context;
 c.state=run(c.state,'statement-save',{...c.stage.statement,id:'prior-month',card:'card-a',total:7000,usd:0,reviewed:true,movements:[{id:'prior-policy',date:'2026-09-01',concept:'SEGURO FICTICIO',ref:'POLIZA-1',amount:5000,currency:'ARS',kind:'Seguro'},{id:'prior-quota',date:'2026-09-01',concept:'COMPRA FICTICIA',ref:'COMPRA-1',amount:2000,currency:'ARS',kind:'Cuota',current:1,total:3}]});
 c.stage.statement={...c.stage.statement,period:'2026-10',close:'2026-10-15',due:'2026-11-05',total:7000,usd:0};
 c.stage.movements=[{id:'new-policy',date:'2026-10-01',concept:'SEGURO FICTICIO',amount:5000,currency:'ARS',kind:'Débito a confirmar'},{id:'new-quota',date:'2026-09-01',concept:'COMPRA FICTICIA',amount:2000,currency:'ARS',kind:'Cuota',current:2,total:3}];
 // La semilla tiene octubre; quitar sólo ese registro ficticio vacío del caso.
 c.state.statements=c.state.statements.filter(s=>s.id!=='statement-a');
 assert.equal(c.resultChecks(c.stage).monthly,true);assert.match(c.statementPage(),/Continuidad entre meses/);
 await c.saveResult();assert.deepEqual(f.calls,[]);
 c.stage.movements[0].insuranceId=c.state.insurances[0].id;c.stage.movements[1].installmentId=c.state.installments[0].id;
 assert.equal(c.resultChecks(c.stage).blocked,false);await c.saveResult();assert.deepEqual(f.errors,[]);assert.deepEqual(f.calls,['upload','statement-save']);assert.equal(c.state.insurances.length,1);assert.equal(c.state.installments.length,1);assert.equal(c.state.installments[0].current,2);
});
test('consumos incluyen débitos y seguros y restan devoluciones, sin sumar impuestos, intereses ni pagos',()=>{const f=fixture();for(const [kind,amount,currency]of [['Débito a confirmar',1200,'ARS'],['Seguro',800,'ARS'],['Consumo',-300,'ARS'],['Consumo',1000,'USD'],['Débito a confirmar',300,'USD'],['Interés',500,'ARS'],['Impuesto',400,'ARS'],['Pago del período anterior',-2000,'ARS'],['Conversión',1000,'ARS']])f.context.stage.movements.push({kind,amount,currency,concept:'Ejemplo',date:'2026-09-15'});const before=JSON.stringify(f.context.stage),html=f.context.statementPage();assert.match(html,/Consumos: <b>ARS 26700 \+ USD 1300<\/b>/);assert.equal(JSON.stringify(f.context.stage),before);});

test('validación monetaria usa centavos sin rechazar un saldo correcto ni ocultar un centavo real',()=>{
 const f=fixture(),target=f.context.stage;target.statement.previous=0.1;target.statement.total=0.3;target.movements[0].amount=0.2;
 assert.equal(f.context.resultChecks(target).blocked,false);target.statement.total=0.31;assert.equal(f.context.resultChecks(target).blocked,true);assert.match(f.context.resultBlockReason(target),/saldo no coincide/);
});
test('validación del resultado también bloquea una diferencia en dólares sin pesificarlos',()=>{const f=fixture(),target=f.context.stage;target.statement.extracted.previousUSD={value:100};target.statement.usd=125;target.movements.push({currency:'USD',amount:25});assert.equal(f.context.resultChecks(target).blocked,false);target.statement.usd=126;assert.equal(f.context.resultChecks(target).blocked,true);});
test('guarda un archivo listo mientras otro sigue leyendo sin modificar ese segundo resultado',async()=>{
 const f=fixture(),target=f.context.stage,reading={id:'two',status:'reading',result:{statement:{id:'other'}}};f.context.importQueue={entries:[{id:'one',status:'ready',result:target},reading]};f.context.page='imports';await f.context.saveQueuedResult('one');
 assert.equal(target.saved,true);assert.equal(reading.status,'reading');assert.equal(reading.result.statement.id,'other');assert.equal(f.context.page,'imports');assert.equal(f.context.saving,false);assert.deepEqual(f.calls,['upload','statement-save']);
});
test('fallo al guardar desde cola conserva lectura, muestra motivo y permite reintentar sin repetir el PDF',async()=>{
 const f=fixture({failSave:true}),target=f.context.stage;f.context.importQueue={entries:[{id:'one',status:'ready',result:target}]};f.context.page='imports';await f.context.saveQueuedResult('one');assert.equal(target.saved,undefined);assert.equal(target.saveError,'Network error');assert.ok(target.newFile.bytes);assert.equal(f.context.saving,false);
 await f.context.saveQueuedResult('one');assert.equal(target.saved,true);assert.equal(target.saveError,undefined);assert.deepEqual(f.calls,['upload','statement-save','statement-save']);
});
test('cola ofrece Guardar para listo válido y Revisar con motivo si falta reconocer un campo',()=>{
 const f=fixture(),good=f.context.stage,bad=structuredClone(good);bad.statement.id='incomplete';bad.statement.due='';f.context.icon=()=>'';f.context.importQueue={entries:[{id:'one',name:'uno.pdf',status:'ready',result:good},{id:'two',name:'dos.pdf',status:'ready',result:bad}]};
 vm.runInContext(source.slice(source.indexOf('function queuePanel(){'),source.indexOf('function queueChanged(){')),f.context);const html=f.context.queuePanel();assert.equal((html.match(/data-action="queue-save"/g)||[]).length,1);assert.match(html,/>Guardar<\/button>/);assert.match(html,/>Revisar<\/button>/);assert.match(html,/Falta reconocer vencimiento/);
});
test('previsualizar no persiste y reintentar tras perder el acuse de tarjeta conserva ambas identidades',async()=>{
 const {actor,memoryDB,now}=require('./helpers/private-finance-fixtures.cjs');
 const db=memoryDB(),api=require('../cotizador/private-finance').createPrivateFinance({db,ownerUid:actor.uid,enabled:true,now:()=>now});
 const {context:c,errors}=fixture({newCard:true});
 delete c.stage.newFile;
 c.state=(await api.get(actor)).state;
 c.pendingCommand=null;c.baseUpdated=false;
 const sent=[];
 c.bridge.request=async(path,cmd)=>{
  assert.equal(path,'/guardar');
  sent.push(structuredClone(cmd));
  const result=await api.save(actor,cmd);
  if(sent.length===1)throw Error('Acuse perdido');
  return result;
 };
 vm.runInContext(source.slice(source.indexOf('async function mutate('),source.indexOf('function currentMonthStatements(')),c);
 const before=structuredClone(db.root);
 c.statementPage();
 assert.deepEqual(db.root,before);assert.equal(sent.length,0);
 await c.saveResult();
 assert.equal(errors[0]?.message,'Acuse perdido');
 assert.equal((await api.get(actor)).state.cards.length,1);
 await c.saveResult();
 assert.deepEqual(sent[1],sent[0]);
 assert.equal(sent.length,3);
 const state=(await api.get(actor)).state;
 assert.equal(state.cards.length,1);assert.equal(state.statements.length,1);
 assert.equal(state.statements[0].card,state.cards[0].id);
 assert.equal(state.revision,2);
});
test('saldo por moneda con precisión inválida bloquea el envío sin redondear',async()=>{
 const {context:c,calls}=fixture();
 c.stage.statement.extracted.previousUSD={value:0};
 c.stage.statement.usd=1;
 c.stage.movements.push({currency:'USD',amount:1.001});
 assert.equal(c.resultChecks(c.stage).blocked,true);
 await c.saveResult();
 assert.deepEqual(calls,[]);
});
