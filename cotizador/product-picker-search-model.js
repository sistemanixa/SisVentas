'use strict';
const {createHash}=require('node:crypto');
const ROOT='sv_product_picker_search/v1',STOP=/^(de|del|la|las|el|los|con|y|para|un|una)$/;
const FIELDS=Object.freeze(['principales','todo','nombre','marca','codigo','descripcion','proveedor','categoria']);
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const plain=v=>!!v&&Object.getPrototypeOf(v)===Object.prototype;
const normalize=v=>String(v??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim();
function canonical(v){if(v==null)return'null';if(Array.isArray(v))return'['+v.map(canonical).join(',')+']';if(typeof v==='object')return'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';return JSON.stringify(v);}
const digest=v=>createHash('sha256').update(canonical(v)).digest('hex');
const fail=message=>Object.assign(Error(message),{statusCode:409,code:'SV_PRODUCT_PICKER_REVIEW'});
const active=p=>!!p&&p.activo!==false&&p.activo!==0&&String(p.activo).toLowerCase()!=='false'&&String(p.estado||'').trim().toLowerCase()!=='inactivo'&&!p.eliminado;
function texts(p){
 const offers=Array.isArray(p.proveedores)?p.proveedores:[],providers=offers.map(o=>o&&(o.nombre||o.proveedor||o.name||o.url)||'');if(p.proveedor)providers.push(p.proveedor);if(p.proveedorNombre)providers.push(p.proveedorNombre);
 return {principales:[p.codigo,p.sku,p.nombre,p.marca,p.proveedor,p.proveedorNombre,...offers.map(o=>o&&(o.nombre||o.proveedor||o.name)||'')].join(' '),todo:[p.codigo,p.sku,p.nombre,p.descripcion,p.catalogoDescripcion,p.marca,p.categoria,p.catId,p.proveedor,p.proveedorNombre,providers.join(' ')].join(' '),nombre:p.nombre||p.descripcion||'',marca:p.marca||'',codigo:[p.codigo,p.sku].join(' '),descripcion:[p.descripcion,p.catalogoDescripcion].join(' '),proveedor:providers.join(' '),categoria:p.categoria||p.catId||''};
}
function labor(p){return p.esManoDeObra===true||p.esManoDeObra===1||normalize(p.esManoDeObra)==='true'||p.esManoObra===true||p.esManoObra===1||normalize(p.esManoObra)==='true'||normalize(p.categoria||p.catId||p.tipoProducto).includes('mano de obra')||/^mano de obra\b/.test(normalize(p.nombre||p.descripcion));}
function survey(p,kind){const re={central:/\bcentral\b|\b(panel|placa)\b.*(garnet|alonso|pc[- ]|alarma)|kit alarma|hub.*inalambrico/,comunicador:/\bcomunicador\b|\bip-500/,grabador:/\bnvr\b|\bdvr\b/}[kind];if(!re)throw fail('Tipo de relevamiento no reconocido.');const name=normalize(p.nombre||p.descripcion),cat=normalize(p.categoria);if(!p||p.activo===false||p.eliminado||/instalacion|configuracion|mano de obra/.test(cat+' '+name)||!re.test(name))return false;if(kind==='central'&&/gabinete para|fuente|sirena|expansor|receptor|comunicador 4g/.test(name))return false;if(kind==='comunicador'&&/panel|kit alarma/.test(name))return false;if(kind==='grabador'&&/disco|fuente|soporte|accesorio|balun/.test(name))return false;return true;}
function project(productKey,p){
 if(!key(productKey))throw fail('Identidad de producto inválida.');if(p==null)return null;if(!plain(p))throw fail('Producto ilegible.');
 const fields=Object.fromEntries(Object.entries(texts(p)).map(([k,v])=>[k,normalize(v)]));
 if(Buffer.byteLength(canonical(fields))>16384)throw fail('El texto del producto excede el índice acotado.');
 const code=String(p.codigo||p.cod||p.id||productKey),name=String(p.nombre||p.descripcion||p.codigo||'');if(!code||!name||code.length>256||name.length>256)throw fail('Falta identidad visible del producto.');
 const unit=String(p.unidad||'Unidad');if(!unit||unit.length>256)throw fail('Unidad inválida.');
 return {schema:1,productKey,code,name,unit,active:active(p),labor:labor(p),category:String(p.categoria||'').trim().toUpperCase(),brand:String(p.marca||'').trim().toUpperCase(),fields,sourceHash:digest(p),survey:{central:survey(p,'central'),comunicador:survey(p,'comunicador'),grabador:survey(p,'grabador')}};
}
function grams(row){const out=new Set();if(row?.active)for(const value of Object.values(row.fields))for(let i=0;i+3<=value.length;i++)out.add(Buffer.from(value.slice(i,i+3),'utf8').toString('hex'));if(out.size>4096)throw fail('El producto excede el número acotado de términos.');return [...out].sort();}
function query(value){if(typeof value!=='string'||value.length>160||/[\u0000-\u001f\u007f]/.test(value))throw fail('Búsqueda inválida.');const normalized=normalize(value),terms=normalized.split(' ').filter(t=>t&&!STOP.test(t));if(!normalized||!terms.length)return{terms:[],gram:null};const anchor=terms.find(t=>t.length>=3);if(!anchor)throw fail('Escribí al menos 3 caracteres de nombre o código.');return{terms,gram:Buffer.from(anchor.slice(0,3),'utf8').toString('hex')};}
function matches(row,q,{field='principales',category='',brand=''}={}){if(!FIELDS.includes(field))throw fail('Campo de búsqueda inválido.');return row?.active===true&&(!category||row.category===category.trim().toUpperCase())&&(!brand||row.brand===brand.trim().toUpperCase())&&q.terms.every(t=>row.fields[field].includes(t));}
function diff({productKey,before,after}){const a=project(productKey,before),b=project(productKey,after),old=grams(a),next=grams(b),patch={};patch[ROOT+'/rows/'+productKey]=b?.active?b:null;for(const g of new Set([...old,...next]))patch[ROOT+'/grams/'+g+'/'+productKey]=next.includes(g)?true:null;return{patch,row:b,oldGrams:old,newGrams:next};}
module.exports=Object.freeze({ROOT,FIELDS,key,plain,normalize,canonical,digest,texts,active,labor,survey,project,grams,query,matches,diff});
