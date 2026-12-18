'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function context(file){
 const c={URL,AbortSignal,Blob,setTimeout,clearTimeout,currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},
  PERMISOS_ROLES:{admin:{indiceRevision:3}},permisoModulo:()=>true,tienePermiso:()=>true,
  SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://example.invalid'},SVServiceAuth:{headers:async h=>h},
  document:{createElement:()=>({})},obtenerDolarReferenciaProducto:()=>({valor:1000}),fbRef:db=>db};
 c.window=c;vm.runInNewContext(fs.readFileSync('js/modules/'+file+'.js','utf8'),c);return c;
}
function shareFixture(){
 const c=context('public-catalog-share'),ack=Promise.withResolvers(),writes=[],copies=[],labels=[];
 const products={p:{fbKey:'p',nombre:'Ejemplo',ventaARS:1000,iva:0,categoria:'COMPRAS PARAGUAY'}};
 const notice={replaceChildren(){},appendChild(n){labels.push(n.textContent)}};
 const button={disabled:false,isConnected:true,parentElement:{querySelector:()=>notice}};
 c.fbUpdate=(db,data)=>{writes.push(data);return ack.promise};
 c.navigator={clipboard:{writeText:async url=>copies.push(url)}};
 const src=fs.readFileSync('js/modules/paraguay-shopping-access.js','utf8');
 const active=vm.runInNewContext(src.slice(src.indexOf('  function listSession('),src.indexOf('  async function removeShoppingList('))+';listSession()',{root:c});
 return {c,ack,copies,writes,labels,button,share:()=>c.SVPublicCatalog.share('p',products,button,active)};
}
for(const [name,change] of Object.entries({
 base:c=>c.fbDB={},usuario:c=>c.fbAuth.currentUser={uid:'u'},rol:c=>c.currentRole='lector',
 revision:c=>c.PERMISOS_ROLES.admin.indiceRevision++,sesion:c=>c._svOperacionesSesionEpoch=1
})){
 test('compartir descarta acuse al cambiar '+name,async()=>{
  const f=shareFixture(),pending=f.share();change(f.c);f.ack.resolve();await pending;
  a.equal(f.copies.length,0);a.equal(f.labels.length,1);a.equal(f.writes.length,1);
 });
 test('stock descarta lectura al cambiar '+name,async()=>{
  const c=context('office-stock-adapter'),api=c.SVOfficeStockAdapter.create();
  c.fetch=async()=>{change(c);return Response.json({ok:true,rows:[]})};
  await a.rejects(api.list({limit:10}),/sesión|permisos/i);
 });
}
test('compartir dos veces publica y copia sólo una vez',async()=>{
 const f=shareFixture(),one=f.share(),two=f.share();f.ack.resolve();await Promise.all([one,two]);
 a.equal(f.writes.length,1);a.equal(f.copies.length,1);a.equal(f.button.disabled,false);
 a.equal(f.writes[0]['sv_catalogo_publico/p'].precioUSD,1);
});
test('stock descarta la primera lectura si la segunda ya reemplazó la página',async()=>{
 const c=context('office-stock-adapter'),api=c.SVOfficeStockAdapter.create(),ack=Promise.withResolvers(),started=Promise.withResolvers();
 let n=0;c.fetch=async()=>{if(++n===1){started.resolve();await ack.promise;return Response.json({ok:true,rows:[{key:'old'}]});}
 return Response.json({ok:true,rows:[{key:'new'}]})};
 const old=api.list({limit:1});await started.promise;
 a.equal((await api.list({limit:1})).rows[0].key,'new');ack.resolve();
 await a.rejects(old,/vigente|reemplazada/);a.equal(n,2);
});

test('diálogo de la sesión anterior no inicia publicación',async()=>{
 const f=shareFixture();f.c.fbDB={};await f.share();a.equal(f.writes.length,0);a.equal(f.labels.length,0);
});
test('si se retira la ficha, ClipboardItem no entrega el enlace ni reintenta por texto',async()=>{
 const f=shareFixture();let content;
 f.c.ClipboardItem=class{constructor(data){content=data['text/plain']}};
 f.c.navigator.clipboard.write=()=>content;
 const pending=f.share();f.button.isConnected=false;f.ack.resolve();
 await pending;await a.rejects(content,/sesión/);a.deepEqual(f.copies,[]);a.equal(f.labels.length,1);
});
test('publicación rechazada libera el botón y sólo otro gesto reintenta',async()=>{
 const f=shareFixture(),pending=f.share();f.ack.reject(Error('rechazo'));await pending;
 a.equal(f.writes.length,1);a.equal(f.button.disabled,false);a.deepEqual(f.copies,[]);
 f.c.fbUpdate=async(db,data)=>f.writes.push(data);
 await f.share();a.equal(f.writes.length,2);a.equal(f.copies.length,1);
});
