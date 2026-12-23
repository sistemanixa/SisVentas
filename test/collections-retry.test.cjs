const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function setup(){
 const config={schema:1,ready:true,nativeCollectionsReady:true,nativeCollectionsSchema:1};
 let attempts=0,fail=true;
 const page={revision:2,generation:'g',rows:[],totals:{}};
 const ctx={document:{getElementById:()=>null,addEventListener(){},hidden:false},requestAnimationFrame(){},addEventListener(){},clearTimeout,setTimeout,SVCommercialPagesHost:{},_svPaginaDesdeRuta:()=>'cobranzas',currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},permisoModulo:()=>true,svPuedeLeerDominio:()=>true,fbRef:(_,p)=>p,fbGet:async()=>({val:()=>config}),fbOnValue:()=>()=>{},SVCollectionSearchModel:{normalize:s=>s},SVCommercialPagesReader:{create:()=>({reset(){},totals:async()=>page,searchCollections:read,browseCollections:read})}};
 async function read(){attempts++;if(fail)throw Error('Falló la lectura');return page}
 ctx.window=ctx;
 for(const name of ['core/data-readiness','modules/collections-indexed-host.v1'])vm.runInNewContext(fs.readFileSync(__dirname+'/../js/'+name+'.js','utf8'),ctx);
 const host=ctx.SVCollectionsIndexedHost;
 return {host,attempts:()=>attempts,ok:()=>fail=false,status:()=>ctx.SVDataReadiness.status(['ventas','pagos'])};
}
test('Cobranzas recupera ventas y pagos tras fallar la primera consulta sin recargar',async()=>{
 const f=setup();await f.host.start(()=>f.host.ensure());
 assert.deepEqual(Array.from(f.status().errors),['ventas','pagos']);
 f.ok();await f.host.ensure(true);assert.equal(f.attempts(),2);assert.equal(f.status().ready,true);assert.equal(f.status().errors.length,0);
});
