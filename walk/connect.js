const el = id => document.getElementById(id);
// Service paths are deliberately same-origin. A standalone file never uploads.
let service=null;
if(['http:','https:'].includes(location.protocol)){
  try{
    const reply=await fetch('/mapper-api/routes',{cache:'no-store',signal:AbortSignal.timeout(4500)});
    if(reply.ok)service=await reply.json();
    else if(reply.status!==404)service={routes:{}};
  } catch{service={routes:{}};}
}
function staffHeaders(code){
  if(service?.local_staff)return {'X-Mapper-Local':'1'};
  return {Authorization:'Bearer '+code};
}
let handoffId=0,expiryTimer;
function resetHandoff(){
  handoffId++;clearTimeout(expiryTimer);
  el('phoneLink').hidden=true;el('phoneLink').removeAttribute('href');
  el('phoneQR').removeAttribute('src');
  el('makeQr').disabled=false;
  el('shareNote').textContent=service?.loopback?'Local preview only. A phone needs a reachable HTTPS address.':'';
}
if(service){
  el('handoff').hidden=!Object.keys(service.routes).length;
  el('pGemini').hidden=!service.vision;
  el('pAccess').closest('label').hidden=!!service.local_staff;
  for(const id of ['target','plan','staff'])el(id).addEventListener(id==='target'?'change':'click',resetHandoff);
  resetHandoff();
  el('makeQr').onclick=async()=>{
    resetHandoff();
    const id=handoffId;
    el('makeQr').disabled=true;
    try{
      const response=await fetch('/mapper-api/breadcrumbs',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({destination:el('target').value,revision:fixture.revision}),signal:AbortSignal.timeout(8000)});
      if(!response.ok)throw Error();
      const ticket=await response.json();
      if(id!==handoffId)return;
      el('phoneQR').src=ticket.qr;
      el('phoneLink').href=ticket.url;
      el('phoneLink').hidden=false;
      el('shareNote').textContent=service.loopback?'Local preview only. Test the link here.':
        'Scan with your camera. The link expires at '+new Date(ticket.expires*1000).toLocaleTimeString()+'.';
      expiryTimer=setTimeout(resetHandoff,Math.max(0,Math.min(300000,ticket.expires*1000-Date.now())));
    }catch{if(id===handoffId)el('shareNote').textContent='Cannot share this route. Refresh and check with reception.';}
    finally{if(id===handoffId)el('makeQr').disabled=false;}
  };
}
