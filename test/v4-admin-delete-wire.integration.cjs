'use strict';
const host=process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if(!host||process.env.SV_V4_DELETE_EXCLUSIVE!=='demo-v4-delete-lab')throw Error('Requiere laboratorio exclusivo de Seguridad');
require('./helpers/admin-delete-wire.cjs').suite(host);
