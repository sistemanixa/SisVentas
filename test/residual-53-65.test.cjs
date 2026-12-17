const test=require('node:test'),a=require('node:assert/strict');
function fixture(){
 const values={'sv_chat_roles/u':{activo:true,rol:'admin'},'sv_chat_roles/u/activo':true,'sv_chat_directorio/u/nombre':'Nombre ficticio'},paths=[];
 const options={auth:{verifyIdToken:async(t,r)=>{a.equal(r,true);return {uid:'u'}}},db:{ref:p=>({get:async()=>{paths.push(p);return {val:()=>values[p]??null}}})},enabled:true,ownerUid:'u'};
 return {values,paths,finance:require('../cotizador/private-finance').createPrivateFinance(options),projects:require('../cotizador/projects').createProjects(options),req:{method:'GET',headers:{authorization:'Bearer ficticio'}}};
}
test('private owner requires active leaf each time',async()=>{
 const {finance,req,paths,values}=fixture();
 await finance.authorize(req);a.deepEqual(paths,['sv_chat_roles/u/activo']);
 for(const v of [false,null,1,'true']){values[paths[0]]=v;await a.rejects(finance.authorize(req),{statusCode:403})}
 values[paths[0]]=true;req.headers['x-sisventas-view-as']='other';await a.rejects(finance.authorize(req),{statusCode:403});
});
for(const route of ['/proyectos','/proyectos/detalle','/proyectos/fotos'])test(route+' fresh permissions, no attribution read',async()=>{
 const {projects,req,values,paths}=fixture();
 await projects.authorize(req,route);a.deepEqual(paths,['sv_chat_roles/u','sv_permisos/admin']);
 values['sv_permisos/admin']={bloqueados:['proyectos']};await a.rejects(projects.authorize(req,route),{statusCode:403});
});
for(const path of ['/proyectos/fotos','/proyectos/fotos/recuperar','/proyectos/guardar'])test(path+' POST retains attribution',async()=>{
 const {projects,req}=fixture();req.method='POST';a.equal((await projects.authorize(req,path)).name,'Nombre ficticio');
});
