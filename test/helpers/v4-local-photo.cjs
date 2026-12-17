'use strict';
// Synthetic 1x1 PNG. Use the app's real attachment module, replacing only the DOM file reader.
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../../js/core/image-attachment-standard.js'),'utf8');
const data='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
function photo(name='prueba.png'){return new File([Buffer.from(data.split(',')[1],'base64')],name,{type:'image/png'});}
function mount(context){
 class FileReader{
  async readAsDataURL(file){
   const encoded=Buffer.from(await file.arrayBuffer()).toString('base64');
   this.onload({target:{result:'data:'+file.type+';base64,'+encoded}});
  }
 }
 Object.assign(context,{FileReader,setTimeout,clearTimeout,structuredClone});
 vm.runInContext(source,context);
}
module.exports={mount,data,photo};
