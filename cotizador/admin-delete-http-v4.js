'use strict';
// Handler aislado. El anfitrión decide si escucha en loopback.
function handler(lab){
 return async(req,res)=>{
  res.setHeader('Content-Type','application/json');
  res.setHeader('Cache-Control','no-store');
  try{
   if(req.socket.remoteAddress!=='127.0.0.1'||req.method!=='POST'||req.url!=='/'||
    req.headers['content-type']!=='application/json'||!req.headers.authorization)throw Error();
   let size=0;
   const parts=[];
   for await(const part of req){
    if((size+=part.length)>32768)throw Error();
    parts.push(part);
   }
   const body=JSON.parse(Buffer.concat(parts));
   if(Object.keys(body).sort().join(',')!=='action,payload')throw Error();
   const value=await lab.dispatch(req.headers.authorization,body.action,body.payload);
   res.end(JSON.stringify(value));
  }catch{
   res.writeHead(409);
   res.end('{}');
  }
 };
}
module.exports={handler};
