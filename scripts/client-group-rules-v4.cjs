'use strict';
// Sólo genera una propuesta para revisar en emulador. No instala reglas.
const fs=require('fs');
const {roots}=require('../cotizador/client-scope-plan-v4');
if(!process.argv[3]||require('node:crypto').createHash('sha256').update(fs.readFileSync(process.argv[2])).digest('hex')!=='14968e98c394536c710d19e405d07a6fbcbc55003ef6567aaa1cca52e3aa095c')throw Error('Sólo referencia local 14968e98');
const file=JSON.parse(fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,'')),r=file.rules;
const lock='sv_client_group_fence',journal='sv_client_group_operations';
const at=(p)=>"root.child('"+p+"')";
const l=at(lock),user='auth.token.svGroupActor',stage='auth.token.svGroupStage',admin=at('sv_permisos/admin');
const family="auth != null && auth.uid === 'sv-client-group-v4' && auth.token.svGroupFence != null";
const service=family+" && "+at('sv_chat_roles')+".child("+user+").child('activo').val() === true && "+at('sv_chat_roles')+".child("+user+").child('rol').val() === 'admin' && "+admin+".child('indiceRevision').val() === auth.token.svGroupRevision && "+admin+".child('acciones/clientes/eliminar').val() === true && "+admin+".child('indiceModulos/clientes').val() === true";
const free="(!"+l+".exists() || "+l+".child('expiresAt').val() <= now)";
const bound=l+".child('fence').val() === auth.token.svGroupFence && "+l+".child('id').val() === auth.token.svGroupId && "+l+".child('actor').val() === "+user+" && "+l+".child('cutId').val() === auth.token.svGroupCut";
const commit="("+service+" && "+stage+" === 'commit' && "+bound+" && "+l+".child('expiresAt').val() > now && !newData.parent().child('"+lock+"').exists())";
const targets=new Set([...roots,'sv_labor_guard','sv_permisos','sv_chat_roles','sv_client_accounts','sv_client_history','sv_client_history_config','sv_client_accounts_config','sv_commercial_pages','sv_commercial_pages_config','sv_users','sv_user_access']);
if(r[lock]||r[journal]||r['.write']||r.sisventas['.write'])throw Error('Revisar permisos superiores');
function guard(node){
 if(!node||typeof node!=='object')return;
 if(node['.write'])node['.write']='('+free+' && (auth==null||auth.uid!=="sv-client-group-v4") && ('+node['.write']+'))';
 for(const [k,v]of Object.entries(node))if(!k.startsWith('.'))guard(v);
}
for(const p of targets){guard(p.split('/').reduce((o,k)=>o?.[k],r))}
if(r.sisventas.$a)guard(r.sisventas.$a);
const jt=at(journal+'/v1')+".child(auth.token.svGroupId)";
const prior=jt+".child('status').val() === 'prepared' && "+jt+".child('actorUid').val() === "+user+" && "+jt+".child('cutId').val() === auth.token.svGroupCut";
const tx=commit.replace("!newData.parent().child('"+lock+"').exists()",prior);
r[lock]={'.read':false,'.write':"("+service+" && "+stage+" === 'acquire' && "+free+" && "+prior+" && (!"+at('sv_labor_guard')+".exists() || "+at('sv_labor_guard')+".child('expiresAt').val() <= now) && newData.child('id').val() === auth.token.svGroupId && newData.child('fence').val() === auth.token.svGroupFence && newData.child('cutId').val() === auth.token.svGroupCut && newData.child('actor').val() === "+user+" && newData.child('expiresAt').val() > now && newData.child('expiresAt').val() <= now+35000) || ("+family+" && "+bound+" && !newData.exists() && ("+stage+" === 'release' || ("+tx+" && newData.parent().child('"+journal+"/v1').child(auth.token.svGroupId).child('status').val() === 'committed')))"};
r[journal]={'.read':false,v1:{'$id':{'.write':service+" && $id === auth.token.svGroupId && newData.child('id').val() === $id && newData.child('actorUid').val() === "+user+" && newData.child('cutId').val() === auth.token.svGroupCut && (("+stage+" === 'prepared' && !data.exists() && newData.child('status').val() === 'prepared') || ("+prior+" && newData.child('reviewHash').val() === data.child('reviewHash').val() && (("+tx+" && newData.child('status').val() === 'committed' && !newData.parent().parent().parent().child('"+lock+"').exists()) || (("+free+" || ("+bound+")) && ("+stage+" === 'cancelled' || "+stage+" === 'stale') && newData.child('status').val() === "+stage+"))))"}}};
for(const path of ['sisventas/clientes','sisventas/clientes_unificados_indice','sisventas/clientes_unificados','sisventas/credenciales','sisventas/credencialesPorCliente','sv_client_accounts/v1','sv_client_history/v1']){
 const node=path.split('/').reduce((o,k)=>o[k]??={},r);
 const parts=path.split('/');
 const after="newData"+".parent()".repeat(parts.length);
 const scope=path.includes('credenciales')?" && !newData.exists()":"";
 const clause=tx+" && "+after+".child('"+journal+"/v1').child(auth.token.svGroupId).child('status').val() === 'committed' && !"+after+".child('"+lock+"').exists()";
 if(scope){node.$groupOwner={'.write':clause+scope};node.$groupOwner['.write']=node.$groupOwner['.write'].replaceAll(after+".child",after+".parent().child")}
 else node['.write']='('+(node['.write']||'false')+') || ('+clause+')';
}
function compact(o){
 for(const [k,v] of Object.entries(o)){
  if(v&&typeof v==='object')compact(v);
  else if(['.write','.read','.validate'].includes(k)&&typeof v==='string')
   o[k]=v.replace(/'([a-zA-Z0-9_-]+)'\+'\/'\+'([a-zA-Z0-9_-]+)'/g,"'$1/$2'").replace(/'([a-zA-Z0-9_/-]+)'\+'\/'/g,"'$1/'").replace(/'\/'\+'([a-zA-Z0-9_-]+)'/g,"'/$1'").replace(/\.child\('([a-zA-Z0-9_-]+)'\)\.child\('([a-zA-Z0-9_-]+)'\)/g,".child('$1/$2')");
 }
}
compact(r);
fs.writeFileSync(process.argv[3],JSON.stringify(file));
