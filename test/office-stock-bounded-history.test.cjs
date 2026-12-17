'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {create}=require('../cotizador/office-stock'),{createLaborRtdbStore}=require('../cotizador/labor-rtdb-store');
const identity={uid:'demo',claims:{uid:'demo'}},stock='sisventas/inventario_operativo/',product='sisventas/productos/',summary='sisventas/compras_resumen/inventario_operativo';
function fixture(unique=false){
 const adjustments=Array.from({length:100},(_,fecha)=>({tipo:'conteo_oficina',cantidadAnterior:1,cantidadContada:2,usuario:'Ficticio',motivo:'Conteo de ejemplo',fecha}));
 const inv={general:2,stockFlowRevision:1,_svReadRevision:2,ajustesConteo:adjustments};
 const data={'sv_operational_read_config':{schema:1,ready:true},'sv_labor_config/officeStockVersion':1,'sv_chat_roles/demo':{activo:true,rol:'admin'},'sv_permisos/admin':{indiceVersion:2,indiceRevision:1,indiceModulos:{stockoficina:true,productos:true}},[product+'p']:{codigo:'X',id:'Y',nombre:'Artículo'},[stock+'X']:inv,[summary]:{X:{general:2,reservado:0,codigo:'Z'}}};
 const metrics={calls:0,bytes:0,shallow:0,queries:0};
 async function send(value){const s=JSON.stringify(value);metrics.calls++;metrics.bytes+=Buffer.byteLength(s);if(process.env.OFFICE_DELAY)await new Promise(r=>setTimeout(r,Number(process.env.OFFICE_DELAY)));return s;}
 const store=createLaborRtdbStore({databaseURL:'https://fixture.invalid/',accessToken:async()=>'fixture',fetchImpl:async(url,opt)=>{
  a.equal(opt.method,'GET');const u=new URL(url),path=u.pathname.slice(1,-5);
  let v=data[path]??null;
  if(u.searchParams.get('shallow')==='true'){metrics.shallow++;if(v&&typeof v==='object')v=Object.fromEntries(Object.keys(v).map(k=>[k,true]));}
  return new Response(await send(v));
 }});
 const queryPage=async(path,o)=>{
  metrics.queries++;
  if(path===product.slice(0,-1)){a.equal(o.limit,2);if(unique)return {p:{codigo:'Z',nombre:'Único'}};return JSON.parse(await send({p:{nombre:'Uno'},q:{nombre:'Dos'}}));}
  a.equal(path,stock+'X/ajustesConteo');a.deepEqual(o,{orderBy:'fecha',last:true,limit:50});
  return JSON.parse(await send(adjustments.slice(-50)));
 };
 return {data,metrics,store,api:create({enabled:true,store,queryPage})};
}
for(const action of ['history','list'])test(action+' medición',async()=>{
 const f=fixture(),start=performance.now();
 const v=action==='history'?await f.api.history(identity,{productKey:'p'}):await f.api.list(identity);
 console.log(action,JSON.stringify({...f.metrics,ms:Math.round(performance.now()-start),hash:require('../cotizador/labor-guard').digest(v)}));
 if(action==='history'){a.equal(v.rows.length,50);a.equal(v.rows[49].ts,50);a.equal(v.rows[0].ts,99);a.equal(f.metrics.shallow,3);}
 else{a.equal(v.rows[0].review,true);a.equal(v.rows[0].productKey,null);a.equal(f.metrics.queries,1);}
});
test('alias duplicado bloquea historial',async()=>{const f=fixture();f.data[stock+'Y']={general:1};await a.rejects(f.api.history(identity,{productKey:'p'}),{code:'SV_OFFICE_STOCK_AMBIGUOUS'});a.equal(f.metrics.queries,0);});
test('error al leer no indica ausencia',async()=>{const f=fixture();f.store.exists=async()=>{throw Error('offline');};await a.rejects(f.api.history(identity,{productKey:'p'}),/offline/);a.equal(f.metrics.queries,0);});
test('revocación durante historial bloquea resultado',async()=>{const f=fixture(),exists=f.store.exists;f.store.exists=async p=>{f.data['sv_chat_roles/demo'].activo=false;return exists(p);};await a.rejects(f.api.history(identity,{productKey:'p'}),{statusCode:403});});
test('una primera coincidencia no permite saltar los alias restantes',async()=>{
 const f=fixture(true);await f.api.list(identity);a.equal(f.metrics.queries,6);
});
test('V3 cada apertura de detalle lee el original completo y actualiza su hash',async()=>{
 const f=fixture();f.store.exists=()=>a.fail('no usar existencia en detalle');
 const read=f.store.read;let count=0;
 f.store.read=async path=>{if(path===stock+'X'&&++count===2)f.data[path].general++;return read(path);};
 const open=()=>f.api.detail(identity,{productKey:'p'});
 const before=await open(),after=await open();
 a.notEqual(before.expectedHash,after.expectedHash);a.equal(count,2);
});
