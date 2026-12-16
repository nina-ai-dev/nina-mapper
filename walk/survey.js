const map = new WorldMap(el('map'));
let surveying = false, current = 0, legs = [], listening = false, epoch = 0;
let pulse, timer, source = 'manual';
const note = text => { el('note').textContent = text; };
const arrows = ['→', '↓', '←', '↑'];
const instructions = 'Choose a direction relative to the sketch. Count steps by phone or enter them manually. Stop at each turn.';

function draftPoints() {
  const points = [{x:0, y:0, label:el('origin').value.trim()}];
  for (const leg of legs) {
    const {x,y} = points.at(-1), n = Math.ceil(leg.steps / 2);
    points.push({x:x+n*[1,0,-1,0][leg.heading], y:y+n*[0,1,0,-1][leg.heading], label:leg.label});
  }
  return points;
}

function gridFor(points, focus) {
  const xs = points.map(p=>p.x), ys = points.map(p=>p.y);
  const x0 = Math.min(...xs)-2, y0 = Math.min(...ys)-2;
  const cols = Math.max(...xs)-x0+3, rows = Math.max(...ys)-y0+3;
  const cells = Array.from({length:rows},()=>Array(cols).fill(null));
  const entities = points.map(({x,y,label,number:i})=>({
    id:String(i), name:label, kind:'sign', pos:[x-x0,y-y0], ch:String(i+1)
  }));
  let [x,y] = entities[0].pos;
  cells[y][x] = {t:'path',ch:'·'};
  for (const stop of entities.slice(1)) {
    const [ex,ey] = stop.pos;
    const dx=Math.sign(ex-x), dy=Math.sign(ey-y);
    if (dx && dy) throw Error('A bend needs its own mark');
    while (x!==ex || y!==ey) {
      x+=dx; y+=dy;
      cells[y][x] = {t:'path', ch:dx ? (dx>0?'→':'←') : (dy>0?'↓':'↑')};
    }
  }
  const cursor = entities[focus];
  return {cols, rows, cells, entities, agent:{pos:cursor.pos, ch:cursor.ch, name:cursor.name}};
}

{{navigation.js}}

function stop() {
  epoch++;
  clearTimeout(timer);
  window.removeEventListener('devicemotion',onMotion);
  listening=false;
  el('motion').textContent='Start motion';
  for (const id of ['sample','steps','heading','turns','mark']) el(id).disabled=false;
}

function mode(staff) {
  stop();
  surveying=staff;
  selected=staff?legs.length:current;
  el('visitor').setAttribute('aria-pressed',String(!staff));
  el('staff').setAttribute('aria-pressed',String(staff));
  el('survey').hidden=!staff;
  el('directions').hidden=staff||!fixture;
  el('classic').firstElementChild.hidden=!staff&&!fixture;
  if(!staff&&!fixture){
    el('tag').textContent='Visitor routes';
    el('title').textContent='No current route';
    el('subtitle').textContent='Please check with reception or refresh the page.';
    return;
  }
  el('map').classList.toggle('draft',staff);
  el('tag').textContent=staff?'Staff experiment · Unpublished':(service && !service.demo?'Visitor route · Revision ':'Example office · Revision ')+fixture.revision;
  el('title').textContent=staff?'Sketch a walk':fixture.stops[0].label+' to '+fixture.stops.at(-1).label;
  el('subtitle').textContent=staff?'One square per two steps, rounded up. Mark signs and turns only while stopped.':
    'Step-free · '+fixture.seconds+' sec estimated · Choose a sign to see its orientation cue.';
  el('focus').textContent=staff?'Selected mark':'Selected stop';
  el('trail').textContent=staff?'Draft walk':service && !service.demo?'Visitor route':'Checked example';
  el('color').style.background=staff?'#ffcb90':'#abf3d9';
  note(instructions);
  draw();
}

function onMotion(event) {
  const a=event.accelerationIncludingGravity;
  if (!listening || !a || ![a.x,a.y,a.z].every(Number.isFinite)) return;
  clearTimeout(timer);
  timer=setTimeout(()=>{stop(); note('No recent samples. Check the count or type steps.');},3500);
  if (pulse(event.timeStamp,a.x,a.y,a.z)) el('steps').value=Number(el('steps').value)+1;
  if (Number(el('steps').value)>=200) { stop(); note('Segment limit reached. Mark a sign before continuing.'); }
}

