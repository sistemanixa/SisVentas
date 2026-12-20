'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('./budget-delete-ui.test.cjs'),'utf8');
const setup=vm.compileFunction(source.slice(0,source.indexOf("test('otra vista"))+'\nreturn setup',['require'])(require);
const {create}=require('../js/core/labor-writes');
const guarded=fs.readFileSync(require.resolve('../js/core/guarded-writes'),'utf8');
const sale='ppto_budget-a',cycle='4db6fa75-c247-4494-86ca-7d8423eac461';
async function attempt(fields,change=()=>{}){
 const f=setup(),{c,calls}=f,posts=[],path='sisventas/presupuestos/budget-a';
 Object.assign(c.pptoData[0],fields);
 const record=structuredClone(c.pptoData[0]);delete record.fbKey;
 const unexpected=()=>assert.fail('Fuera del puerto de baja');
 const get=async key=>{assert.equal(key,path);return {val:()=>structuredClone(record)};};
 let headers=0;
 Object.assign(c,{crypto:require('node:crypto').webcrypto,fbGet:get,SVClientAccountHost:{coordinated:()=>true},
  fetch:async(url,options)=>{posts.push(JSON.parse(options.body));return Response.json({ok:true,committed:true,value:null})}});
 vm.runInContext(guarded,c);
 c.SVLaborWrites=create(c);
 c.SVLaborWrites.install({sdk:{ref:c.fbRef,get,set:unexpected,remove:unexpected,push:unexpected,update:unexpected,runTransaction:unexpected},
  endpoint:'https://fixture.invalid/laboral/escritura',headers:async()=>{headers++;await Promise.resolve();change(f);return {};}});
 await c.eliminarPptoDesdeTabla('budget-a');
 return {posts,headers,calls};
}
const historical={estado:'borrador',ventaOrigenFbKey:sale,ventaOrigenId:'V-000001',
 audit:[{accion:'Reabierto desde venta V-000001',ventaFbKey:sale,conversionId:cycle,retornoId:'ba7ed680-5002-4bbb-9060-efc44919c05f',presupuestoFbKey:'budget-a'}]};
for(const estado of ['borrador','enviado'])test('Baja PP · '+estado+' con alias sólo en origen e histórico',async()=>{
 const {posts,headers,calls}=await attempt({...historical,estado});assert.equal(headers,1,calls.messages.join());assert.equal(posts.length,1,calls.messages.join());
 assert.equal(posts[0].path,'sisventas/presupuestos/budget-a');assert.equal(posts[0].value,null);
});
for(const [name,change] of Object.entries({
 permiso:f=>f.revoke(),revision:({c})=>c.PERMISOS_ROLES.admin.indiceRevision++,
 sesion:({c})=>c.fbAuth.currentUser={uid:c.currentUserUid},base:({c})=>c.fbDB={},
 perfil:({c})=>c.currentRole='administrativo',seleccion:({c})=>c.pptoActualId='budget-b'
}))test('Baja PP · '+name+' cambia durante headers',async()=>{
 const {posts,headers,calls}=await attempt(historical,change);
 assert.equal(headers,1,calls.messages.join());assert.equal(posts.length,0);assert.ok(!calls.events.includes('ack'));
});
for(const fields of [{estado:'convertido',ventaFbKey:sale,ventaId:'V-000001'},...['ventaFbKey','ventaGeneradaFbKey','ventaId','ventaGeneradaId'].map(key=>({estado:'borrador',[key]:key.endsWith('FbKey')?sale:'V-000001'}))])
 test('Baja PP · conserva vínculo activo '+Object.keys(fields).join('/'),async()=>{
  const {posts}=await attempt({...historical,...fields});assert.equal(posts.length,0);
 });
