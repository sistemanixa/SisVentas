'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const DTO=require('../cotizador/commercial-models/purchase-simulator-dto.v1');
const planner=require('../js/modules/exterior-preparation');
const exporter=require('../js/core/purchase-order-export.v1');
const {exterior}=require('../js/core/product-picker-bindings');

test('la preparación conserva oferta y referencia verificadas al guardar, reabrir y exportar',()=>{
  const line=exterior({selection:{productKey:'p',offerKey:'oferta1'},code:'P',name:'Producto',unit:'Unidad',quote:{amount:23.75,currency:'USD'}},{
    providerKey:'py',providerName:'Proveedor PY',method:'exterior',priceDate:'2026-12-08',converted:false,
    offerLink:'https://fixture.invalid/original',offerCode:'PY-52',
    localReference:{amount:42000,currency:'ARS',providerKey:'ar',providerName:'Proveedor AR',priceDate:'2026-12-08'}
  });
  const historical={key:'old',productKey:'old',code:'OLD',description:'Histórico',providerKey:'py',provider:'Proveedor PY',
    agreed:17.25,qty:1,method:'exterior',destination:'stock',reference:{providerKey:'py',amount:16,currency:'USD'}};
  const captured={...line,key:'extra-1',localReference:{...line.localReference,capturedAt:123,capturedBy:'fixture'}};
  const source={version:6,parameters:{},complete:false,rows:[],extras:[historical,captured]};
  DTO.validate(source);
  const saved=JSON.parse(JSON.stringify(source));
  const catalog=[{key:'p',providers:[{proveedorKey:'py',url:'https://fixture.invalid/changed',usd:100,codigoProveedor:'CHANGED'}]}];
  const draft=planner.initialize({rows:[],saved,catalog});
  assert.equal(draft.extras[0].agreed,17.25);
  assert.deepEqual(draft.extras[1].localReference,captured.localReference);
  assert.equal(draft.extras[1].offerKey,'oferta1');
  const order=planner.orderForExport(draft,'Compra',catalog);
  assert.equal(order.rows[1].unitPrice,23.75);
  assert.match(exporter.plainText(order),/PY-52/);
  assert.match(exporter.plainText(order),/https:\/\/fixture.invalid\/original/);
  assert.doesNotMatch(exporter.plainText(order),/CHANGED|\/changed/);
  assert.throws(()=>DTO.validate({...source,extras:[{...captured,offerLink:'x'.repeat(2049)}]}),{
    code:'SV_PURCHASE_SIMULATOR_DTO',path:'simuladorParaguay.extras[0].offerLink'
  });
});
