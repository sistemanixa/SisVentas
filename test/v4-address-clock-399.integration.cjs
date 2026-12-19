'use strict';
if(process.env.SV_399_DEMO!=='exclusive'||process.argv[2]!=='--exclusive')return;

const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const host=require('./helpers/ot-fields-native-rules-fixture.cjs');
const {frame,issue,verify,leaves}=require('./helpers/client-address-wire-v2.cjs');
const stock=require('./helpers/ot-shortfall-fixture.cjs');
const dep=require('node:module').createRequire(path.resolve(process.env.SV_OT_SDK_DIR,'package.json'));
const {initializeTestEnvironment}=dep('@firebase/rules-unit-testing'),{ref,set,update}=dep('firebase/database');
const result={stock:[],cases:[],closed:false};
async function main(){
 a.equal(process.argv[2],'--exclusive');
 const runtime=host.prerequisites();a.deepEqual(runtime.missing,[]);
 result.sha=require('crypto').createHash('sha256').update(fs.readFileSync(runtime.rulesBase)).digest('hex');
 a.equal(result.sha,'2807eabdbbf03eca6941f1d3b7a4f75b3ca8b88b2480e78cd344db235ee29b37');
 const em=await host.create({runtime:{...runtime,rulesSetupTimeoutMs:process.env.SV_399_LONG_COMPILE==='1'?240000:120000},exactRules:true});
 try{
  const u=new URL(em.base);a.equal(u.hostname,'127.0.0.1');a.match(em.ns,/^demo-/);
  const env=await initializeTestEnvironment({projectId:em.ns,database:{host:u.hostname,port:+u.port}});
  try{
   function db({identity:i}){
    const {uid,...claims}=i.token;if(uid!=null)a.equal(uid,i.uid);
    return env.authenticatedContext(i.uid,claims).database()
   }
   const lock=e=>set(ref(db(e),'sv_labor_guard'),e.body);
   const denied=e=>/permission[_-]denied/i.test(e.code);
   a.equal(await em.get(),null);
   for(const g of [5,0,null,2]){
    const [first,second]=await stock(g,g===2?3:1);
    const client=env.authenticatedContext('uid').database();
    await em.seed(first.state);
    const row={g};result.stock.push(row);
    try{
     for(const op of [first,second]){
      const before=await em.get();
      if(op===first){
       const wrong=structuredClone(op.patch);
       wrong['sisventas/ordenes_trabajo/ot/_svListOperation']='otro';
       await a.rejects(update(ref(client),wrong),denied);a.deepEqual(await em.get(),before);row.foreign=true
      }
      await update(ref(client),op.patch);
      const actual=await em.get('sisventas/inventario_operativo/p/general');
      a.equal(actual,op===first?(g===5?4:0):(g??0));row[op===first?'delivery':'undo']=actual
     }
    }catch(e){row.error=e.code||e.name;process.exitCode=1}
   }
   for(const profile of ['control','demo']){
    const row={profile,stage:'prepare',denied:[]};result.cases.push(row);
    try{
     const f=await frame({profile}),[ac,,ab]=f.events,id=f.ticket.id;
     await em.seed(f.before);const original=await em.get();
     row.stage='acquire';await lock(ac);
     try{
      const pre=await em.get(),issued=issue(f,pre),client=db(issued);
      a.equal(Object.keys(issued.body).length,62);
      const send=b=>update(ref(client),b);
      const reject=async(name,b,expected=pre)=>{
       row.stage=name;a.ok(ac.body.expiresAt>Date.now());
       await a.rejects(send(b),denied);a.deepEqual(await em.get(),expected);row.denied.push(name)
      };
      if(profile==='control'){await reject('previous-profile',issued.body);continue}
      for(const [name,change]of [
       ['missing-event',b=>delete b['sv_ot_fields_audit/o/'+id]],
       ['foreign-marker',b=>b['sisventas/ordenes_trabajo/o/_svListOperation']='foreign'],
       ['bad-time',b=>b['sv_ot_fields_audit/o/'+id].at=1],
       ['missing-site',b=>delete b['sisventas/clientes_unificados/g/sedes/sede_c/direccion']],
       ['missing-receipt',b=>delete b['sv_labor_receipts/'+id]],
       ['missing-close',b=>delete b.sv_labor_guard]
      ]){
       const b=structuredClone(issued.body);change(b);await reject(name,b)
      }
      const omissions=['acciones/clientes/editar','acciones/ot/editar','acciones/ot/editarDatosAdministrativos','acciones/ventas/crear','acciones/presupuestos/editar','indiceModulos/venta','indiceModulos/presupuesto','indiceModulos/clientes','indiceModulos/ordentrabajo'];
      for(const name of [...omissions,'role','revision','disabled','incompatible-transition']){
       const state=structuredClone(pre),role=state.sv_permisos.admin;
       if(name==='role')state.sv_chat_roles.u.rol='otro';
       else if(name==='revision')role.indiceRevision++;
       else if(name==='disabled')state.sv_chat_roles.u.activo=false;
       else if(name==='incompatible-transition')state.sisventas.ordenes_trabajo.o.stockTransition={operationId:'foreign'};
       else{const keys=name.split('/'),last=keys.pop();delete keys.reduce((v,k)=>v[k],role)[last]}
       await em.seed(state);await reject(name,issued.body,await em.get());
      }
      await em.seed(pre);a.deepEqual(await em.get(),pre);
      row.stage='commit';row.live=ac.body.expiresAt>Date.now();a.ok(row.live);
      await send(issued.body);row.committed=true;
      row.stage='recover';
      const actual=await em.get(),read=()=>em.get('sv_labor_receipts/'+id);
      const recovered=verify(f,actual,await read());
      a.deepEqual(verify(f,await em.get(),await read()),recovered);
      row.recovered=true;
      await reject('replay',issued.body,actual);row.stage='done'
     }finally{
      if(await em.get('sv_labor_guard'))await lock(ab);
      row.released=(await em.get('sv_labor_guard'))===null;
      if(!row.committed){a.deepEqual(leaves(await em.get()),leaves(original));row.restored=true}
     }
    }catch(e){row.error=e.code||e.name;row.line=e.stack.split('\n').find(x=>x.includes('integration.cjs:'))?.split('integration.cjs:').pop();process.exitCode=1}
   }
  }finally{await env.cleanup()}
 }finally{await em.close();result.closed=true}
}
main().catch(e=>{result.error=e.code||e.name;process.exitCode=1}).finally(()=>console.log(JSON.stringify(result)));
