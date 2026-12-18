'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const dir=process.env.SV_ARCA_PADRON||__dirname,dest=path.join(dir,'padron.idx'),width=52;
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
     return {fecha,advertencias:['Padrón público ARCA del '+fecha+'. Verificá los datos antes de guardar.'],datos:{cuit,razonSocial:field(11,41),condicionImpositiva:condicionIVA(field(43,45),mono),ganancias:impuestos[field(41,43)]||'Sin dato',iva:impuestos[field(43,45)]||'Sin dato',
       monotributo:mono==='NI'?'No inscripto':mono?'Categoría '+mono:'Sin dato',sociedad:flag(field(47,48)),empleador:flag(field(48,49))}};
    }
  }
  return {fecha,datos:null};
 }finally{fs.closeSync(fd)}
}
module.exports={lookup};

function install(filename){
 const zip=fs.readFileSync(filename), offset=zip.readUInt32LE(0)===0x08074b50?4:0;
 if(zip.readUInt32LE(offset)!==0x04034b50||zip.readUInt16LE(offset+8)!==8||zip.readUInt32LE(zip.length-22)!==0x06054b50||zip.readUInt16LE(zip.length-12)!==1)throw Error('Formato ZIP no admitido');
 const start=offset+30,end=start+zip.readUInt16LE(offset+26);
 const date=zip.toString('ascii',start,end).match(/\.(20\d{6})\.tmp$/)?.[1];
 if(!date||!Number.isFinite(Date.parse(date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6)+'T00:00:00Z')))throw Error('Fecha ausente');
 const data=z.inflateRawSync(zip.subarray(end+zip.readUInt16LE(offset+28)),{maxOutputLength:750000000});
 if(z.crc32(data)!==zip.readUInt32LE(offset+14)||data.length%width||data.length<width*1000000)throw Error('Padrón incompleto');
 let prev=-1;
 for(let i=0;i<data.length;i+=width){
   let key=0;
   for(let j=i;j<i+11;j++){const d=data[j]-48;if(d<0||d>9)throw Error('CUIT de longitud inesperada');key=key*10+d;}
   if(key<=prev||data[i+51]!==10)throw Error('El padrón cambió de orden o formato');
   prev=key;
 }
 if(fs.existsSync(dest)){
  const fd=fs.openSync(dest,'r'),stamp=Buffer.alloc(8);
  try{fs.readSync(fd,stamp,0,8,0)}finally{fs.closeSync(fd)}
  if(date<stamp.toString()||data.length+8<fs.statSync(dest).size*0.95)throw Error('Revisar fecha o cobertura antes de actualizar');
 }
 const next=dest+'.'+process.pid+'.tmp';
 const fd=fs.openSync(next,'wx',0o600);
 try{fs.writeFileSync(fd,date);fs.writeFileSync(fd,data);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
 fs.renameSync(next,dest);
 console.log('Padrón verificado',date,data.length/width);
}
async function preparar(){
 const filename=path.join(dir,'padron-descarga.zip');
 const r=await fetch('https://www.afip.gob.ar/genericos/cInscripcion/archivos/apellidoNombreDenominacion.zip',{redirect:'error',signal:AbortSignal.timeout(120000)});
 if(!r.ok||Number(r.headers.get('content-length'))>140000000)throw Error('No se obtuvo el padrón de ARCA');
 const fd=fs.openSync(filename,'wx',0o600);
 try{
  let bytes=0;
  for await(const chunk of r.body){bytes+=chunk.length;if(bytes>140000000)throw Error('ZIP excesivo');fs.writeFileSync(fd,chunk)}
 }finally{fs.closeSync(fd)}
 try{install(filename)}finally{fs.unlinkSync(filename)}
}
if(process.argv[1]&&path.resolve(process.argv[1])===__filename)preparar().catch(e=>{console.error(e.message,e.cause?.code||'');process.exitCode=1});
