'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createClientGroupVault}=require('../cotizador/client-group-vault-v4');
const id='client_00000000-0000-4000-8000-000000000001';
const record={schema:1,databaseId:'demo',cutId:'cut',id,actorUid:'admin',revision:1,
 reviewHash:'a'.repeat(64),sourceHash:'b'.repeat(64),target:{scope:'site',clientKey:'c'},
 before:{'sisventas/clientes/c':{activo:false}},patch:{'sisventas/clientes/c':null}};
function setup(){
 const objects=new Map(),meta={iamConfiguration:{publicAccessPrevention:'enforced',uniformBucketLevelAccess:{enabled:true}},
  retentionPolicy:{isLocked:true,retentionPeriod:'86400'}};
 const bucket={async getMetadata(){return [meta];},file(key){
  return {async save(bytes,opt){
    assert.equal(opt.preconditionOpts.ifGenerationMatch,0);
    if(objects.has(key))throw {code:412};
    objects.set(key,Buffer.from(bytes));
   },async download(){if(!objects.has(key))throw {code:404};return [objects.get(key)];}};
 }};
 const open=()=>createClientGroupVault({bucket,databaseId:'demo',cutId:'cut'});
 return {objects,meta,open};
}
test('El respaldo se recupera con otra instancia y un segundo intento no lo sustituye',async()=>{
 const {objects,open}=setup(),vault=open();
 assert.equal(await vault.lookup(id),null);
 assert.deepEqual(await vault.insertOnce(id,record),record);
 assert.deepEqual(await open().insertOnce(id,record),record);
 await assert.rejects(open().insertOnce(id,{...record,revision:2}),{code:'SV_CLIENT_BACKUP_UNAVAILABLE'});
 assert.deepEqual(await open().lookup(id),record);
 assert.equal(objects.size,1);
});
test('Sin retención bloqueada, o con lectura inconsistente, no hay respaldo verificado',async()=>{
 const {objects,open,meta}=setup();
 meta.retentionPolicy.isLocked=false;
 await assert.rejects(open().insertOnce(id,record),{code:'SV_CLIENT_BACKUP_UNAVAILABLE'});
 assert.equal(objects.size,0);
 meta.retentionPolicy.isLocked=true;
 await open().insertOnce(id,record);
 objects.values().next().value.fill(0);
 await assert.rejects(open().lookup(id),{code:'SV_CLIENT_BACKUP_UNAVAILABLE'});
});