el('motion').onclick=async()=>{
  if (listening) { stop(); note('Check the step estimate and enter the sign you reached.'); return; }
  const token=++epoch;
  try {
    if (!window.isSecureContext || !window.DeviceMotionEvent) throw Error();
    if (typeof DeviceMotionEvent.requestPermission==='function' &&
        await DeviceMotionEvent.requestPermission()!=='granted') throw Error();
    if (epoch!==token || document.hidden || !surveying) return;
    pulse=peakCounter();
    listening=true;
    source='motion';
    el('steps').value=0;
    el('motion').textContent='Stop motion';
    for (const id of ['sample','steps','heading','turns','mark']) el(id).disabled=true;
    note('Counting locally. Hold the phone steady. Stop motion when you reach the next sign.');
    window.addEventListener('devicemotion',onMotion);
    timer=setTimeout(()=>{stop(); note('No sensor samples. Type steps manually or try an HTTPS page on your phone.');},3500);
  } catch {
    if (epoch===token) {stop(); note('Motion unavailable. Use HTTPS on a phone with permission, or type the step count.');}
  }
};
el('steps').oninput=()=>{source='manual';};
el('sample').onclick=()=>{
  source='synthetic';
  for (const [k,v] of Object.entries({site:'Mill',building:'A',reference:'Garden exit'}))
    if (!el(k).value.trim()) el(k).value=v;
  el('steps').value=synthetic(12);
  if (!el('end').value) el('end').value=legs.length?'Turn '+(legs.length+1):'Blue clock';
  note('Simulated acceleration only. Mark the segment to see the sketch.');
};
el('mark').onclick=()=>{
  stop();
  const steps=Number(el('steps').value), label=el('end').value.trim();
  if (!label || contextKeys.some(id=>!el(id).value.trim()) ||
      !Number.isInteger(steps) || steps<1 || steps>200) return note('Enter the site, building, floor, up reference, both signs and 1–200 steps.');
  if (legs.reduce((n,l)=>n+l.steps,0)+steps>400 || legs.length>=24)
    return note('Export this walk first. A sketch holds up to 24 segments or 400 steps.');
  legs.push({label,steps,heading:Number(el('heading').value),source,kind:el('kind').value,
    barrier:el('barrier').value,landmark:el('landmark').value.trim(),side:el('side').value});
  selected=legs.length;
  el('landmark').value=''; el('barrier').selectedIndex=0; el('side').selectedIndex=0; el('kind').selectedIndex=0;
  source='manual';
  el('end').value=''; el('steps').value=0;
  note('Marked locally. A crossing on the sketch does not confirm a junction.');
  draw();
};
el('undo').onclick=()=>{
  stop();
  const leg=legs.pop();
  if (leg) {
    selected=legs.length;
    for (const id of ['kind','barrier','landmark','side']) el(id).value=leg[id];
    el('end').value=leg.label; el('steps').value=leg.steps;
    el('heading').value=leg.heading; source=leg.source;
    note('Last segment removed. Adjust it and mark again.');
    draw();
  }
};
el('clear').onclick=()=>{
  stop();
  legs=[]; selected=0; el('steps').value=0; el('end').value=''; source='manual';
  for(const id of [...contextKeys,'landmark']) el(id).value=el(id).defaultValue;
  for(const id of ['heading','kind','side','barrier']) el(id).selectedIndex=0;
  note(instructions); draw();
};
el('save').onclick=()=>{
  const draft={format:'nina.walk/1',state:'unreviewed',...Object.fromEntries(contextKeys.map(id=>[id,el(id).value.trim()])),
    legs:legs.map(l=>({...l,heading:directions[l.heading]}))};
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/json'}));
  link.download='office-walk-draft.json'; link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  note('Export requested for marked segments only. Check your downloads.');
};
el('visitor').onclick=()=>mode(false);
el('staff').onclick=()=>mode(true);
document.addEventListener('visibilitychange',()=>{
  if (document.hidden) {stop();note('Motion stopped. Check the count before continuing.');}
});
window.addEventListener('pagehide',stop);
window.addEventListener('resize',()=>{if (map.map) map.view.fit();});
el('upload').onchange=async e=>{
  const file=e.target.files[0];
  e.target.value='';
  if (!file) return;
  stop();
  if (legs.length) return note('Export and clear the current walk before opening a draft.');
  try {
    if (file.size>65536) throw Error();
    const d=JSON.parse(await file.text());
    const textOK=(v,n)=>typeof v==='string' && v.length<=n && v.trim().length>0;
    if (d.format!=='nina.walk/1' || d.state!=='unreviewed' || !Array.isArray(d.legs) ||
        d.legs.length<1 || d.legs.length>24 || contextKeys.some(k=>!textOK(d[k],el(k).maxLength))) throw Error();
    const loaded=d.legs.map(({label,steps,heading,source,kind,barrier,landmark,side})=>{
      const valid=(id,v)=>[...el(id).options].some(o=>o.value===v);
      if (!textOK(label,50) || !Number.isInteger(steps) || steps<1 || steps>200 ||
          !directions.includes(heading) || !['motion','manual','synthetic'].includes(source) ||
          !valid('kind',kind) || !valid('barrier',barrier) || !valid('side',side) ||
          typeof landmark!=='string' || landmark.length>80) throw Error();
      return {label,steps,heading:directions.indexOf(heading),source,kind,barrier,landmark,side};
    });
    if (loaded.reduce((total,l)=>total+l.steps,0)>400 || !surveying || legs.length) throw Error();
    for(const id of contextKeys) el(id).value=d[id];
    legs=loaded; selected=0; el('heading').value=String(legs.at(-1).heading);
    note('Unverified draft. Select a mark to check its facts on site.');
    draw();
  } catch { note('Could not read this as an unverified Nina walk.'); }
};
window.addEventListener('message',e=>{
  if(e.source===parent && e.origin===location.origin && e.data==='mapper:pause') {
    stop(); note('Motion paused while the map was away. Check the count.');
  }
});
chooseDestination(location.hash==='#survey');
