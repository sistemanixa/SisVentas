'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const {source}=require('./helpers/active-app').readActiveApp()
async function view(){
 let saved={id:'PP-81',titulo:'Inicial',responsableUid:'u',responsableRevision:1,fecha:'2026-12-10',estado:'enviado',clienteFbKey:'s',total:121,items:[{cod:'a',qty:1,punit:100}]}
 const reads=[],server=[],dom={},clone=structuredClone
 const c={tienePermiso:k=>k==='presupuestos.editar',document:new EventTarget(),currentRole:'administrativo',currentUserUid:'u',PERMISOS_ROLES:{administrativo:{indiceRevision:4}},fbAuth:{currentUser:{uid:'u',getIdToken:async()=>'fixture'}},fbDB:{app:{options:{databaseURL:'https://qa.invalid'}}},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://qa.invalid'},URL,AbortSignal,AbortController,console,navigator:{onLine:true},FB_PATHS:{presupuestos:'sisventas/presupuestos'},
 fbRef:(_,path)=>({path,toString:()=> 'https://qa.invalid/'+path}),fbGet:async ref=>{reads.push('get');const value=clone(saved);return {val:()=>clone(value)}},
 fbRunTransaction:async(ref,fn,opt)=>{reads.push('transaction');a.equal(opt.applyLocally,false);const next=fn(clone(saved));if(!next)return {committed:false};saved=clone(next);return {committed:true,snapshot:{val:()=>clone(saved)}}},
 fetch:async url=>{server.push(url);if(url.endsWith('/comerciales/presupuestos'))return Response.json({ok:true,records:{qa:saved}})
 if(url.endsWith('/comerciales/presupuestos/preparar'))return Response.json({ok:true,record:saved})
 throw Error('Unexpected request')},
 _pptoDatosActualizados(){dom.title=c.pptoData[0].titulo}}
 c.window=c;vm.createContext(c)
 for(const file of ['core/guarded-writes','core/commercial-ownership','modules/commercial-document-controls','core/v4/commercial-observation-controller'])vm.runInContext(fs.readFileSync('js/'+file+'.js','utf8'),c)
 vm.runInContext(source.slice(source.indexOf('async function pptoPersistirGuardar('),source.indexOf('async function pptoPersistirActualizar(')),c)
 const own=c.SVCommercialOwnership
 own.onValue('presupuestos',snap=>{c.pptoData=[{...snap.val().qa,fbKey:'qa'}]},e=>{throw e})
 await own.refresh('presupuestos',{joinPending:true})
 a.equal(server.length,1);server.length=0
 return {c,server,reads,dom,change:()=>{saved.responsableUid='other';saved.responsableRevision++},get:()=>clone(saved)}
}
test('PP vinculado · guardar título contra original completo',async()=>{
 const {c,server,reads,dom,get}=await view(),base=structuredClone(c.pptoData[0]),old=get()
 const start=performance.now()
 await c.pptoPersistirGuardar({...base,titulo:'Cambio'},base)
 console.log({ms:performance.now()-start,server,reads})
 a.equal(dom.title,'Cambio');a.deepEqual(get(),{...old,titulo:'Cambio'});a.equal(server.length,0)
 a.deepEqual(reads,['get','transaction'])
})
test('PP · reasignación después de cargar no escribe sobre otro responsable',async()=>{
 const {c,reads,change,get}=await view(),base=structuredClone(c.pptoData[0])
 change()
 const old=get()
 c.fetch=async(url,opts)=>{
  a.equal(new URL(url).pathname,'/sisventas/presupuestos/qa.json')
  a.equal(opts.method||'GET','GET')
  reads.push('conflictCheck')
  return Response.json(get(),{headers:{etag:'"2"'}})
 }
 await a.rejects(c.pptoPersistirGuardar({...base,titulo:'Ajeno'},base),{code:'SV_CONFLICT'})
 a.deepEqual(get(),old);a.deepEqual(reads,['get','transaction','conflictCheck'])
})
test('PP · ficha sin lista usa SDK y exige titular actual para convertir',async()=>{
 const {c,server,reads,change}=await view(),base=c.pptoData[0]
 c.pptoData=[]
 const start=()=>c.SVCommercialOwnership.prepare('presupuestos','qa',null,{conversionOriginal:true,conversionHint:base})
 const ok=await start()
 a.equal(ok.conversionOriginal().id,base.id)
 change()
 await a.rejects(start(),/asignado/)
 a.deepEqual(reads,['get','get']);a.deepEqual(server,[])
})
