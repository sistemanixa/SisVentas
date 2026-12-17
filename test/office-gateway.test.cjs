const {test}=require('node:test'),a=require('node:assert/strict');
const actor={uid:'u',claims:{uid:'u'}};
async function trial(name,role,change='',delay=0,method='history'){
 const cfg={indiceVersion:2,indiceRevision:1,indiceModulos:{stockoficina:true,productos:true},acciones:{stock:{ajustar:true}}};
 const profile={rol:role,activo:true};
 const paths=[];let bytes=0,peak=0,live=0;
 const read=async p=>{
 paths.push(p);peak=Math.max(peak,++live);
 try{
 if(delay)await new Promise(r=>setTimeout(r,delay));
 if(change==='offline'&&p==='sv_operational_read_config')throw Error('offline');
 const v=({'sv_operational_read_config':{schema:1,ready:true},'sv_labor_config/officeStockVersion':1,'sv_chat_roles/u':profile,['sv_permisos/'+role]:cfg,'sisventas/productos/p':{nombre:'Demo'},'sisventas/inventario_operativo/p':{general:5,stockFlowRevision:1}})[p]??null;
 bytes+=Buffer.byteLength(JSON.stringify(v));return structuredClone(v);
 }finally{live--}
 };
 const svc=require('../cotizador/'+name).create({enabled:true,store:{read},queryPage:async p=>{
 if(change==='revoke')profile.activo=false;
 if(change==='revision')cfg.indiceRevision++;
 if(change==='deny')cfg.acciones.stock.ajustar=false;
 return read(p);
 }});
 const start=performance.now();let status=200;
 try{await svc[method](actor,{productKey:'p'})}catch(e){if(e.message==='offline')status=503;else if(e.statusCode)status=e.statusCode;else throw e}
 a.equal(live,0);return {status,gets:paths.length,bytes,ms:Math.round(performance.now()-start),peak};
}
for(const [role,mode,status] of [['admin','',200],['administrativo','',200],['tecnico','',403],['vendedor','',403],['admin','revoke',403],['admin','revision',409],['admin','deny',403],['admin','offline',503]])test(role+' '+mode,async()=>{
 const v=await trial('office-stock',role,mode,1);a.equal(v.status,status);a.equal(v.peak,2);
 if(status===403&&!mode)a.equal(v.gets,3);
});
test('retry after failure',async()=>{a.equal((await trial('office-stock','admin','offline')).status,503);a.equal((await trial('office-stock','admin','','', 'detail')).status,200)});
if(process.env.INV_BENCH==='1')test('fixture with 40ms per GET',async()=>{
 for(const role of ['admin','tecnico'])for(const n of ['office-before','office-stock'])console.log(role,n,JSON.stringify(await trial(n,role,'',40)));
});
test('list refuses unauthorized before catalog',async()=>{const v=await trial('office-stock','tecnico','',0,'list');a.equal(v.status,403);a.equal(v.gets,3)});
