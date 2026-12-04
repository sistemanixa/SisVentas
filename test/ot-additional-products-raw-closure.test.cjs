'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const {fixture}=require('./helpers/ot-additional-products-fixture.cjs');
const raw=process.env.SV_OT_ADDITIONAL_BACKEND_ROOT||'C:/SisVentas/tmp/joint-purchase-permission-20261204/raw-candidate';
test('policy canónica usa exclusivamente dependencias RAW, sin validator ausente ni fallback Git',{skip:!fs.existsSync(path.join(raw,'labor-guard.js'))},async()=>{
 const filename=path.join(raw,'ot-additional-products-policy.fixture.js'),mod=new Module(filename);mod.filename=filename;mod.paths=Module._nodeModulePaths(raw);
 const originalRequire=mod.require,allowed=new Set(['./labor-guard','node:util','./ot-lifecycle-model','./commercial-models/commercial-money','./commercial-models/sale-economics-model.v1.js','./payment-membership-index','./sale-cost-correction']);
 mod.require=function(name){assert(allowed.has(name),'Dependencia inesperada: '+name);return originalRequire.call(this,name);};
 mod._compile(fs.readFileSync(path.resolve(__dirname,'../cotizador/ot-additional-products-policy.js'),'utf8'),filename);
 for(const role of ['admin','administrativo']){const f=fixture(role),proof=await mod.exports.issue(f),checks=[];await mod.exports.verify({...f,...proof,scope:{get:f.read,beforeCommit:fn=>checks.push(fn)}});for(const check of checks)await check({readFresh:f.read,readFreshAsUser:f.readAsUser});}
 for(const change of [f=>{f.body.value[f.salePath+'/total']=0;},f=>{f.body.value[f.salePath+'/items'][1].sub=0;},f=>{f.body.value[f.salePath+'/items'][1].costo=-1;},f=>{f.body.value[f.otPath+'/materiales'][0].entregada=2;}]){const f=fixture();change(f);await assert.rejects(mod.exports.issue(f));}
 for(const child of mod.children)assert(path.resolve(child.filename).startsWith(path.resolve(raw)+path.sep),'La dependencia no pertenece al RAW');
});
