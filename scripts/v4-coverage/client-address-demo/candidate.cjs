'use strict';
const a=require('node:assert/strict'),fs=require('fs'),N=require('../../../test/helpers/ot-fields-native-rules-fixture.cjs'),frame=require('./frame.cjs');
const dep=require('module').createRequire(require('path').resolve(process.env.SV_OT_SDK_DIR,'package.json')),{initializeTestEnvironment}=dep('@firebase/rules-unit-testing'),{ref,update,set}=dep('firebase/database');
const file=require('path').resolve(process.env.SV_ADDR_LAB),sha=require('crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
a.equal(sha,'44efec37162cdef3775f97003bb3098ef167abfae4f277100dfcf8352116809b');
const result={sha,closed:false},save=()=>fs.writeFileSync(process.env.SV_ADDR_REPORT,JSON.stringify(result,null,2));
async function main(){
 a.equal(process.argv[2],'--exclusive');
 const em=await N.create({runtime:{...N.prerequisites(),rulesBase:file,rulesSetupTimeoutMs:120000},exactRules:true});
 try{
 const u=new URL(em.base);a.equal(u.hostname,'127.0.0.1');a.match(em.ns,/^demo-/);
 const env=await initializeTestEnvironment({projectId:em.ns,database:{host:u.hostname,port:+u.port}});
 try{
 const f=await frame(),{before,events:[ac,co,ab]}=f;const {issue,leaves}=require('./issue.cjs');
 const db=({identity:i})=>{const {uid,...claims}=i.token;if(uid!=null)a.equal(uid,i.uid);return env.authenticatedContext(i.uid,claims).database()};
 const lock=e=>set(ref(db(e),'sv_labor_guard'),e.body);
 await em.seed(before);const old=await em.get();result.count=Object.keys(co.body).length;
 a.equal(result.count,34);a.equal(co.identity.uid,'u');a.equal(co.identity.token.svLaborService,true);
 await lock(ac);result.acquired=true;
 const pre=await em.get();a.deepEqual(pre.sv_labor_guard,ac.body);
 try{
 const issued=issue(f,pre),id=f.ticket.id;
 result.destinations=Object.keys(issued.body).length;result.negatives=[];
 const submit=(e)=>update(ref(db(e)),e.body);
 const reject=async(name,e,expected=pre)=>{
  a.ok(ac.body.expiresAt>Date.now());result.stage=name;
  await a.rejects(submit(e),x=>/permission[_-]denied/i.test(x.code));
  a.deepEqual(await em.get(),expected);result.negatives.push(name)
 };
 for(const [name,change] of [
 ['no-lab-contract',e=>{e.identity=co.identity}],
 ['no-client-proof',e=>{delete e.body['sv_client_address_trial/'+id]}],
 ['partial-audit',e=>{delete e.body['sv_ot_fields_audit/other/'+id]}],
 ['partial-site',e=>{delete e.body['sisventas/clientes_unificados/g/sedes/sede_c/direccion']}],
 ['no-close',e=>{delete e.body.sv_labor_guard}],
 ['wrong-address',e=>{e.body['sisventas/ordenes_trabajo/o/dir']='Otra'}]
 ]){const e=structuredClone(issued);change(e);await reject(name,e)}
 for(const [name,change] of [
 ['revision',x=>x.sv_permisos.admin.indiceRevision++],
 ['revoked',x=>x.sv_chat_roles.u.activo=false],
 ['ot-revised',x=>x.sisventas.ordenes_trabajo.o._svListRevision++]
 ]){
 const t=structuredClone(pre);change(t);await em.seed(t);await reject(name,issued,t);await em.seed(pre)
 }
 result.stage='commit';result.live=ac.body.expiresAt>Date.now();a.ok(result.live);
 await submit(issued);result.committed=true;
 const actual=await em.get();a.deepEqual(leaves(actual),leaves(f.after));result.exact=true;
 await reject('replay',issued,actual);result.stage='complete'
 }finally{
 if(await em.get('sv_labor_guard'))await lock(ab);
 result.released=(await em.get('sv_labor_guard'))===null;
 if(!result.committed)result.restored=require('node:util').isDeepStrictEqual(await em.get(),old)
 }
 }finally{await env.cleanup()}
 }finally{await em.close();result.closed=true;save()}
}
main().catch(e=>{result.error=e.code||e.name;result.line=e.stack.split('\n').find(l=>l.includes('candidate.cjs:'))?.split('candidate.cjs:').pop();save();process.exitCode=1})
