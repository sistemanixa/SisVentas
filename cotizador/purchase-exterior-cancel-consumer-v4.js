'use strict';
const Plan=require('./purchase-exterior-cancel-plan-v4'),Authority=require('./purchase-commercial-authority');
const SourceShape=require('./purchase-exterior-source-shape');
const same=require('node:util').isDeepStrictEqual;
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
const denied=()=>Object.assign(Error('La sesión o el alcance de la preparación cambió.'),{code:'SV_EXTERIOR_CANCEL_AUTHORITY',statusCode:403});
function create({readFresh,query,authenticatedActor,current,now=Date.now}){
 if([readFresh,query,authenticatedActor,current,now].some(f=>typeof f!=='function'))throw TypeError('Faltan puertos de autoridad');
 return Object.freeze({async prepare(input){
  if(!input||Object.keys(input).sort().join('|')!=='expectedHashes|listKey|operationId'||!key(input.listKey)||!key(input.operationId))throw denied();
  input=structuredClone(input);
  const identity=await authenticatedActor();
  if(!key(identity?.uid)||identity.claims?.uid!==identity.uid||current(identity)!==true)throw denied();
  const {uid}=identity,version=identity.claims.svAccessVersion;
  const live=()=>current(identity)===true&&identity.uid===uid&&identity.claims?.uid===uid&&identity.claims.svAccessVersion===version;
  const expected=new Map();
  async function read(path){const v=await readFresh(path);if(v===undefined||!live())throw denied();if(expected.has(path)&&!same(expected.get(path),v))throw denied();expected.set(path,structuredClone(v));return structuredClone(v);}
  const profile=await read('sv_chat_roles/'+identity.uid),role=profile?.rol;
  if(!key(role))throw denied();
  const cfg=await read('sv_permisos/'+role);
  await Authority.readAuthority({read,request:{actorUid:identity.uid,role,permissionRevision:cfg?.indiceRevision,accessVersion:identity.claims.svAccessVersion??null,kind:'cancel-preparation',input:{listKey:input.listKey}}});
  const authorityPaths=[...expected.keys()];
  const plan=await Plan.prepare({...input,actor:uid,at:now()},{readFresh,query,current:actor=>actor===uid&&live()});
  const lists=plan.paths.filter(p=>/^sisventas\/listas_materiales\/[^/]+$/.test(p)).map(p=>p.split('/')[2]).sort();
  if(!input.expectedHashes||!same(Object.keys(input.expectedHashes).sort(),lists)||!lists.includes(input.listKey)||lists.length>21||plan.queries.length!==lists.length||plan.queries.some(q=>q.path!=='sisventas/ordenes'||q.orderByChild!=='listaMaterialesId'||q.limitToFirst!==1||!lists.includes(q.equalTo)))throw denied();
  for(const p of authorityPaths)if(!same(await read(p),expected.get(p)))throw denied();
  const paths=Object.freeze([...new Set([...plan.paths,...authorityPaths])]);
  return Object.freeze({paths,queries:plan.queries,readyToCommit:false,decide(points,orders){
   if(!live()||!(points instanceof Map)||points.size!==paths.length||paths.some(p=>!points.has(p))||authorityPaths.some(p=>!same(points.get(p),expected.get(p))))throw denied();
   const patch=plan.decide(new Map(plan.paths.map(p=>[p,points.get(p)])),orders);
   const allowed=p=>lists.some(k=>['sisventas/listas_materiales/'+k,'sisventas/compras_resumen/listas_materiales/'+k].some(base=>p===base||p.startsWith(base+'/'))||p===SourceShape.recordPath('sisventas/listas_materiales/'+k))||p.startsWith('sv_sale_delete_relations/v1/');
   const outside=Object.keys(patch).find(p=>!allowed(p));
   if(outside)throw Object.assign(denied(),{rejectedPath:outside});
   return patch;
  }});
 }});
}
module.exports=Object.freeze({create});
