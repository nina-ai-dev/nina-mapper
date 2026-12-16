document.body.classList.toggle('panel',window.parent!==window);
const compact = location.hash === '#compact';
document.body.classList.toggle('compact', compact);
const contextKeys = ['site','building','floor','origin','reference'];
const directions = ['right','down','left','up'];
let fixture = Object.values(routes)[0];
let selected = 0;
for (const name of Object.keys(routes)) el('target').add(new Option(name,name));

function chooseDestination(staff=false){
  fixture=routes[el('target').value];
  el('stops').replaceChildren();
  if(!fixture){mode(staff);return;}
  for (const [i,stop] of fixture.stops.entries()) {
    const li = document.createElement('li'), button = document.createElement('button');
    const num = document.createElement('em'), words = document.createElement('span'), name = document.createElement('b');
    num.textContent = i+1;
    name.textContent = stop.label;
    words.append(name,stop.cue);
    button.append(num,words);
    button.onclick = ()=>selectStop(i);
    li.append(button);
    el('stops').append(li);
  }
  current=0;
  mode(staff);
}

function showFacts(i) {
  const points = surveying?draftPoints():fixture.stops;
  const point=points[i], after=points[i+1], leg=legs[i-1];
  selected=i;
  el('prev').disabled=i===0;
  el('advance').disabled=!after;
  el('advance').textContent=surveying?'Next mark →':'Next stop →';
  el('counter').textContent=(i+1)+' of '+points.length;
  el('place').textContent=(i+1)+' · '+point.label;
  el('level').textContent='Floor '+(surveying?el('floor').value:point.floor);
  if (surveying) {
    el('location').textContent=(el('site').value||'Site')+' · Building '+(el('building').value||'…')+' · Unreviewed';
    el('description').textContent=leg?leg.kind+' · '+leg.steps+' steps · '+leg.barrier:'Start of survey';
    const outgoing=legs[i];
    const turn = leg && outgoing ? ['Continue','Turn right','Turn back','Turn left'][(outgoing.heading-leg.heading+4)%4] : 'Start';
    el('facing').textContent='↑ Map up toward '+(el('reference').value||'a fixed sign')+
      (outgoing?' · '+turn+' '+arrows[outgoing.heading]+' toward '+outgoing.label+' ('+outgoing.steps+' steps recorded)':'');
    el('next').textContent=leg?.landmark?'On arrival · '+leg.landmark+' · '+leg.side:
      'No landmark recorded for this mark.';
  } else {
    el('location').textContent=point.site+' · Building '+point.building+' · '+point.floor;
    el('description').textContent=point.kind+(point.capacity?' · '+point.capacity+' seats':'')+(service && !service.demo?' · Step-free':' · Step-free example');
    el('facing').textContent=point.facing;
    el('next').textContent=after?'Next · '+after.cue:'Destination reached on the sketch.';
  }
}

function selectStop(i) {
  if (surveying) { showFacts(i); draw(); return; }
  const changed=!map.map?.entities.some(e=>e.id===String(i));
  current=i;
  if (changed) { draw(); return; }
  const point=map.map.entities.find(e=>e.id===String(i));
  map.delta({agent:{pos:point.pos,ch:String(i+1)}});
  map.els.get('@agent').setAttribute('aria-label',fixture.stops[i].label);
  for (const [j,button] of [...el('stops').querySelectorAll('button')].entries()) {
    button.classList.toggle('current',j===i);
    button.setAttribute('aria-current',j===i?'step':'false');
  }
  showFacts(i);
}

map.showTask = id => selectStop(id==='@agent'?selected:Number(id));
el('target').onchange=()=>chooseDestination(false);
el('prev').onclick=()=>selectStop(selected-1);
el('advance').onclick=()=>selectStop(selected+1);

// Turns are relative to the last arrival, even when a previous mark is selected for review.
function showTurns() {
  const last = legs.at(-1);
  el('turns').hidden = !last;
  if (!last) return;
  const offset = (Number(el('heading').value)-last.heading+4)%4;
  for (const button of el('turns').querySelectorAll('button'))
    button.setAttribute('aria-pressed',String(Number(button.dataset.turn)===offset));
}
el('heading').onchange=showTurns;
for (const button of el('turns').querySelectorAll('button')) button.onclick=()=>{
  if (!legs.length || listening) return;
  el('heading').value=String((legs.at(-1).heading+Number(button.dataset.turn))%4);
  showTurns();
};

async function draw() {
  showTurns();
  const points = surveying?draftPoints():fixture.stops;
  // A route may return to a previous level through a different landing.
  let lo=0,hi=points.length;
  if(!surveying){
    lo=current;hi=current+1;
    while(lo>0&&points[lo-1].floor===points[current].floor)lo--;
    while(hi<points.length&&points[hi].floor===points[current].floor)hi++;
  }
  const visible=points.map((p,i)=>({...p,number:i})).slice(lo,hi);
  const i = surveying?Math.min(selected,points.length-1):current;
  for (const id of contextKeys) el(id).disabled=!!legs.length;
  el('save').disabled = el('undo').disabled = !legs.length;
  el('choice').hidden=surveying;
  el('itinerary').hidden=surveying && !legs.length;
  el('log').replaceChildren();
  if (surveying && legs.length) {
    const list = document.createElement('ol');
    for (const [n,point] of points.entries()) {
      const row = document.createElement('li'), leg=legs[n-1];
      const button=document.createElement('button');
      button.textContent = point.label + (leg?' · '+arrows[leg.heading]+' '+leg.steps+' steps · '+leg.source:'');
      button.onclick=()=>selectStop(n);
      row.append(button);
      list.append(row);
    }
    el('log').append(list);
  }
  await map.load(gridFor(visible,visible.findIndex(p=>p.number===i)));
  map.view.fit();
  if (surveying) showFacts(i);
  else selectStop(current);
}

for(const id of contextKeys) el(id).oninput=()=>draw();
