'use strict';
// Narrow OLD authority before typed S3 grants. No new grant, index or protocol flag.
const closed=x=>x===undefined||x===false||x==='false',and=xs=>'('+xs.join(' && ')+')',or=xs=>'('+xs.join(' || ')+')';
const child=(n,p)=>n+'.child('+p+')',field=(n,p)=>child(n,JSON.stringify(p));
const internal="(auth != null && auth.token.svLaborService === true && auth.uid === 'sv-labor-service')";
const validKey=(node,min=1)=>and([node+'.isString()',node+'.val().matches(/^[-A-Za-z0-9_]{'+min+',160}$/)',...['constructor','prototype','__proto__'].map(k=>node+'.val() !== '+JSON.stringify(k))]);
function listInvariant(sourcePath,post,targetPath=sourcePath){
 const before=child('root',sourcePath),after=child(post,targetPath),marker=field(before,'exteriorCloseOperationId');
 return or([internal,'!'+validKey(marker,8),and([after+'.exists()',field(after,'exteriorCloseOperationId')+'.isString()',field(after,'exteriorCloseOperationId')+'.val() === '+marker+'.val()',field(before,'estado')+'.isString()',field(after,'estado')+'.isString()',field(after,'estado')+'.val() === '+field(before,'estado')+'.val()'])]);
}
function saleInvariant(sourcePath,post){
 const before=child('root',sourcePath),after=child(post,sourcePath),pointer=field(before,'listaMaterialesId');
 const linked="root.child('sisventas/listas_materiales').child("+pointer+'.val())';
 const protectedOld=and([field(before,'compraEstado')+".val() === 'cerrada'",validKey(pointer),validKey(field(linked,'exteriorCloseOperationId'),8)]);
 return or([internal,'!'+protectedOld,and([after+'.exists()',field(after,'compraEstado')+".val() === 'cerrada'",field(after,'listaMaterialesId')+'.val() === '+pointer+'.val()'])]);
}

