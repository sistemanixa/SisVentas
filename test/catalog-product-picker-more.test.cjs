'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
test('Distribuidora conserva filtros y permite elegir después del resultado 160',()=>{
 function element(){
  const fields=new Map();
  return {style:{},value:'',children:[],setAttribute(){},showModal(){},close(){},focus(){},addEventListener(){},
   querySelector(name){if(!fields.has(name))fields.set(name,element());return fields.get(name);},
   append(...nodes){for(const n of nodes){n.parentNode=this;this.children.push(n);}},
   remove(){const p=this.parentNode;p.children=p.children.filter(n=>n!==this);this.parentNode=null;},
   replaceChildren(){for(const n of this.children)n.parentNode=null;this.children=[];}};
 }
 const document={body:element(),createElement:element,addEventListener(){}};
 const window={document,location:{href:'https://fixture.invalid/'},addEventListener(){}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/modules/catalog-product-picker'),'utf8'),{document,window,URL});
 const products=Array.from({length:162},(_,id)=>({id,name:'Producto '+id,brand:id?'A':'B',usd:10}));
 const chosen=[];
 window.SVCatalogProductPicker.open({products,onSelect:id=>chosen.push(id)});
 const dialog=document.body.children[0],list=dialog.querySelector('[role=list]'),brand=dialog.querySelector('select');
 const stale=list.children.at(-1);
 a.equal(stale.textContent,'Ver más productos');
 brand.value='A';brand.onchange();stale.onclick();
 a.equal(list.children.length,81);
 list.children.at(-1).onclick();a.equal(list.children.length,161);
 list.children.at(-1).onclick();a.equal(list.children.length,161);
 const last=list.children.at(-1).children[0];last.onclick();last.onclick();
 a.deepEqual(chosen,[161]);
});
