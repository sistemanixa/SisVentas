'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
for(const id of ['receipt01','annul01'])test('F2 sealed archive after process exit '+id,t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'f2-sealed-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const run=mode=>require('node:child_process').spawnSync(process.execPath,[require.resolve('./helpers/f2-seal-worker.cjs'),mode,dir,id],
  {encoding:'utf8',env:{...process.env,NODE_TEST_CONTEXT:'',FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-19480372-1245'}});
 const cut=run('write');a.equal(cut.status,76,cut.stderr+cut.stdout);
 for(const expected of ['consumed','already']){
  const fresh=run('recover');a.equal(fresh.status,0,fresh.stderr);a.equal(fresh.stdout,expected);
 }
});
