'use strict';

function pdf(lines=['P1 - Precio unitario 12 ARS']){
 const stream='BT /F1 12 Tf 20 100 Td '+lines.map(line=>'('+line+') Tj 0 -15 Td').join(' ')+' ET';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  '<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'\nendstream'];
 let body='%PDF-1.4\n',offsets=[];
 objects.forEach((value,i)=>{offsets.push(Buffer.byteLength(body));body+=(i+1)+' 0 obj\n'+value+'\nendobj\n';});
 const xref=Buffer.byteLength(body);
 return Buffer.from(body+'xref\n0 6\n0000000000 65535 f \n'+offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+
  'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
}
module.exports=pdf;
