'use strict';
const fs=require('node:fs'),vm=require('node:vm'),test=require('node:test'),a=require('node:assert/strict');
const host=fs.readFileSync(require.resolve('../js/modules/collections-indexed-host.v1.js'),'utf8');
const Reader=require('../js/core/commercial-pages-reader.v1.js');
const money=require('../js/core/commercial-money.v1.js');
async function run(record,linked=true,cents=2000){
 const db={},auth={uid:'u'},row={key:'p',saleNumber:'V1',saleKey:linked?'s':'',amountCents:cents,cancelled:false};
 const config={ready:true,schema:1,generation:'g',nativeCollectionsReady:true,nativeCollectionsSchema:1};
 const data={sv_commercial_pages_config:config,'sv_commercial_pages/v1/coverage':{...config,revision:1},
  'sv_commercial_pages/v1/records/collection/s':{key:'s',number:'V1',totalCents:10000,paidCents:cents,nativeSchema:1},
  'sisventas/pagos/p':record,'sv_commercial_pages/v1/records/payments/p':row};
 const sdk=Reader.create({capture:()=>({db,uid:'u',auth,role:'admin',canReadPayments:true,route:'cobranzas'}),
  sdk:{ref:(_,path)=>path,get:async path=>({val:()=>data[path]})}});
 const document={hidden:false,getElementById:()=>null},notes=[],shown=[];
 const root={document,SVCommercialMoney:money,SVCommercialPagesHost:{},_svPaginaDesdeRuta:()=> 'cobranzas',
  fbDB:db,currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:auth},permisoModulo:()=>true,
  svPuedeLeerDominio:()=>true,notify:m=>notes.push(m),imprimirRecibo:()=>shown.push(root._ultimoPago.monto)};
 const action=vm.runInNewContext(host.slice(0,host.indexOf('root.SVCollectionsIndexedHost='))+
  'bootReady=enabled=true;bootContext=capture();state={revision:1,rows:[row]};reader=sdk;return action;})(window);',{window:root,document,row,sdk});
 const before=structuredClone(record),button={isConnected:true,setAttribute(){},removeAttribute(){}};
 await action('receipt','p',button);
 a.deepEqual(record,before);a.equal(button.disabled,false);
 return {root,shown,notes};
}
for(const total of [true,false])for(const field of ['fbKey','ventaGeneradaFbKey','ventaOrigenFbKey','idVenta','venta','monto']){
 test('Original distinto · '+field+' · total histórico '+total,async()=>{
  const f=await run({venta:'V1',ventaId:'V1',ventaFbKey:'s',monto:20,...(total?{totalVenta:100}:{}),[field]:field==='monto'?77:'ajeno'});
  a.deepEqual(f.shown,[]);a.equal(f.root._ultimoPago,undefined);a.match(f.notes[0],/no coincide/);
 });
}
for(const [name,record,linked,cents] of [
 ['V3 sólo número',{venta:'V1',monto:20},false,2000],
 ['V3 importe',{venta:'V1',importe:'20.25'},false,2025],
 ['V3 centavos',{ventaId:'V1',ventaFbKey:'s',monto:1.005},true,101],
 ['V3 clave sin número en original',{ventaFbKey:'s',monto:20},true,2000],
 ['V3 sin venta descriptiva',{ventaId:'V1',ventaFbKey:'s',totalVenta:100,monto:20},true,2000]
])test(name,async()=>{
 const f=await run(record,linked,cents);
 a.deepEqual(f.shown,[record.monto??record.importe],f.notes.join());
 a.equal(f.root._ultimoPagoVigente(),true);
 f.root._ultimoPago.monto=77;a.equal(f.root._ultimoPagoVigente(),false);
});
