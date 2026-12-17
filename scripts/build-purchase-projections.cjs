'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8').replace(/\r\n/g,'\n');
const target='js/core/purchase-canonical-projections.v1.js';
function build(){
 const pins=JSON.parse(read('scripts/lib/purchase-canonical-projections.sources.json'));
 assert.equal(pins.length,38);assert.equal(new Set(pins.map(p=>p.path)).size,38);
 const blocks=pins.map(pin=>{
  let body=read(pin.path);
  assert.equal(crypto.createHash('sha256').update(body).digest('hex'),pin.sha256,pin.path);
  if(pin.path==='cotizador/labor-guard.js'){
   const helpers=body.slice(body.indexOf('const failure='),body.indexOf('\n',body.indexOf('function put(')));
   assert.equal(helpers.split('\n').length,7);
   body="const crypto=require('node:crypto');\n"+helpers+"\n\nmodule.exports={failure,copy,canonical,digest,parts,child,put};\n";
  }
  return JSON.stringify(pin.path)+':function(module,exports,require){\n'+body+'\n}';
 });
 const template=read('scripts/lib/purchase-projection-wrapper.txt');
 assert.equal(template.split('/*SOURCE_BLOCKS*/').length,2);
 return template.replace('/*SOURCE_BLOCKS*/',()=> 'const definitions={'+blocks.join(',')+'}');
}
if(require.main===module){
 const output=build();
 if(process.argv[2]==='--write')fs.writeFileSync(path.join(root,target),output);
 else assert.ok(read(target)===output,'El módulo canónico no coincide con sus fuentes.');
}
module.exports={build};