const hash=text=>require('node:crypto').createHash('sha256').update(text).digest('hex');
const SALES_COLLECTION_GRANT_SHA256='3efb118eadbb912bfef672d5e7ff0e0112162a7097a740827bd858cd1ef4bdc2';
function rebaseSnapshots(source,parents=1){
 if(typeof source!=='string'||!Number.isInteger(parents)||parents<0||parents>16)throw Error('Invalid snapshot rebase');
 let out='',i=0,regexAllowed=true,last='';const suffix='.parent()'.repeat(parents);
 while(i<source.length){
  const ch=source[i],next=source[i+1];
  if(/\s/.test(ch)){out+=ch;i++;continue;}
  if(ch==='"'||ch==="'"){
   const start=i++,quote=ch;let done=false;
   while(i<source.length){if(source[i]==='\\'){i+=2;continue;}if(source[i++]===quote){done=true;break;}}
   if(!done)throw Error('Unclosed string in reviewed grant');out+=source.slice(start,i);regexAllowed=false;last='literal';continue;
  }
  if(ch.charCodeAt(0)===96)throw Error('Template literals are not supported in Rules grants');
  if(ch==='/'&&next==='/'){const start=i;i=source.indexOf('\n',i+2);if(i<0)i=source.length;out+=source.slice(start,i);continue;}
  if(ch==='/'&&next==='*'){const end=source.indexOf('*/',i+2);if(end<0)throw Error('Unclosed comment in reviewed grant');out+=source.slice(i,end+2);i=end+2;continue;}
  if(ch==='/'&&regexAllowed){
   const start=i++;let bracket=false,done=false;
   while(i<source.length){const c=source[i++];if(c==='\\'){i++;continue;}if(c==='[')bracket=true;else if(c===']')bracket=false;else if(c==='/'&&!bracket){done=true;break;}}
   if(!done)throw Error('Unclosed regex in reviewed grant');while(i<source.length&&/[A-Za-z]/.test(source[i]))i++;out+=source.slice(start,i);regexAllowed=false;last='literal';continue;
  }
  if(/[A-Za-z_$]/.test(ch)){
   const start=i++;while(i<source.length&&/[A-Za-z0-9_$]/.test(source[i]))i++;const word=source.slice(start,i);let end=i;while(end<source.length&&/\s/.test(source[end]))end++;
   const property=last==='.'||((last==='{'||last===',')&&source[end]===':');out+=!property&&(word==='data'||word==='newData')?word+suffix:word;
   regexAllowed=['typeof','void','delete','return','case','in','instanceof','new','throw'].includes(word);last=word;continue;
  }
  if(/[0-9]/.test(ch)){const match=/^[0-9]+(?:\.[0-9]*)?(?:[eE][+-]?[0-9]+)?/.exec(source.slice(i));out+=match[0];i+=match[0].length;regexAllowed=false;last='number';continue;}
  out+=ch;i++;regexAllowed=![')',']','.'].includes(ch);last=ch;
 }
 return out;
}
function hoistReviewedSalesCollection(r){
 const parent=r?.sisventas?.ventas;if(!parent||closed(parent['.write']))return null;
 const current=parent['.write'];if(typeof current!=='string')throw Error('Ancestro de cierre exterior concede escritura no revisada: sisventas/ventas');
 const suffix=') && '+internal,already=current.startsWith('(')&&current.endsWith(suffix),original=already?current.slice(1,-suffix.length):current;
 if(hash(original)!==SALES_COLLECTION_GRANT_SHA256)throw Error('Ancestro de cierre exterior concede escritura no revisada: sisventas/ventas');
 const bindings=Object.keys(parent).filter(k=>k.startsWith('$'));if(bindings.length!==1)throw Error('Colección de ventas revisada no acotada');
 const rebased=rebaseSnapshots(original,1);
 for(const [name,row]of Object.entries(parent))if(!name.startsWith('.')&&row&&typeof row==='object'){
  if(already){if(typeof row['.write']!=='string'||!row['.write'].includes(rebased))throw Error('Falta la autoridad de colección rebasada en registro');}
  else row['.write']='('+(row['.write']??'false')+') || ('+rebased+')';
 }
 parent['.write']='('+original+') && '+internal;
 return parent['.write'];
}
function protectLegacy(input){
 const out=structuredClone(input),r=out?.rules,reviewedSalesParent=hoistReviewedSalesCollection(r);
 const ancestors=[[],['sisventas'],['sisventas','ventas'],['sisventas','listas_materiales'],['sisventas','compras_resumen'],['sisventas','compras_resumen','listas_materiales']];
 for(const parts of ancestors){const node=parts.reduce((n,k)=>n?.[k],r);if(!node||typeof node!=='object'||!closed(node['.write'])&&!(parts.join('/')==='sisventas/ventas'&&reviewedSalesParent!==null&&node['.write']===reviewedSalesParent))throw Error('Ancestro de cierre exterior concede escritura: '+parts.join('/'));}
 const bases=[{parts:['sisventas','ventas'],kind:'sale'},{parts:['sisventas','listas_materiales'],kind:'list'},{parts:['sisventas','compras_resumen','listas_materiales'],kind:'mirror'}];
 const path=parts=>parts.map(k=>k.startsWith('$')?k:JSON.stringify(k)).join(" + '/' + ");
 for(const base of bases){
  const parent=base.parts.reduce((n,k)=>n[k],r),bindings=Object.keys(parent).filter(k=>k.startsWith('$'));if(bindings.length!==1)throw Error('Colección de cierre exterior no acotada: '+base.parts.join('/'));
  // Literal record siblings must not retain a parallel unwrapped grant either.
  for(const [recordKey,record]of Object.entries(parent)){
   if(recordKey.startsWith('.')||!record||typeof record!=='object')continue;
   const targetParts=[...base.parts,recordKey],targetPath=path(targetParts),sourcePath=path(['sisventas',base.kind==='sale'?'ventas':'listas_materiales',recordKey]);
   function walk(node,depth){
    if(!closed(node['.write'])){
     if(typeof node['.write']!=='string'&&node['.write']!==true)throw Error('Admisión legacy no reconocida');
     const post='newData'+'.parent()'.repeat(depth),gate=base.kind==='sale'?saleInvariant(sourcePath,post):base.kind==='mirror'?and([listInvariant(sourcePath,post,targetPath),or([validKey(field(child('root',sourcePath),'exteriorCloseOperationId'),8),listInvariant(targetPath,post)])]):listInvariant(sourcePath,post);
     if(!node['.write'].toString().endsWith(' && '+gate))node['.write']='('+node['.write']+') && '+gate;
    }
    for(const [name,next]of Object.entries(node))if(!name.startsWith('.')&&next&&typeof next==='object')walk(next,depth+1);
   }
   walk(record,targetParts.length);
  }
 }
 return out;
}
module.exports=Object.freeze({protectLegacy,listInvariant,saleInvariant,internal,rebaseSnapshots,SALES_COLLECTION_GRANT_SHA256});
