'use strict';
function wsfe(issue){
 return {estado:async()=>({cuit:'20111111112',conectado:true,ultimos:{1:122,6:122,3:122,8:122}}),emitir:async req=>{
  const d=req.FeDetReq.FECAEDetRequest;
  const result=await issue(req);
  if(!result)return {};
  return {FeCabResp:{...req.FeCabReq,Resultado:result.Resultado},FeDetResp:{FECAEDetResponse:{...d,...result}}};
 }};
}
module.exports=wsfe;
