const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const Point=require('./helpers/f4-point.cjs'),DB=require('./helpers/oc-integral-sqlite.cjs');
const {wire}=require('./helpers/v4-oc-lease-local.cjs'),{get}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {restore}=require('./helpers/f2-point-restore.cjs'),{databaseURL}=require('./helpers/oc-point-command.cjs');
const {digest}=require('../cotizador/labor-guard');
const {setup}=require('./helpers/f8-clients-chain.cjs');
test('F2 recepción 1/2 y anulación, índice ampliado y reducido',async t=>{
 const x=await require('./helpers/f2-point-fixture.cjs').fixture(t,{setup,quantity:1});
 const order='sisventas/ordenes/'+x.orderKey;
 const before={receipt:x.db.load()};
 a.equal(x.db.point(order).items[0].cantidadOrdenada,2);
 await x.receive();before.annul=x.db.load();
 a.equal(x.db.point(order).items[0].cantidadRecibida,1);
 await x.annul();
 const idx='sv_commercial_pages/v1/search/collection/extraTerm';
  const {set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
 const inverse=x.db.load();
 delete inverse._local_oc;
 for(const purpose of ['annul','receipt']){
  const copy=restore({id:purpose+'01',purpose,orderKey:x.orderKey,databaseURL,publicKey:x.keys[purpose].publicKey,readBackup:x.readOC});
  try{
   for(const p of copy.paths)set(inverse,p,copy.read(p));
   const reference=structuredClone(before[purpose]);delete reference._local_oc;
   a.equal(digest(wire(inverse)),digest(wire(reference)),'inverse '+purpose);
  }finally{copy.close();}
 }
 const saved={};
 for(const size of [65,1,0]){
  x.db.mutate(idx,size?Object.fromEntries(Array.from({length:size},(_,i)=>['item'+i,'s'+i])):null);
  const hash=digest(x.db.load());
  for(const purpose of ['receipt','annul']){
   const id=purpose+'01',args={id,purpose,orderKey:x.orderKey,databaseURL,publicKey:x.keys[purpose].publicKey,readBackup:x.readOC};
   const copy=restore(args);
   try{
    const paths=Object.keys(x.readOC(id).backup.frame.patch).sort();
    a.deepEqual(copy.paths.sort(),paths);
    const data=paths.map(p=>{const v=copy.read(p);a.deepEqual(v,wire(get(before[purpose],p)),p);return v;});
    saved[id]??=digest(data);a.equal(digest(data),saved[id]);a.throws(()=>copy.read(idx));
    t.diagnostic([size,purpose,paths.length].join(' '));
   }finally{copy.close();}
  }
  a.equal(digest(x.db.load()),hash);
 }
});
for(const mode of ['alias','shared','prior','distinct'])test('F4 tercero '+mode,async t=>{
 const initial=await require('./helpers/oc-preparation-seed.cjs')(t,100,'demo-pagos123');
 await setup(initial);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'f4third-')),file=path.join(dir,'demo.sqlite');
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const opts={file,initial,kind:'v4-fictional',session:()=>({uid:'u',authUid:'u',sessionId:'f8-demo',accessVersion:1})};
 const third={id:mode==='distinct'?'555':'102',nombre:'Otro ficticio',activo:true};
  if(mode==='prior'||mode==='distinct'){
  const raw=initial.sisventas;
  raw.clientes.third=third;
  const directory=require('../cotizador/client-account-directory').prepare({clients:raw.clientes,index:raw.clientes_unificados_indice,structures:raw.clientes_unificados});
  require('./helpers/labor-ui-flow.cjs').apply(initial,directory);
 }
 try{await Point.seed(opts)}catch(e){if(mode!=='prior')throw e;a.match(e.message,/dependencias del cliente/);t.diagnostic('seed rejected '+e.message);return;}
 const api=Point.open(opts),db=DB.open(file);
 try{
  const ticket=api.preview();if(mode==='distinct'){const result=api.confirm(ticket);a.equal(result.status,'committed');a.deepEqual(db.point('sisventas/clientes/third'),third);return;}
  if(mode==='alias')db.mutate('sisventas/clientes/third',third);
  if(mode==='shared')db.mutate('sisventas/credenciales/102/exclusive',false);
  const hash=digest(db.load());
  let accepted=false;
  try{api.confirm(ticket);accepted=true;}catch(e){a.match(e.message,/F4_POINT_REVIEW/);}
  a.equal(accepted,false);a.equal(digest(db.load()),hash);a.equal(db.one(ticket.id),null);
 }finally{api.close();db.close();}
});
