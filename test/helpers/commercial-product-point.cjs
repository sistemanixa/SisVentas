'use strict';
// Fictitious browser REST bridge only: original records are read afresh under
// the same user, reset and module policy. No SDK cache or service read fallback.
const assert=require('node:assert/strict');
const {createBusinessAuth}=require('../../cotizador/user-access');
const policy=require('../../cotizador/domain-read-policy');
const Model=require('../../cloud-functions/product-picker-index/product-picker-search-model'),lane=require('../../cloud-functions/product-picker-index/lanes').lane();
function create({backend}){
 const reads=[],db={ref:path=>({get:async()=>({val:()=>backend.get(path)})})};
 const auth=createBusinessAuth({verifyIdToken:async(token,revoked)=>{assert.equal(revoked,true);assert.equal(token,'FICTICIO-SIN-VALIDEZ');return{uid:'u'};}},db);
 async function handle(req,res){
  const url=new URL(req.url,'http://fixture.invalid'),match=/^\/fixture-product-point\/([A-Za-z0-9_-]{1,128})$/.exec(url.pathname);
  const picker=url.pathname==='/fixture-picker-read';if(!match&&!picker)return false;
  res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Authorization');res.setHeader('Content-Type','application/json');
  const fail=status=>{res.writeHead(status);res.end(JSON.stringify({error:'Fixture product point unavailable'}));return true;};
  if(req.method!=='GET')return fail(405);if(!picker&&(url.search||['constructor','prototype','__proto__'].includes(match[1])))return fail(400);
  let identity;
  try{const token=String(req.headers.authorization||'').match(/^Bearer (\S+)$/);if(!token)return fail(401);identity=await auth.verifyIdToken(token[1]);}catch(error){return fail(error.statusCode||401);}
  try{
   const role=backend.get('sv_chat_roles/'+identity.uid),cfg=role&&backend.get('sv_permisos/'+role.rol);
   if(role?.activo!==true||!policy.internalRoles.includes(role.rol)||cfg?.indiceVersion!==2||!Number.isSafeInteger(cfg.indiceRevision)||!policy.allows('productos',role.rol,module=>cfg.indiceModulos?.[module]===true,action=>{const [group,name]=action.split('.');return cfg.acciones?.[group]?.[name]===true;}))return fail(403);
   if(picker){
    let spec;try{if([...url.searchParams.keys()].join(',')!=='spec')return fail(400);spec=JSON.parse(url.searchParams.get('spec'));}catch(_){return fail(400);}
    if(!spec||Object.keys(spec).some(k=>!['path','query'].includes(k))||typeof spec.path!=='string')return fail(400);
    const p=spec.path,q=spec.query||{},keys=Object.keys(q),queryKeys=['orderBy','limitToFirst','startAt'];
    const bounded=p===lane.root+'/rows'||new RegExp('^'+lane.root+'/grams/[a-f0-9]{6}$').test(p)||new RegExp('^'+lane.root+'/identities/[a-f0-9]{64}$').test(p);
    if(bounded){if(keys.some(k=>!queryKeys.includes(k))||q.orderBy!=='$key'||!Number.isInteger(q.limitToFirst)||q.limitToFirst<1||q.limitToFirst>52||q.startAt!==undefined&&!Model.key(q.startAt))return fail(400);}else if(keys.length)return fail(400);
    const known=p==='sv_chat_roles/'+identity.uid||p==='sv_permisos/'+role.rol||p==='sisventas/config/tipoCambio'||p==='sisventas/config/preferencias'||p===lane.root+'/config'||new RegExp('^'+lane.root+'/rows/[A-Za-z0-9_-]{1,128}$').test(p)||bounded;
    if(!known)return fail(403);
    let value;if(!p.startsWith(lane.root+'/'))value=await backend.store.readAsUser(p,{uid:identity.uid,role:role.rol,claims:identity});else{
     const values={[lane.root+'/config']:{schema:1,ready:true,generation:'commercial-fictitious',modelHash:lane.modelHash}};
     for(const [k,original]of Object.entries(backend.get('sisventas/productos')||{})){const row=Model.project(k,original);values[lane.root+'/rows']??={};values[lane.root+'/rows'][k]=row;values[lane.root+'/rows/'+k]=row;for(const gram of Model.grams(row)){const at=lane.root+'/grams/'+gram;values[at]??={};values[at][k]=true;}const code=String(original.codigo||'').trim().toUpperCase(),id=String(original.id||original.idProducto||'').trim(),kind=code?'codigo:'+code:id?'id:'+id:'key:'+k,hash=Model.digest(kind),at=lane.root+'/identities/'+hash;values[at]??={};values[at][k]=true;}
     value=values[p]??null;
    }
    if(bounded&&value)value=Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).filter(([k])=>q.startAt===undefined||k>=q.startAt).slice(0,q.limitToFirst));
    reads.push(p);res.end(JSON.stringify(value));return true;
   }
   const path='sisventas/productos/'+match[1],value=await backend.store.readAsUser(path,{uid:identity.uid,role:role.rol,claims:identity});reads.push(path);res.end(JSON.stringify(value));return true;
  }catch(_){return fail(403);}
 }
 return Object.freeze({handle,reads});
}
module.exports={create};
