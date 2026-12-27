// A chat, signed in: a plan's picture traced in the person's own ChatGPT or Gemini, not with the host's key.
// The page gives Codex's floor-reference prompt (walk/prompt.txt, the one the single-floor tools copy for ChatGPT)
// with the notes it asks for: half-metre cells, a door's width as the scale. Gemini answers a nina.plan/1 reference
// (boxes and openings in cells) and walk/reference.js compiles it to the grid, as the paste box does. An answer in
// the host's evacuation observation (evacuation/v2.txt) still converts, through compileFloor (convert.py's
// compile_floor in the browser). Nothing leaves this page by itself: the person carries both ways.
const Gemini=(()=>{
  const KINDS=['room','hallway','stairwell','elevator_shaft'];
  const CODES=['E001','E002','E007','F001','F002','F003','F004','F005','F006'];
  const KEYS=['storey','spaces','exits','assembly','here','doors','arrows','signs','uncertain'];
  const NOTES=`

My notes: this is a posted plan with no printed dimensions. Use 0.5 metres per cell. A single office door is about 1 metre wide (2 cells); use the door gaps and swing arcs as the scale. Boxes may share a wall line but never overlap inside; every box spans at least 3 cells each way. Check this before you answer.`;
  const PROMPT={{codex-prompt}}+NOTES;
  const GEMINI='https://gemini.google.com/app',CHATGPT='https://chatgpt.com/';
  const CHATS={chatgpt:['ChatGPT',CHATGPT],gemini:['Gemini',GEMINI]};

  // answer: the JSON in Gemini's reply (a fenced block, or the object among words); missing lists made empty and
  // keys it added dropped, as the chat holds no schema; then checked as the host checks it.
  function object(text){
    let s=String(text||'').trim();
    const fence=s.match(/```(?:json)?\s*([\s\S]*?)```/);
    if(fence)s=fence[1];
    const a=s.indexOf('{'),b=s.lastIndexOf('}');
    if(a<0||b<a)throw Error('No JSON in that answer. Copy Gemini\'s whole reply, or its JSON block.');
    let raw;
    try{raw=JSON.parse(s.slice(a,b+1))}catch{throw Error('That answer is not valid JSON. Ask Gemini to answer with the JSON only.')}
    if(raw&&typeof raw==='object'&&raw.raw&&typeof raw.raw==='object')raw=raw.raw;
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('That answer is not one JSON object.');
    return raw;
  }
  // read: a reply to the prompt above, {plan} (nina.plan/1, for compileReference), or {observation} (v2's, checked).
  function read(text){
    const raw=object(text);
    if(raw.format==='nina.plan/1')return {plan:{...raw,state:'unreviewed'}};
    return {observation:answer(raw)};
  }
  function answer(text){
    const raw=typeof text==='string'?object(text):text;
    const out={};
    for(const k of KEYS)out[k]=k==='storey'?(typeof raw[k]==='string'?raw[k]:''):(Array.isArray(raw[k])?raw[k]:[]);
    return checked(out);
  }

  function checked(raw){
    const require=(ok,m)=>{if(!ok)throw Error('Gemini\'s answer: '+m)};
    const int=t=>Number.isInteger(t)&&t>=0&&t<=1000;
    const xy=(p,n=2)=>require(Array.isArray(p)&&p.length===n&&p.every(int),'expected normalized coordinates');
    const name=(s,limit)=>require(typeof s==='string'&&s.length<=limit,'invalid text');
    require(raw&&KEYS.every(k=>k in raw)&&Object.keys(raw).length===KEYS.length,'incomplete observation');
    name(raw.storey,50);
    for(const k of KEYS.slice(1))require(Array.isArray(raw[k])&&raw[k].length<=256,'invalid '+k);
    for(const s of raw.spaces){
      require(s&&typeof s==='object'&&Object.keys(s).sort().join()==='box,kind,name'&&KINDS.includes(s.kind),'invalid space');
      xy(s.box,4);name(s.name,50);
      const [x,y,X,Y]=s.box;require(x<X&&y<Y,'empty or reversed box');
    }
    for(const s of raw.signs){
      require(s&&typeof s==='object'&&Object.keys(s).sort().join()==='code,point'&&CODES.includes(s.code),'unknown sign');
      xy(s.point);
    }
    for(const k of ['exits','assembly','here'])for(const p of raw[k])xy(p);
    for(const k of ['arrows','doors'])for(const l of raw[k]){xy(l,4);require(l.slice(0,2).join()!==l.slice(2).join(),'zero-length '+k)}
    for(const s of raw.uncertain)name(s,500);
    return raw;
  }

  // a short, stable mark of an observation (the host's is a SHA-256; crypto.subtle is absent on plain http)
  function mark(s){
    let h1=0x811c9dc5,h2=0x01000193;
    for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);h1=Math.imul(h1^c,16777619)>>>0;h2=Math.imul(h2+c,2246822519)>>>0}
    return h1.toString(16).padStart(8,'0')+h2.toString(16).padStart(8,'0');
  }

  // exit_index: trace backward on printed runs only; never connect two near misses
  function exitIndex(features,points,passages){
    const out=[];
    for(const f of features){
      if(f.role!=='exit')continue;
      const reachable=new Set([f.at]),ids=new Set();
      let changed=true;
      while(changed){
        changed=false;
        for(const e of passages)if(e.evidence==='printed_arrow'&&reachable.has(e.ends_at)&&!ids.has(e.id)){ids.add(e.id);reachable.add(e.starts_at);changed=true}
      }
      const nearby=passages.filter(e=>e.evidence==='printed_arrow'&&e.ends_at!==f.at&&Math.hypot(points[e.ends_at][0]-f.xy[0],points[e.ends_at][1]-f.xy[1])<=35).map(e=>e.id);
      out.push({at:f.at,printed_upstream:[...ids].sort(),nearby_for_review:nearby});
    }
    return out;
  }

  // compileFloor: evacuation/convert.py's compile_floor. response: {raw, width, height, model, version}
  function compileFloor(response){
    const raw=checked(response.raw),{width,height}=response;
    if(![width,height].every(v=>Number.isInteger(v)&&v>0&&v<=30000))throw Error('bad frame');
    const factor=Math.min(64/width,80/height);
    const cols=Math.max(8,Math.round(width*factor)),rows=Math.max(4,Math.round(height*factor));
    const cells=Array.from({length:rows},()=>Array(cols).fill('?'));
    const notes=[...raw.uncertain],labels=[],points=new Map();
    const point=(p,kind='navigable_point')=>{
      const key=p.join();
      if(!points.has(key))points.set(key,{id:'p'+(points.size+1),type:kind,xy:p,in_zone:'floor'});
      else if(kind!=='navigable_point'){
        const q=points.get(key);
        if(q.type!=='navigable_point'&&q.type!==kind)throw Error('conflicting endpoint types');
        q.type=kind;q.in_zone='floor';
      }
      return points.get(key).id;
    };
    const cell=p=>[Math.min(cols-1,Math.floor(p[0]*cols/1000)),Math.min(rows-1,Math.floor(p[1]*rows/1000))];
    const marker=(p,label,cue)=>{
      if(labels.length>=60)return;
      const [x,y]=cell(p);cells[y][x]='.';
      labels.push({point:[x,y],label:label.slice(0,50),cue:cue.slice(0,100)});
    };
    // a poster gives one observation per drawn direction; adjacency is no evidence of a walk either way
    const observed=[...new Map(raw.arrows.map(a=>[a.join(),a])).values()];
    if(observed.length!==raw.arrows.length)notes.push('Duplicate traces retained in the source only.');
    const passages=observed.map((e,i)=>({id:'a'+(i+1),type:'passage',starts_at:point(e.slice(0,2)),ends_at:point(e.slice(2)),
      evidence:'printed_arrow',source:'plan',state:'unsure',public:false,walked:false}));
    const features=[];
    for(const kind of ['exits','here'])for(const p of raw[kind]){
      const exit=kind==='exits',endpoint=exit?'exit_point':'navigable_point';
      const at=point(p,endpoint);
      features.push({type:endpoint,role:exit?'exit':'you_are_here',at,xy:p});
      marker(p,exit?'Exit':'You are here','Printed mark · verify position');
    }
    for(const p of raw.assembly)features.push({type:'place',role:'outdoor_place',xy:p}); // outdoors: no cell, no endpoint
    if(raw.here.length!==1)notes.push('Set a start manually. No unique position marker.');
    for(const s of raw.signs)features.push({type:'landmark',role:s.code.startsWith('F')?'fire_equipment':(s.code==='E007'?'assembly_sign':'exit_sign'),code:s.code,xy:s.point});
    const portals=raw.doors.map(gap=>({type:'zone_interface',candidate:'door',segment:gap,verified:false}));
    const spaces=[],links=[],lifts=[];
    raw.spaces.forEach((s,n)=>{
      const i=n+1,[x,y,X,Y]=s.box,[a,b]=cell([x,y]),[c,e]=cell([X,Y]);
      for(let j=b+1;j<e;j++)for(let k=a+1;k<c;k++)cells[j][k]='.'; // a box is approximate bounds: no guessed walls or joins
      const center=[Math.floor((x+X)/2),Math.floor((y+Y)/2)];
      const label=s.name.trim()||s.kind.replace('_',' ')+' '+i;
      spaces.push({id:'s'+i,type:s.kind,name:s.name,bounds:s.box,part_of:'floor'});
      if(s.kind==='stairwell'||s.kind==='elevator_shaft'){
        const stair=s.kind==='stairwell',carrier=stair?'s'+i:'lift'+i;
        if(!stair)lifts.push({id:carrier,type:'elevator',shaft:'s'+i,verified:false});
        const landing='landing'+i; // a local placeholder: a box's centre is no evidence of what connects
        points.set(landing,{id:landing,type:'navigable_point',in_zone:stair?'s'+i:'floor',xy:null,verified:false});
        links.push({id:'v'+i,type:'vertical_link',kind:stair?'stairs':'lift',has_landing:[landing],carried_by:carrier,verified:false});
      }
      marker(center,label,s.kind+' · approximate extent');
    });
    observed.forEach((e,n)=>marker(e.slice(0,2),'Arrow '+(n+1),'Printed direction to ['+cell(e.slice(2)).join(', ')+'] · verify on site'));
    raw.doors.forEach((g,n)=>marker([Math.floor((g[0]+g[2])/2),Math.floor((g[1]+g[3])/2)],'Door? '+(n+1),'Check this opening in person'));
    for(const s of raw.signs)marker(s.point,s.code,'Printed sign · check identification');
    if(features.length-raw.assembly.length+spaces.length+observed.length+portals.length>60)notes.push('Card label limit reached. See topology and network for all observations.');
    const topology={storey:{id:'floor',type:'storey',label:raw.storey},spaces,portals,features,vertical_links:links,lifts};
    const byId=Object.fromEntries([...points.values()].map(p=>[p.id,p.xy]));
    const index=exitIndex(features,byId,passages);
    const reaching=new Set(index.flatMap(e=>e.printed_upstream));
    const network={points:[...points.values()],passages,by_exit:index,no_exit_chain:passages.filter(e=>!reaching.has(e.id)).map(e=>e.id)};
    const source={};
    for(const k of ['model','version','width','height'])if(k in response)source[k]=response[k];
    source.observation_mark=mark(JSON.stringify(raw));
    Object.assign(source,{source:'plan',trust:0.65,id_scope:'observation',root:source.observation_mark});
    const d={format:'nina.floor/1',state:'unreviewed',source:'picture',floor:raw.storey,name:'Evacuation plan · staff review',metres:null,
      grid:cells.map(r=>r.join('')),labels,walks:[],active:{start:raw.here.length===1?cell(raw.here[0]):null,scale:1,legs:[]},
      evacuation:{provenance:source,topology,network,uncertain:notes}};
    if(new TextEncoder().encode(JSON.stringify(d)).length>155000)throw Error('Draft too large. Inspect a smaller floor region.');
    return d;
  }

  // the picture onto the clipboard (Gemini takes one pasted image; a pasted text beside it is dropped), then the prompt
  async function copyPicture(canvas){
    const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
    await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
  }
  const copyPrompt=()=>navigator.clipboard.writeText(PROMPT);
  // a Gem the person made once with the prompt as its instructions: then the picture alone is pasted
  const gem={get:()=>{try{return localStorage.getItem('mapper.gem')||''}catch{return ''}},
    set:v=>{try{v?localStorage.setItem('mapper.gem',v):localStorage.removeItem('mapper.gem')}catch{}}};
  // chat: which signed-in chat the person uses (ChatGPT first: the floor-reference prompt was made for it)
  const chat={get:()=>{try{const c=localStorage.getItem('mapper.chat');return CHATS[c]?c:'chatgpt'}catch{return 'chatgpt'}},
    set:v=>{try{localStorage.setItem('mapper.chat',CHATS[v]?v:'chatgpt')}catch{}}};
  const gemOK=u=>/^https:\/\/gemini\.google\.com\/gem\/[\w-]+\/?$/.test(u);
  return {PROMPT,GEMINI,CHATGPT,CHATS,chat,read,answer,checked,compileFloor,copyPicture,copyPrompt,gem,gemOK};
})();
if(typeof module!=='undefined')module.exports=Gemini;
