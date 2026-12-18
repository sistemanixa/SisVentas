'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const dir=process.env.SV_ARCA_PADRON||'/tmp/arca',dest=path.join(dir,'padron.idx'),width=52;
function valid(cuit){
 if(typeof cuit!=='string'||!/^\d{11}$/.test(cuit))return false;
 const n=11-[5,4,3,2,7,6,5,4,3,2].reduce((a,x,i)=>a+x*Number(cuit[i]),0)%11;
 return (n===11?0:n===10?9:n)===Number(cuit[10]);
}
function condicionIVA(iva,mono){
 if(iva==='AC'&&mono==='NI')return 'Responsable inscripto';
 if(iva==='EX'&&mono==='NI')return 'Exento';
 if(iva==='NA'&&mono==='NI')return 'No alcanzado';
 if((iva==='NI'||!iva)&&/^(?:[A-K]|BT|AP|AC|AL|AV|AT)$/.test(mono))return 'Monotributista';
 return '';
}
function lookup(cuit){
 if(!valid(cuit))throw Error('CUIT inválido');
 const fd=fs.openSync(dest,'r'),record=Buffer.alloc(width),stamp=Buffer.alloc(8),key=Buffer.from(cuit);
 try{
  const size=fs.fstatSync(fd).size;
  if((size-8)%width||fs.readSync(fd,stamp,0,8,0)!==8)throw Error('Índice inválido');
  const d=stamp.toString('ascii'),fecha=d.slice(6)+'/'+d.slice(4,6)+'/'+d.slice(0,4);
  let lo=0,hi=(size-8)/width-1;
  while(lo<=hi){
    const mid=Math.floor((lo+hi)/2);
    if(fs.readSync(fd,record,0,width,8+mid*width)!==width)throw Error('Lectura incompleta');
    const cmp=record.compare(key,0,11,0,11);
    if(cmp<0)lo=mid+1;
    else if(cmp>0)hi=mid-1;
    else{
     const field=(a,b)=>record.toString('latin1',a,b).trim();
     const impuestos={AC:'Activo',NI:'No inscripto',EX:'Exento',NC:'No corresponde',NA:'No alcanzado',XN:'Exento no alcanzado',AN:'Activo no alcanzado'};
     const flag=v=>v==='S'?'Sí':v==='N'?'No':'Sin dato';
     const mono=field(45,47);
     return {fecha,datos:{razonSocial:field(11,41),condicionImpositiva:condicionIVA(field(43,45),mono),ganancias:impuestos[field(41,43)]||'Sin dato',iva:impuestos[field(43,45)]||'Sin dato',
       monotributo:mono==='NI'?'No inscripto':mono?'Categoría '+mono:'Sin dato',sociedad:flag(field(47,48)),empleador:flag(field(48,49))}};
    }
  }
  return {fecha,datos:null};
 }finally{fs.closeSync(fd)}
}
module.exports={lookup};
