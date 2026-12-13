'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {functionSource}=require('./helpers/app-functions.cjs');
const Reader=require('../js/core/ot-firebase-read.v1');
function setup({kind,wrong=false,retired=false,denied=false,missingPort=false}){
 const original={fbKey:'ot',id:'OT-1',firmaStoragePath:'old',firmaTecnicoStoragePath:'old-tech'};
 const other={fbKey:'other',id:'OT-2'},reads=[],writes=[],badges=[];
 let actual;
 const app={options:{databaseURL:'https://fixture.invalid/'}};
 const user={uid:'u',getIdTokenResult:async()=>({token:'fixture-token',claims:{}})};
 const c={otData:[original,other],otActualId:'ot',FB_PATHS:{ordenesTrabajo:'sisventas/ordenes_trabajo'},
  fbApp:app,fbDB:{app},fbAuth:{app,currentUser:user},currentUserUid:'u',currentRole:'tecnico',
  SVOTFirebaseRead:missingPort?undefined:Reader,
  fbGet:()=>a.fail('El acuse no se puede confirmar con caché SDK'),
  fetch:async(input,options)=>{
   const url=new URL(input);
   a.equal(url.origin,'https://fixture.invalid');
   a.equal(url.searchParams.get('auth'),'fixture-token');
   a.equal(options.cache,'no-store');
   reads.push(url.pathname.slice(1,-5));
   return denied?Response.json(null,{status:403}):Response.json(actual);
  },
  otPersistirActualizar:async(key,patch)=>{
   writes.push({key,patch});actual=wrong?{...original}:{...original,...patch};
   c.otActualId='other';
   if(retired)c.fbAuth.currentUser={uid:'other'};
   throw Error('Lost network ACK');
  },
  svFechaLocalISO:()=> '2026-12-13',document:{getElementById:()=>({style:{}})},
  notify:()=>badges.push('notice'),firmaAplicarBloqueo:()=>badges.push('locked'),otHuellaDetalle:()=> 'hash'};
 c.window=c;vm.createContext(c);
 vm.runInContext(['firmaPersistirConAcuse','firmaGuardarEnOT','firmaTecnicoGuardarEnOT'].map(functionSource).join('\n'),c);
 const fn=kind==='tecnico'?'firmaTecnicoGuardarEnOT':'firmaGuardarEnOT';
 return {original,other,reads,writes,badges,run:()=>c[fn]('fixture-signature',null,'ot')};
}
for(const kind of ['cliente','tecnico'])test('lost '+kind+' signature ACK checks exact OT once and never repaints another OT',async()=>{
 const f=setup({kind});a.equal(await f.run(),'fixture-signature');
 a.equal(f.writes.length,1);a.equal(f.writes[0].key,'ot');a.deepEqual(f.reads,['sisventas/ordenes_trabajo/ot']);
 a.equal(f.original[kind==='tecnico'?'firmaTecnicoUrl':'firmaClienteUrl'],'fixture-signature');
 a.deepEqual(f.other,{fbKey:'other',id:'OT-2'});a.deepEqual(f.badges,[]);
});
test('mismatched evidence, retired actor or missing or denied fresh transport never acknowledges the write',async()=>{
 for(const options of [{wrong:true},{retired:true},{denied:true},{missingPort:true}]){
  const f=setup({kind:'tecnico',...options});await a.rejects(f.run(),/Lost network/);
  a.equal(f.writes.length,1);a.equal(f.reads.length,options.retired||options.missingPort?0:1);
  a.equal(f.original.firmaTecnicoUrl,undefined);a.deepEqual(f.badges,[]);
 }
});
