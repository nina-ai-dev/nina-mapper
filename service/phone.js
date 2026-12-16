'use strict';
const byId=id=>document.getElementById(id);
const show=(key,value)=>byId(key).textContent=value;
const motion=browserMotion();
let ticket=location.hash.slice(1);
history.replaceState(null,'',location.pathname);
let route,index=0,deadline=0,count=0,pulse,turn,started=false,noSignal,version=0,checking=false,lastCheck=0;
function pause(message){
  motion.stop();clearTimeout(noSignal);started=false;
  show('motion','Start motion');
  show('status',message||'Confirm each landmark yourself. Motion estimates stay on your phone.');
}
function closeTrip(){
  version++;pause();ticket='';route=null;deadline=0;
  byId('trip').hidden=true;
  show('expiry','');
  show('notice','This route is unavailable or expired. Ask reception for a new QR code.');
}
function clock(){
  if(!deadline)return;
  const seconds=Math.ceil((deadline-Date.now())/1000);
  if(seconds<=0)return closeTrip();
  show('expiry',Math.floor(seconds/60)+'m '+String(seconds%60).padStart(2,'0')+'s left');
}
async function check(){
  if(checking||!ticket)return false;
  checking=true;
  const start=Date.now(),tag=version;
  try{
    const r=await fetch('/mapper-api/resolve',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ticket}),signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error();
    const data=await r.json();
    if(tag!==version)return false;
    deadline=Math.min(deadline||Infinity,start+data.remaining*1000);
    if(deadline<=Date.now())throw Error();
    if(!route){
      route=data;show('destination',route.destination);
      show('notice',route.demo?'Example office · Practice route':'');
      for(const s of route.stops){
        byId('track').append(document.createElement('span'));
        const li=document.createElement('li');
        li.textContent=s.label+' · '+s.building+' / '+s.floor;
        byId('stops').append(li);
      }
      render();
    }
    byId('trip').hidden=false;
    clock();lastCheck=Date.now();
    return !!route;
  }catch{closeTrip();return false;}
  finally{checking=false;}
}
function render(){
  const s=route.stops[index],n=route.stops[index+1];
  pause();count=0;
  show('index','Stop '+(index+1)+' of '+route.stops.length);
  show('location',s.site+' · '+s.building+' · '+s.floor);
  show('here',n?'Start this leg at':'Destination');
  show('landmark',s.label);
  show('face',s.facing);
  show('instruction',n?n.cue:'You’ve reached the last sign.');
  show('goal',n?'Look for '+n.label+' · '+n.building+' / '+n.floor:'');
  show('next',n?'I see '+n.label:'Finish');
  byId('back').disabled=!index;
  byId('sensors').hidden=!n;
  show('counter',s.steps_from_here?'About '+s.steps_from_here+' steps':'Optional motion');
  [...byId('track').children].forEach((el,i)=>el.classList.toggle('on',i<=index));
}
byId('back').onclick=()=>{if(index&&route){index--;render();}};
byId('next').onclick=async()=>{
  if(!route||checking)return;
  if(index===route.stops.length-1){closeTrip();show('notice','Directions finished.');return;}
  if(await check()){index++;render();}
};
function arm(){
  clearTimeout(noSignal);
  noSignal=setTimeout(()=>pause('No recent motion. Continue by matching signs.'),4000);
}
byId('motion').onclick=async()=>{
  if(started)return pause('Paused. Follow the signs to continue.');
  if(!route)return;
  pulse=peakCounter();turn=turnIntegrator();
  try{
    if(!await motion.start(({timestamp,acceleration:[x,y,z],rotationRate})=>{
      if(!route)return;
      arm();
      if(pulse(timestamp,x,y,z))count++;
      const angle=turn(timestamp,Math.abs(z)>7?rotationRate:null);
      const expected=route.stops[index].steps_from_here;
      show('counter',count+' steps'+(expected?' / ~'+expected:''));
      const cue=expected&&count>=expected?'Check for the next sign. ':'';
      show('status',cue+(angle===null?'Turn estimate unavailable.':(Math.abs(angle)<25?'Facing roughly ahead.':'Approx. '+Math.abs(angle)+'° '+(angle>0?'right.':'left.')))+' Confirm by sight.');
    }))return;
    started=true;show('motion','Pause');
    show('status','Hold the phone flat, top forward. Counting locally.');arm();
  }catch{pause('Motion unavailable. Follow the signs and confirm each one.');}
};
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){pause();byId('trip').hidden=true;}
  else if(ticket)check();
});
window.addEventListener('pagehide',()=>{pause();byId('trip').hidden=true;});
window.addEventListener('pageshow',e=>{if(e.persisted&&ticket)check();});
if(ticket.length===32)check();else closeTrip();
setInterval(()=>{clock();if(route&&!document.hidden&&Date.now()-lastCheck>=30000)check();},1000);
