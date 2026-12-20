const test=require('node:test'),assert=require('node:assert/strict');
const run=require('./client-daily-run.cjs');
test('Clientes usa tres originales vigentes y conserva la comparación de huellas',async()=>{
 for(const mode of ['create','site','edit']){
  const {sdk,http,subscriptions}=await run(mode);
  assert.deepEqual({sdk,http,subscriptions},{sdk:0,http:1,subscriptions:3});
 }
 assert.equal((await run('edit',true)).sdk,3);
});
