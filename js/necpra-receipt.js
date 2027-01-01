// Draws a customer's order receipt as an image and saves it to the phone. Works offline.
async function downloadReceipt(o){
  const money=n=>'KSh '+Number(n).toLocaleString('en-KE',{minimumFractionDigits:2});
  const W=720,H=500+o.items.length*56,c=document.createElement('canvas');c.width=W;c.height=H;
  const x=c.getContext('2d');
  const text=(t,px,py,size,color,bold,align)=>{x.font=(bold?'bold ':'')+size+'px sans-serif';x.fillStyle=color||'#14211c';x.textAlign=align||'left';x.fillText(String(t),px,py)};
  const rule=py=>{x.fillStyle='#dde5e1';x.fillRect(32,py,W-64,2)};
  x.fillStyle='#fff';x.fillRect(0,0,W,H);x.fillStyle='#047857';x.fillRect(0,0,W,130);
  text(String(o.shopName||'Duka').slice(0,34),32,60,34,'#fff',true);
  const paid=o.status==='confirmed'||o.status==='collected';
  text(paid?'RECEIPT':'ORDER (payment not confirmed)',32,100,22,'#fff');
  text(new Date(o.createdAt).toLocaleString('en-KE'),32,170,20,'#5d6b65');
  text('Pickup code: '+o.pickupCode,W-32,170,20,'#14211c',true,'right');
  let y=225;
  text('Product',32,y,20,'#5d6b65',true);text('Qty',400,y,20,'#5d6b65',true,'right');text('Price',540,y,20,'#5d6b65',true,'right');text('Amount',W-32,y,20,'#5d6b65',true,'right');
  rule(y+14);y+=58;
  for(const i of o.items){
    text(String(i.name).slice(0,26),32,y,21);text(i.qty,400,y,21,null,false,'right');
    text(Number(i.price).toLocaleString('en-KE'),540,y,21,null,false,'right');text(money(i.lineTotal),W-32,y,21,null,false,'right');y+=56;
  }
  rule(y-24);y+=16;
  const row=(k,v,b)=>{text(k,400,y,b?28:21,null,b);text(v,W-32,y,b?28:21,null,b,'right');y+=44};
  row('Subtotal',money(o.subtotal));if(o.discount>0)row('Discount','- '+money(o.discount));row('TOTAL',money(o.total),true);
  if(o.mpesaReceipt)text('M-PESA code: '+o.mpesaReceipt,32,y+10,20);
  text('Thank you for shopping with us',W/2,H-30,20,'#5d6b65',false,'center');
  const url=c.toDataURL('image/png'),name='receipt-'+o.pickupCode+'.png';
  const cap=window.Capacitor;
  if(cap&&cap.isNativePlatform&&cap.isNativePlatform()){
    await cap.Plugins.NecpraReceipt.save({fileName:name,data:url.split(',')[1]});
    alert('Receipt saved');
  }else{const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove()}
}
