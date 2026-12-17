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
 vm.runInContext(['svCapturarContextoOperacion','firmaArchivoVigente','firmaOTPorClave','firmaArchivoPropio','firmaPersistirConAcuse','firmaGuardarEnOT','firmaTecnicoGuardarEnOT'].map(functionSource).join('\n'),c);
 const fn=kind==='tecnico'?'firmaTecnicoGuardarEnOT':'firmaGuardarEnOT';
 return {c,original,other,reads,writes,badges,run:()=>c[fn]('fixture-signature',null,'ot')};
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
for(const kind of ['cliente','tecnico']){
 test('V4-08 '+kind+' el número de otra OT no sustituye la clave al enviar y no reactiva su ficha',async()=>{
  const f=setup({kind});f.other.id='ot';f.original.id='other';f.c.otData.reverse();
  await f.run();a.equal(f.writes[0].key,'ot');a.deepEqual(f.badges,[]);
  a.equal(f.other.firmada,undefined);a.equal(f.other.firmadaTecnico,undefined);
 });
 test('V4-08 '+kind+' no confirma evidencia de otra identidad aunque coincida la firma',async()=>{
  for(const field of ['fbKey','id']){
   const f=setup({kind}),read=f.c.fetch;
   f.c.fetch=async(...args)=>Response.json({...await (await read(...args)).json(),[field]:'ajena'});
   await a.rejects(f.run(),/Lost network/);a.equal(f.writes.length,1);a.deepEqual(f.badges,[]);
  }
 });
 test('V4-08 '+kind+' conserva archivo y no borra adjunto ajeno',async()=>{
  const archived=setup({kind});archived.original.eliminado=true;await a.rejects(archived.run());a.equal(archived.writes.length,0);
  const f=setup({kind}),removed=[];
  Object.assign(f.c,{fbStorage:{},fbStorageRef:(_,key)=>key,fbDeleteObject:async key=>removed.push(key)});
  f.original.firmaStoragePath=f.original.firmaTecnicoStoragePath='sisventas/ots/otra/firma/123.png';
  await f.run();a.deepEqual(removed,[]);
 });
}
for(const kind of ['cliente','tecnico'])for(const change of ['ninguno','sesion','firma','ficha','archivo','base']){
 test('V4-08 Storage '+kind+' al completar con cambio de '+change,async()=>{
  const {c,original,writes}=setup({kind}),tech=kind==='tecnico',campo=tech?'firmaTecnicoUrl':'firmaClienteUrl';
  const guardar=tech?'firmaTecnicoAutoguardar':'firmaAutoguardar';
  const upload=Promise.withResolvers(),url='https://fixture.invalid/firma.png';
  Object.assign(c,{_firmaTiene:true,_firmaGuardando:false,_firmaTecnicoTiene:true,_firmaTecnicoGuardando:false,
   atob,Blob,firmaDataUrlCompacta:()=> 'data:image/png;base64,YQ==',fbStorage:{},fbStorageRef:(_,path)=>path,
   fbUploadBytes:async ref=>({ref}),fbGetDownloadURL:()=>upload.promise,
   otPersistirActualizar:async(key,patch)=>writes.push({key,patch})});
  vm.runInContext(functionSource(guardar),c);
  a.equal(await c[guardar](),true);a.equal(writes.length,1);
  if(change==='sesion')c._svOperacionesSesionEpoch=1;
  if(change==='ficha')c.otData[0]={...original};
  if(change==='firma')original[campo]='otra';
  if(change==='archivo')original.eliminado=true;
  if(change==='base')c.fbDB={app:c.fbApp};
  upload.resolve(url);
  await new Promise(setImmediate);
  a.equal(writes.length,change==='ninguno'?2:1);
  a.equal(original[campo],change==='ninguno'?url:change==='firma'?'otra':'data:image/png;base64,YQ==');
 });
}
for(const tech of [false,true])for(const change of ['propia','sesion','reemplazo','ajena','archivada']){
 test('V4-08 limpieza '+(tech?'técnico':'cliente')+' '+change,async()=>{
  const {c,original,writes}=setup({}),files=[];
  const fn=tech?'firmaTecnicoLimpiar':'firmaLimpiar',campo=tech?'firmaTecnicoUrl':'firmaClienteUrl';
  const path=tech?'firmaTecnicoStoragePath':'firmaStoragePath';
  original[campo]='anterior';
  original[path]='sisventas/ots/'+(change==='ajena'?'otra':'ot')+'/'+(tech?'firma-tecnico':'firma')+'/123.png';
  if(change==='archivada')original.eliminado=true;
  Object.assign(c,{_firmaCtx:null,_firmaTecnicoCtx:null,_firmaGuardadoTimer:null,_firmaTecnicoGuardadoTimer:null,
   otFirmaUrl:()=>original[campo],otFirmaTecnicoUrl:()=>original[campo],fbStorage:{},fbStorageRef:(_,p)=>p,
   fbDeleteObject:async ref=>files.push(ref),otPersistirActualizar:async k=>{
    writes.push(k);
    if(change==='sesion')c._svOperacionesSesionEpoch=1;
    if(change==='reemplazo')original[campo]='nueva';
   }});
  vm.runInContext(functionSource(fn),c);
  await c[fn]();
  a.deepEqual(writes,change==='archivada'?[]:['ot']);
  a.equal(files.length,change==='propia'?1:0);
  a.equal(original[campo],change==='reemplazo'?'nueva':['sesion','archivada'].includes(change)?'anterior':null);
 });
}
