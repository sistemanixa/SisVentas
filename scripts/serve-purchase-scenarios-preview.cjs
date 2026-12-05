'use strict';
// Local, synthetic QA. Explicit environment roots select emulator rules and RAW backend.
const path=require('node:path');
const root=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..'));
const load=file=>require(path.resolve(root,file));
const H=load('test/helpers/purchase-native-runtime.cjs');
const {purchaseNativeBrowser}=load('test/helpers/purchase-native-browser.cjs');
const {data}=load('test/helpers/purchase-preview-pdf-example.cjs');

async function create({pdfExample=false}={}){
 for(const name of ['SV_PURCHASE_BACKEND_ROOT','SV_PURCHASE_RULES_FILE']){
  if(!process.env[name])throw Error(name+' debe apuntar a los archivos explícitos del emulador local.');
 }
 const runtime=H.prerequisites();
 if(runtime.missing.length)throw Error(runtime.missing.join('; '));
 const scenarios=process.env.SV_PURCHASE_SCENARIOS_FILE||
  path.join(root,'test/helpers/purchase-preview-scenarios.cjs');
 const originals=require(path.resolve(scenarios)).originals(root);
 const f=await H.create({originals,runtime});
 try{
  const joint=f.raw.require('./purchase-relations-projector').create({
   guard:f.backend.guard,store:f.backend.store,
   stageProjection:({scope,plan})=>scope.projectPurchaseRelations(plan),
   actor:operationId=>({uid:'sv-labor-service',mode:'server',operation:'purchase-relations-project',opId:'purchase_projection_'+operationId})
  });
  const projector=f.raw.require('./purchase-change-dispatcher').create({
   store:f.backend.store,joint,commercial:f.projector,enabled:true
  });
  const ui=await purchaseNativeBrowser({
   native:f.native,issuer:f.issuer,projector,sourceRoot:root,preview:true,launchBrowser:false,holdProject:false,
   pdfExample:pdfExample?data():null,
   demoAssetRoot:process.env.SV_PURCHASE_DEMO_ASSET_ROOT||null,
   masters:{products:originals.productos,
    providers:Object.entries(originals.proveedores).map(([fbKey,provider])=>({fbKey,...provider})),
    sales:Object.entries(originals.ventas).map(([fbKey,sale])=>({fbKey,...sale})),
    exchangeRates:originals.config.tipoCambio}
  });
  const address=new URL(ui.url);
  if(address.protocol!=='http:'||address.hostname!=='127.0.0.1'||!address.port){
   await ui.close();
   throw Error('La demostración sólo puede escuchar en un puerto privado de loopback.');
  }
  return {url:ui.url,errors:ui.errors,async close(){try{await ui.close();}finally{await f.close();}}};
 }catch(error){await f.close();throw error;}
}

if(require.main===module){
 const pdfExample=process.argv.includes('--pdf-example');
 create({pdfExample}).then(preview=>{
  console.log(JSON.stringify({
   url:preview.url,pid:process.pid,fixture:true,pdfExample,
   notice:'Datos ficticios. Sin conexiones de producción.'
  }));
  const control=require('node:readline').createInterface({input:process.stdin,terminal:false});
  let closing=false;
  async function close(){
   if(closing)return;
   closing=true;
   control.close();
   process.stdin.pause();
   try{await preview.close();process.exit(0);}
   catch(error){console.error(error.message);process.exit(1);}
  }
  control.on('line',line=>{if(line.trim()==='stop')void close();});
  process.on('SIGINT',close);
  process.on('SIGTERM',close);
 }).catch(error=>{console.error(error.message);process.exitCode=1;});
}
module.exports={create};
