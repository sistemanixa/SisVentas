// Sólo para las pruebas de OT con transporte en memoria.
module.exports = async function verifyCoverage({provider, database, actor, cutId}) {
 return {schema:1, provider, database, actor, cutId, contractHash:'a'.repeat(64),
  cases:{delivery:true, shortage:true, absentStock:true, undoDelivery:true, undoRegularized:true, undoAudit:true}};
};
