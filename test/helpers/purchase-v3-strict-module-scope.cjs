'use strict';
const path=require('node:path'),Module=require('node:module');
module.exports=function install(rawRoot){
 if(!rawRoot||!path.isAbsolute(rawRoot))throw Error('Se requiere una raíz RAW explícita.');
 const root=path.resolve(rawRoot),normal=p=>process.platform==='win32'?p.toLowerCase():p,inside=p=>normal(p)===normal(root)||normal(p).startsWith(normal(root+path.sep)),original=Module._resolveFilename,loaded=new Set();
 function resolve(request,parent,isMain,...rest){const file=original.call(this,request,parent,isMain,...rest);if(parent?.filename&&inside(parent.filename)&&typeof file==='string'&&path.isAbsolute(file)){if(!inside(file)&&!file.split(path.sep).includes('node_modules'))throw Error('Dependencia RAW fuera de la clausura: '+path.basename(file));if(inside(file))loaded.add(path.relative(root,file));}return file;}
 Module._resolveFilename=resolve;
 return{loaded,close(){if(Module._resolveFilename!==resolve)throw Error('El resolver RAW cambió durante el ensayo.');Module._resolveFilename=original;}};
};
