const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {merge,equal}=require('../js/core/guarded-writes');
const {readFileSync}=fs;
function budgetDeleteFixture(change){
 const baseline={id:'P',total:20},writes=[];
 let actor={uid:'u',getIdToken:async()=> 'token'},permitted=true;
 const w={fbDB:{},currentUserUid:'u',fbAuth:{currentUser:actor},fbRef:(_,path)=>'https://fixture.invalid/'+path,
  fbGet:async()=>({val:()=>null}),fbRunTransaction:async(ref,apply)=>{
   assert.equal(apply(null),undefined);
   return {committed:false};
  },
  fetch:async(url,options)=>{
   if(options.method==='PUT'){
    writes.push(options.body);
    return {ok:true,json:async()=>null};
   }
   return {ok:true,headers:{get:()=> 'revision'},json:async()=>{
    if(change==='actor')w.fbAuth.currentUser={...actor};
    if(change==='permission')permitted=false;
    return baseline;
   }};
  }};
 vm.runInNewContext(readFileSync(require.resolve('../js/core/guarded-writes'),'utf8'),{window:w,URL,AbortSignal,TextEncoder});
 return {writes,run:()=>w.SVGuardedWrites.removeRecord('sisventas/presupuestos/p',baseline,()=>permitted)};
}
test('a cold SDK cache verifies the same budget via ETag before deleting',async()=>{
 const f=budgetDeleteFixture();assert.equal((await f.run()).committed,true);assert.deepEqual(f.writes,['null']);
});
for(const [change,code] of [['actor','SV_SESSION_CHANGED'],['permission','SV_DENIED']])test('budget delete rechecks '+change+' before the conditional retry',async()=>{
 const f=budgetDeleteFixture(change);await assert.rejects(f.run(),{code});assert.deepEqual(f.writes,[]);
});
test('dos usuarios conservan cambios en campos diferentes',()=>{
 const base={nombre:'Inicial',venta:100,proveedores:[{precio:50}]};
 const afterA=merge(base,base,{nombre:'Nuevo',venta:100});
 const afterB=merge(afterA,base,{nombre:'Inicial',venta:120});
 assert.equal(afterB.nombre,'Nuevo');assert.equal(afterB.venta,120);assert.deepEqual(afterB.proveedores,base.proveedores);
});
test('un mismo campo modificado por ambos produce conflicto',()=>{
 assert.equal(merge({venta:130},{venta:100},{venta:120}),undefined);
 assert.equal(merge(null,{venta:100},{venta:120}),undefined);
});
test('no compara por orden de propiedades ni borra campos ajenos',()=>{
 assert.ok(equal({a:1,b:2},{b:2,a:1}));
 assert.deepEqual(merge({a:1,b:2,c:3},{a:1,b:2},{a:null}),{b:2,c:3});
});
function runtime(initial,retry){
 let data=initial,attempts=0;const w={fbDB:{},fbRef:(_,p)=>'https://fixture.invalid/'+p,fbGet:async()=>({val:()=>data}),fbRunTransaction:async(_,fn,options)=>{
   assert.equal(options.applyLocally,false);let next=fn(data);attempts++;
   if(retry){data=retry(data);next=fn(data);attempts++;}
   if(next===undefined)return {committed:false};data=next;return {committed:true,snapshot:{val:()=>data}};
 }};
 w.currentUserUid='u';w.fbAuth={currentUser:{uid:'u',getIdToken:async()=>'fake'}};
 w.fetch=async(_url,options)=>{assert.equal(options.method,undefined,'un conflicto real no escribe por REST');return {ok:true,headers:{get:()=> 'v-current'},json:async()=>structuredClone(data)};};
 vm.runInNewContext(fs.readFileSync('js/core/guarded-writes.js','utf8'),{window:w,URL,AbortSignal,TextEncoder});
 return {api:w.SVGuardedWrites,get data(){return data},get attempts(){return attempts}};
}
test('reintento de Firebase vuelve a verificar el conflicto',async()=>{
 const h=runtime({venta:100},()=>({venta:140}));await assert.rejects(h.api.save('productos/a',{venta:100},{venta:120}),{code:'SV_CONFLICT'});assert.equal(h.data.venta,140);assert.equal(h.attempts,2);
});
test('distribución atómica aborta si se registra un pago durante el guardado',async()=>{
 const h=runtime({gastos:{a:{estado:'pendiente',monto:10}},ctaemp:{e:{m:{monto:10}}}},data=>({...data,gastos:{a:{estado:'pagado',monto:10}}}));
 await assert.rejects(h.api.conditionalUpdate('sisventas',r=>r.gastos.a.estado==='pendiente',{'gastos/a/monto':20,'ctaemp/e/m/monto':20}),{code:'SV_CONFLICT'});
 assert.equal(h.data.gastos.a.estado,'pagado');assert.equal(h.data.ctaemp.e.m.monto,10);
});
test('distribución guarda gasto y movimiento juntos conservando otros registros',async()=>{
 const h=runtime({gastos:{a:{estado:'pendiente',monto:10},b:{monto:99}},ctaemp:{e:{m:{monto:10}}}});
 await h.api.conditionalUpdate('sisventas',r=>r.gastos.a.estado==='pendiente',{'gastos/a/monto':20,'ctaemp/e/m/monto':20});
 assert.equal(h.data.gastos.a.monto,20);assert.equal(h.data.ctaemp.e.m.monto,20);assert.equal(h.data.gastos.b.monto,99);
});
