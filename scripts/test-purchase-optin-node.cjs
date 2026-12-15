'use strict';
// Local synthetic producer and three opt-in Node cases. No browser/emulator,
// credentials, HTTP calls or source changes. Artifacts stay outside versioned files.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
async function main(){
 const root=path.resolve(__dirname,'..'),args=process.argv.slice(2);
 if(args.length&&!(args.length===2&&args[0]==='--output'&&path.isAbsolute(args[1])))throw Error('Uso: node scripts/test-purchase-optin-node.cjs [--output <directorio absoluto privado>]');
 for(const name of ['SV_PURCHASE_V3_RAW_ROOT','SV_PURCHASE_BACKEND_ROOT'])if(process.env[name])throw Error(name+' debe estar vacío: este comando prueba los productores de esta copia');
 const outputRoot=args[1]||os.tmpdir();fs.mkdirSync(outputRoot,{recursive:true});
 const output=fs.mkdtempSync(path.join(outputRoot,'purchase-optin-'));
 const file=path.join(root,'test/purchase-sale-preparation-input.test.cjs'),code=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
 const start=code.indexOf('const sale=',code.indexOf('async function fixture(')),end=code.indexOf('change(tree);',start);assert(start>0&&end>start,'No se encontró el constructor de datos ficticios revisado');
 // Reuse only synthetic input literals, not the old test's null-domain Graph setup.
 const tree=vm.runInNewContext('(()=>{'+code.slice(start,end)+'return tree;})()',{}, {filename:file});
 const Graph=require(path.join(root,'cotizador/sale-delete-target-index'));
 for(const domain of Graph.roots){let row=tree;const parts=domain.split('/');for(const k of parts.slice(0,-1))row=row[k]??={};row[parts.at(-1)]??={};}
 const flow=await require(path.join(root,'test/helpers/purchase-planned-flow.cjs'))(structuredClone(tree.sisventas));
 const initial=structuredClone(flow.state.sisventas);await flow.commit('prepare-sale',{saleKey:'sale'},{operationId:'fixture_material_dto_optin'});
 assert.equal(flow.commits.length,1);assert.deepEqual(initial.ventas.sale.items,flow.get('sisventas/ventas/sale/items'));
 const dto=path.join(output,'material-dto.private.json');fs.writeFileSync(dto,JSON.stringify({initial,patch:flow.commits[0]},null,2));
 const env={...process.env,SV_PURCHASE_V3_SOURCE_ROOT:root,SV_PURCHASE_MATERIAL_DTO_FIXTURE:dto};
 const batches=[
  {log:'volume-reconciliation.private.tap',args:['--test','--test-concurrency=1','test/purchase-v3-business-volume.test.cjs','test/purchase-v3-reconciliation-fields.test.cjs']},
  {log:'material-manifest.private.tap',args:['--test','--test-name-pattern=manifiesto Business','test/purchase-material-item-shape.test.cjs']}
 ];
 const results=[];for(const batch of batches){
  const log=path.join(output,batch.log),fd=fs.openSync(log,'wx');let result;
  try{result=spawnSync(process.execPath,batch.args,{cwd:root,env,stdio:['ignore',fd,fd]});}finally{fs.closeSync(fd);}
  if(result.error)throw result.error;const status=result.status??1;results.push({file:batch.log,status,command:[process.execPath,...batch.args]});
  process.stdout.write(fs.readFileSync(log,'utf8'));
 }
 const pinFiles=['test/purchase-v3-business-volume.test.cjs','test/purchase-v3-reconciliation-fields.test.cjs','test/purchase-material-item-shape.test.cjs','test/purchase-sale-preparation-input.test.cjs','test/helpers/purchase-planned-flow.cjs','cotizador/purchase-business-planner.js','cotizador/purchase-approval-materializer.js','cotizador/purchase-commercial-projections.js','js/core/purchase-approved-wire.v1.js'];
 const pins=Object.fromEntries(pinFiles.map(p=>[p,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex')]));
 fs.writeFileSync(path.join(output,'run.private.json'),JSON.stringify({node:process.version,root,synthetic:true,browser:false,emulator:false,firebase:false,dtoProducer:'BusinessPlanner/Materializer/Wire/Projection via purchase-planned-flow',results,pins},null,2));
 console.log('Artefactos privados: '+output);process.exitCode=results.some(r=>r.status!==0)?1:0;
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;});
