// The map is go/place's interchange object. Only editor contains working notes.
// Positions are zero-based [column,row]. A storey's array index is its level.
const LevelEditor = (()=>{
  const free=c=>'.#+<'.includes(c) && !!c;
  const eq=(a,b)=>a[0]===b[0] && a[1]===b[1];
  const dirs=[[0,-1],[1,0],[0,1],[-1,0]];
  const near=([x,y])=>dirs.map(([a,b])=>[x+a,y+b]);
  const plus=([x,y],[a,b])=>[x+a,y+b];
  const minus=([x,y],[a,b])=>[x-a,y-b];
  const len=([x,y])=>Math.hypot(x,y);
  const cell=(m,l,[x,y])=>m.levels[l]?.rows[y]?.[x];
  const point=(m,l,p)=>Number.isInteger(l)&&Array.isArray(p)&&p.length===2&&p.every(Number.isInteger)&&cell(m,l,p)!==undefined;
  const staff={source:'staff',trust:1}, plan={source:'plan',trust:.65}, walk={source:'walk',trust:.9};
  const spaceTypes=['room','hallway','office','lobby','entrance','toilet','stairwell','elevator_shaft','space'];
  const markTypes=['landmark','meeting_point','checkpoint','exit_point'];
  const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
  const zone=(m,id)=>m.zones.find(z=>z.id===id);
  const items=m=>[...m.spaces,...m.gates,...m.marks,...m.links,...m.editor.passages];
  const item=(m,id)=>items(m).find(t=>t.id===id)||zone(m,id);
  const atLevel=(m,l)=>items(m).filter(t=>t.level===l||t.a?.level===l||t.b?.level===l);
  const loc=(t,l)=>t.at||t.cells?.[0]||(t.a?.level===l?t.a.at:t.b?.at);
  const meta=(m,id)=>m.editor.info[id]||{};
  const owners=(m,l)=>new Map(m.spaces.filter(s=>s.level===l).flatMap(s=>s.cells.map(p=>[String(p),s.id])));
  function stamp(m,id,attributes={},evidence=staff){
    m.editor.info[id]={...meta(m,id),...attributes,...evidence};
  }
  function next(m,prefix){
    let id;
    do{id=prefix+'_'+(++m.editor.serial)}while(item(m,id));
    return id;
  }
  function line(a,b){
    const [dx,dy]=minus(b,a), n=Math.max(Math.abs(dx),Math.abs(dy));
    return Array.from({length:n+1},(_,i)=>[a[0]+Math.round(dx*i/(n||1)),a[1]+Math.round(dy*i/(n||1))]);
  }
  function box([x,y],[u,v]){
    const cells=[];
    for(let j=Math.min(y,v);j<=Math.max(y,v);j++)
      for(let i=Math.min(x,u);i<=Math.max(x,u);i++)cells.push([i,j]);
    return cells;
  }
  function write(m,l,p,c,evidence=staff){
    assert(point(m,l,p),'Keep the selection inside the grid.');
    const [x,y]=p,rows=m.levels[l].rows;
    rows[y]=rows[y].slice(0,x)+c+rows[y].slice(x+1);
    const floor=m.editor.floors[l];
    floor.sources[p]=evidence.source;
    if(floor.underWall)delete floor.underWall[p];
  }
  function addLevel(m,name,w,h,scaled=true,evidence=staff){
    assert(name.trim()&&[w,h].every(n=>Number.isInteger(n)&&n>=1&&n<=512),'Name the level and choose 1–512 cells per side.');
    const storey=next(m,'storey'),building=m.zones.find(z=>z.class==='building');
    m.zones.push({id:storey,class:'storey',part_of:building?.id||'',name,words:[]});
    m.levels.push({storey,metres_per_cell:scaled?1:0,rows:Array(h).fill(' '.repeat(w))});
    m.editor.floors.push({scaled,source:evidence.source,sources:{},images:[]});
    stamp(m,storey,{},evidence);
    return m.levels.length-1;
  }
  function fresh(name='Office'){
    return {levels:[],zones:[{id:'building',name,class:'building',part_of:'',words:[]}],
      spaces:[],gates:[],marks:[],links:[],holds:[],
      editor:{version:1,serial:0,info:{},floors:[],passages:[]}};
  }
  function setSite(m,name,evidence=staff){
    const building=m.zones.find(z=>z.class==='building');
    if(!building)return;
    const site=zone(m,building.part_of);
    if(site?.class==='site'){
      if(site.name!==name){site.name=name;stamp(m,site.id,{},evidence)}
    }else if(!building.part_of&&name){
      building.part_of=next(m,'site');
      m.zones.push({id:building.part_of,class:'site',name,words:[],part_of:''});
      stamp(m,building.part_of,{},evidence);
    }
  }
  const idsafe=id=>typeof id==='string' && id.length>0&&id.length<=180&&!(id in Object.prototype);
  function validate(m){
    assert(m.levels.length && m.levels.length<=64 && m.editor.version===1 &&
      Number.isSafeInteger(m.editor.serial)&&m.editor.serial>=0&&m.editor.serial<1e9,'Invalid building or editor version.');
    assert(m.editor.floors.length===m.levels.length&&m.editor.info&&typeof m.editor.info==='object','Invalid editor metadata.');
    const all=new Set();
    for(const obj of [...m.zones,...items(m).filter(t=>!t.cells)]){
      assert(idsafe(obj.id)&&!all.has(obj.id),'Invalid or duplicate ID.');
      all.add(obj.id);
    }
    const parents=new Map(m.zones.map(z=>[z.id,z.part_of]));
    for(const z of m.zones){
      assert(typeof z.class==='string'&&typeof (z.name??'')==='string','Invalid zone details.');
      const seen=new Set([z.id]);
      for(let p=z.part_of;p;p=parents.get(p)){
        assert(parents.has(p)&&!seen.has(p),'Missing parent or containment cycle.');
        seen.add(p);
      }
    }
    const levels=new Set();
    m.levels.forEach(({storey,metres_per_cell,rows},l)=>{
      assert(!levels.has(storey)&&zone(m,storey)?.class==='storey' && [0,1].includes(metres_per_cell) &&
        Array.isArray(rows)&&rows.length>0&&rows.length<=512&&rows[0].length<=512&&rows.every(r=>
          typeof r==='string'&&r.length===rows[0].length&&/^[ .#+<|\-]+$/.test(r)),'Invalid storey, grid size or cell code.');
      levels.add(storey);
      const f=m.editor.floors[l];
      assert(f&&f.scaled===(metres_per_cell===1)&&(!f.scaleHint||Number.isFinite(f.scaleHint))&&f.sources&&Array.isArray(f.images)&&f.images.length<=8,'Invalid review layers.');
      for(const img of f.images)assert(typeof img.key==='string'&&img.matrix.length===6&&img.matrix.every(Number.isFinite),'Invalid image pins.');
    });
    const used=new Set(),spaces=new Set(),doors=new Set();
    for(const s of m.spaces){
      assert(!spaces.has(s.id)&&zone(m,s.id)&&Array.isArray(s.cells)&&m.levels[s.level],'Invalid space.');
      spaces.add(s.id);
      for(const p of s.cells){
        const key=s.level+':'+p;
        assert(point(m,s.level,p)&&cell(m,s.level,p)!==' '&&!used.has(key),'A cell cannot belong to two spaces or lie outside the drawing.');
        used.add(key);
      }
    }
    for(const g of m.gates){
      const key=g.level+':'+g.at;
      assert(point(m,g.level,g.at)&&cell(m,g.level,g.at)==='+'&&!doors.has(key)&&
        (g.way==null||Array.isArray(g.way)&&g.way.length===2&&(dirs.some(d=>eq(d,g.way))||eq(g.way,[0,0]))),'A gate needs a unique door cell and a valid direction.');
      doors.add(key);
    }
    for(const t of m.links){
      assert(t.a.level!==t.b.level&&['stair','lift'].includes(t.kind)&&Number.isInteger(t.seconds)&&t.seconds>=0,'Check the link and travel time.');
      for(const end of [t.a,t.b])assert(point(m,end.level,end.at)&&free(cell(m,end.level,end.at)),'A vertical link needs two free landings on different levels.');
    }
    for(const t of m.marks)assert(markTypes.includes(t.kind)&&typeof (t.name??'')==='string','Invalid mark.');
    for(const t of m.editor.passages)
      assert(point(m,t.level,t.to)&&point(m,t.level,t.at)&&!eq(t.at,t.to),'Choose two distinct passage cells.');
    for(const a of Object.values(m.editor.info))
      assert(a&&(!a.open_to||Array.isArray(a.open_to)),'Invalid editor notes.');
    for(const t of [...m.marks,...m.editor.passages]){
      assert(point(m,t.level,t.at)&&(!t.to||point(m,t.level,t.to)),'Point outside the level.');
    }
    for(const h of m.holds)assert(zone(m,h.zone)&&typeof h.unit==='string','Invalid team assignment.');
    return m;
  }
  function read(input){
    const m=structuredClone(input.map||input);
    for(const key of ['zones','gates','marks','links','spaces','holds'])m[key]??=[];
    for(const floor of m.levels){
      floor.metres_per_cell??=0;
      assert(floor.rows.length<=512,'Too many rows.');
      const width=Math.max(...floor.rows.map(r=>r.length));
      assert(width<=512,'Too many columns.');
      floor.rows=floor.rows.map(r=>r.padEnd(width));
    }
    for(const t of m.links){
      t.seconds??=0;
      if(t.kind==='stair')t.step_free=false;
    }
    if(!m.editor){
      m.editor=fresh().editor;
      const evidence=input.source==='plan'?plan:input.source==='walk'?walk:{source:'map',trust:1};
      m.editor.floors=m.levels.map(f=>({scaled:f.metres_per_cell===1,source:evidence.source,sources:{},images:[]}));
      for(const t of [...m.zones,...items(m)]){
        assert(idsafe(t.id),'Invalid map ID.');
        stamp(m,t.id,t.step_free===undefined?{}:{step_free:t.step_free},evidence);
      }
    }
    return validate(m);
  }
  function world(m){
    validate(m);
    const {levels,zones,spaces,gates,links,marks,holds}=m;
    return structuredClone({levels,zones,spaces,gates,links,marks,holds});
  }
  function events(m){
    const person='staff',map=world(m),told=[];
    for(const t of [...m.gates,...m.spaces,...m.links,...m.levels.map(l=>({id:l.storey}))]){
      for(const what of ['open_to','step_free','closed']){
        const value=meta(m,t.id)[what];
        if(value!==undefined&&value!==null)told.push({kind:'map_told',person,id:t.id,var:what,value:JSON.stringify(value),until:0});
      }
    }
    return [{kind:'map_edit',person,map},...told];
  }
  class History{
    constructor(m){this.map=validate(m);this.past=[];this.future=[]}
    change(fn,level=null){
      const next=structuredClone(this.map);
      const result=fn(next);
      validate(next);
      this.past.push({map:this.map,level});
      if(this.past.length>50)this.past.shift();
      this.map=next;
      this.future=[];
      return result;
    }
    undo(redo=false){
      const [a,b]=redo?[this.future,this.past]:[this.past,this.future];
      if(a.length){
        const {map,level}=a.pop();
        b.push({map:this.map,level});this.map=map;
      }
    }
  }

  function drop(m,id){
    const t=item(m,id);
    if(!t||t.class)return;
    if(t.way!==undefined||m.gates.includes(t))write(m,t.level,t.at,'|');
    if(t.a)for(const e of [t.a,t.b]){
      if(cell(m,e.level,e.at)==='<'&&!m.links.some(k=>k!==t&&[k.a,k.b].some(p=>p.level===e.level&&eq(p.at,e.at))))write(m,e.level,e.at,'.');
    }
    for(const list of [m.spaces,m.zones,m.gates,m.marks,m.links,m.editor.passages])
      for(let i=list.length-1;i>=0;i--)if(list[i].id===id)list.splice(i,1);
    m.holds=m.holds.filter(h=>h.zone!==id);
    delete m.editor.info[id];
  }
  function detach(m,l,cells){
    const keys=new Set(cells.map(String));
    for(const s of m.spaces.filter(s=>s.level===l)){
      const keep=s.cells.filter(p=>!keys.has(String(p)));
      if(keep.length!==s.cells.length){s.cells=keep;stamp(m,s.id)}
    }
  }
  function paint(m,l,cells,kind){
    detach(m,l,cells);
    for(const p of cells){
      const g=m.gates.find(g=>g.level===l&&eq(g.at,p));
      if(g)drop(m,g.id);
      write(m,l,p,kind);
    }
  }
  // Pick once per stroke. Crossing another wall never changes brush direction.
  function toggleWall(m,l,cells,clear=false){
    const isWall=p=>['|','-'].includes(cell(m,l,p));
    const removing=clear||isWall(cells[0]);
    const floor=m.editor.floors[l],under=floor.underWall??={};
    const owned=owners(m,l);
    if(!removing){
      const cover=cells.filter(p=>['.','#',' '].includes(cell(m,l,p)));
      const previous=cover.map(p=>({id:owned.get(String(p)),kind:cell(m,l,p)}));
      paint(m,l,cover,'|');
      cover.forEach((p,i)=>{if(previous[i].id||previous[i].kind==='#')under[p]=previous[i]});
      return;
    }
    for(const p of cells.filter(isWall)){
      const prev=under[p],id=prev?.id;
      const room=id&&m.spaces.find(s=>s.id===id&&s.level===l);
      if(room&&!owned.has(String(p))){
        room.cells.push(p);
        stamp(m,id);
      }
      const owner=owned.get(String(p))||room?.id;
      const hall=owner?zone(m,owner).class==='hallway':prev?.kind==='#';
      write(m,l,p,hall?'#':'.');
    }
  }
  function space(m,l,cells,name,type='room',id=null,evidence=staff){
    assert(spaceTypes.includes(type)&&cells.length,'Choose cells for this space.');
    if(id===null){
      id=next(m,'space');
      m.zones.push({id,class:type,name,words:[],part_of:m.levels[l].storey});
      m.spaces.push({id,level:l,cells:[]});
    }
    const s=m.spaces.find(s=>s.id===id&&s.level===l);
    assert(s,'Choose a space on this floor.');
    const picked=[...new Map(cells.map(p=>[String(p),p])).values()];
    detach(m,l,picked);
    for(const p of picked){
      if(!['+','<'].includes(cell(m,l,p)))write(m,l,p,zone(m,id).class==='hallway'?'#':'.',evidence);
      s.cells.push(p);
    }
    stamp(m,id,{},evidence);
    return id;
  }
  function split(m,id,cells,name){
    const s=item(m,id),keys=new Set(cells.map(String));
    const part=s.cells.filter(p=>keys.has(String(p)));
    assert(part.length&&part.length<s.cells.length,'Select part of the space, leaving at least one cell behind.');
    const other=space(m,s.level,part,name,zone(m,id).class);
    for(const h of m.holds.filter(h=>h.zone===id))m.holds.push({...h,zone:other});
    for(const k of ['open_to','step_free','closed'])if(k in meta(m,id))meta(m,other)[k]=meta(m,id)[k];
    return other;
  }
  function join(m,id,other){
    const s=item(m,id),t=item(m,other);
    assert(id!==other&&t?.cells&&s.level===t.level,'Choose another space on this level.');
    const cells=t.cells;
    drop(m,other);
    return space(m,s.level,cells,'','room',id);
  }
  function boundary(m,l,p){
    const own=owners(m,l),s=own.get(String(p));
    return near(p).some(q=>{
      const o=own.get(String(q));
      return (s||o)&&o!==s;
    })||['|','-','+'].includes(cell(m,l,p));
  }
  function gate(m,l,p,evidence=staff){
    const old=m.gates.find(g=>g.level===l&&eq(g.at,p));
    if(old)return old.id;
    assert(evidence!==staff||boundary(m,l,p),'Place a door on a wall or space boundary.');
    const id=next(m,'gate');
    write(m,l,p,'+',evidence);
    m.gates.push({id,level:l,at:p,open:evidence===staff,way:null,step_free:false});
    stamp(m,id,{name:'Door'},evidence);
    return id;
  }
  function mark(m,l,at,name,kind='landmark',evidence=staff,label=false){
    assert(markTypes.includes(kind),'Invalid point class.');
    const id=next(m,'mark');
    m.marks.push({id,level:l,at,kind,name});
    stamp(m,id,{label},evidence);
    return id;
  }
  function link(m,a,b,kind,name,landing,seconds){
    assert(landing.trim()&&name.trim(),'Name both landings.');
    const id=next(m,'link');
    for(const p of [a,b]){
      assert(cell(m,p.level,p.at)!=='+','A door cannot double as a landing.');
      write(m,p.level,p.at,'<');
    }
    m.links.push({id,a,b,kind,seconds,step_free:false});
    stamp(m,id,{name,landing,...(kind==='stair'?{step_free:false}:{})});
    return id;
  }
  function gateSteps(m,t){
    const path=line(t.at,t.to);
    return m.gates.filter(g=>g.level===t.level).flatMap(g=>{
      const i=path.findIndex(p=>eq(p,g.at));
      if(i<0)return [];
      const d=i===0?minus(path[1],path[0]):minus(path[i],path[i-1]);
      return dirs.some(v=>eq(v,d))&&(!path[i+1]||eq(minus(path[i+1],path[i]),d))?[[g,d]]:[];
    });
  }
  // An arrow records a stroke for review. Only cells and gate directions affect routes.
  function trace(m,t){
    const path=line(t.at,t.to);
    for(const p of path){
      assert(!['-','|'].includes(cell(m,t.level,p)),'A wall crosses this passage. Place a door or clear the wall first.');
      if(cell(m,t.level,p)===' ')write(m,t.level,p,'#');
    }
    for(const [g,d] of gateSteps(m,t)){g.way=t.both?null:d;stamp(m,g.id)}
  }
  function passage(m,level,at,to,both=false,evidence=staff){
    assert(!eq(at,to),'Choose two different cells.');
    const t={id:next(m,'passage'),level,at,to,both};
    if(evidence===staff)trace(m,t);
    m.editor.passages.push(t);
    stamp(m,t.id,{name:'Passage'},evidence);
    return t.id;
  }
  function move(m,id,l,d){
    const t=item(m,id);
    if(t.cells){
      const cells=t.cells.map(p=>plus(p,d));
      const own=owners(m,l);
      assert(cells.every(p=>point(m,l,p)&&(!own.has(String(p))||own.get(String(p))===id)&&!['|','-'].includes(cell(m,l,p))),
        'The space would overlap a wall or another space.');
      t.cells=[];
      space(m,l,cells,'','room',id);
    }else if(t.a){
      const end=t.a.level===l?t.a:t.b,p=plus(end.at,d);
      assert(free(cell(m,l,p))&&cell(m,l,p)!=='+','Move to a free landing cell.');
      if(!m.links.some(k=>k!==t&&[k.a,k.b].some(q=>q.level===l&&eq(q.at,end.at))))write(m,l,end.at,'.');
      end.at=p;write(m,l,p,'<');
    }else{
      const p=plus(t.at,d);
      if(m.gates.includes(t)){
        assert(boundary(m,l,p)&&cell(m,l,p)!=='+','Move the door to a free boundary.');
        write(m,l,t.at,'|');write(m,l,p,'+');
      }
      t.at=p;
      if(t.to){t.to=plus(t.to,d);trace(m,t)}
    }
    stamp(m,id);
  }
  function checks(m,l){
    const result={rooms:[],free:[],passages:[],scale:[]},own=owners(m,l);
    const gates=m.gates.filter(g=>g.level===l);
    for(const s of m.spaces.filter(s=>s.level===l)){
      if(!gates.some(g=>[g.at,...near(g.at)].some(p=>own.get(String(p))===s.id)))
        result.rooms.push({id:s.id,at:s.cells[0]||[0,0]});
    }
    m.levels[l].rows.forEach((row,y)=>[...row].forEach((c,x)=>{
      if(free(c)&&!own.has(String([x,y])))result.free.push({at:[x,y]});
    }));
    for(const t of m.editor.passages.filter(t=>t.level===l)){
      const steps=gateSteps(m,t);
      const path=line(t.at,t.to);
      const gap=path.some((p,i)=>{
        if(!free(cell(m,l,p)))return true;
        if(!i)return false;
        const q=path[i-1];
        return p[0]!==q[0]&&p[1]!==q[1]&&(!free(cell(m,l,[p[0],q[1]]))||
          !free(cell(m,l,[q[0],p[1]]))||cell(m,l,p)==='+'||cell(m,l,q)==='+');
      });
      const isolated=near(t.to).every(p=>!free(cell(m,l,p))||eq(p,path.at(-2)))&&
        !own.has(String(t.to))&&!m.marks.some(a=>a.level===l&&eq(a.at,t.to));
      if(gap||isolated||(!t.both&&!steps.length)||steps.some(([g,d])=>!g.open||(t.both?g.way:g.way==null||!eq(d,g.way))))
        result.passages.push({id:t.id,at:t.to,reason:gap?'Gap in the drawn path':isolated?'No onward connection':'Check gate direction or opening'});
    }
    if(!m.editor.floors[l].scaled)result.scale.push({at:[0,0]});
    return result;
  }

  // Two corresponding pairs determine a translation, rotation and uniform scale.
  function register([a,b],[u,v]){
    const [x,y]=minus(b,a),[dx,dy]=minus(v,u),n=x*x+y*y;
    assert(n>1e-8&&len([dx,dy])>.01,'Use two distinct pins on each drawing.');
    const c=(x*dx+y*dy)/n,s=(x*dy-y*dx)/n;
    return [c,s,-s,c,u[0]-c*a[0]+s*a[1],u[1]-s*a[0]-c*a[1]];
  }
  function scale(m,l,factor){
    const floor=m.levels[l],old=floor.rows,f=m.editor.floors[l];
    const w=Math.max(1,Math.round(old[0].length*factor)),h=Math.max(1,Math.round(old.length*factor));
    assert(factor>0&&w<=512&&h<=512,'Choose a scale within 512 cells on each side.');
    const sx=w/old[0].length,sy=h/old.length;
    const dest=([x,y])=>[Math.floor((x+.5)*sx),Math.floor((y+.5)*sy)];
    const own=owners(m,l),groups=new Map(),sources={};
    const rows=Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>{
      const p=[Math.floor((x+.5)/sx),Math.floor((y+.5)/sy)],id=own.get(String(p));
      if(id){if(!groups.has(id))groups.set(id,[]);groups.get(id).push([x,y])}
      if(f.sources[p])sources[[x,y]]=f.sources[p];
      const c=old[p[1]][p[0]];
      return c==='+'||c==='<'?'.':c;
    }));
    // Thin walls must survive downsampling, even when none of their centres were sampled.
    old.forEach((row,y)=>[...row].forEach((c,x)=>{
      if('|-'.includes(c)){
        const [i,j]=dest([x,y]);
        rows[j][i]=c;
      }
    }));
    for(const s of m.spaces.filter(t=>t.level===l)){
      s.cells=(groups.get(s.id)||[]).filter(([x,y])=>free(rows[y][x]));
    }
    // Preserve every door (including closed doors without a gate) and landing.
    old.forEach((row,y)=>[...row].forEach((c,x)=>{
      if(!'+<'.includes(c))return;
      const [i,j]=dest([x,y]);
      assert(!'+<'.includes(rows[j][i]),'Two doors or landings merge at this scale. Resolve them before rescaling.');
      rows[j][i]=c;
    }));
    for(const t of [...m.marks,...m.editor.passages].filter(t=>t.level===l)){
      t.at=dest(t.at);
      if(t.to)t.to=dest(t.to);
    }
    m.editor.passages=m.editor.passages.filter(t=>!eq(t.at,t.to));
    for(const end of m.links.flatMap(t=>[t.a,t.b]).filter(p=>p.level===l)){
      end.at=dest(end.at);
    }
    for(const g of m.gates.filter(t=>t.level===l))g.at=dest(g.at);
    floor.metres_per_cell=1;
    delete f.scaleHint;delete f.underWall;
    floor.rows=rows.map(r=>r.join(''));
    f.scaled=true;f.sources=sources;
    for(const img of f.images)img.matrix=img.matrix.map((v,i)=>v*(i%2?sy:sx));
  }
  function fromFloor(d){
    const m=fresh(d.building||'Office'),h=d.grid.length,w=d.grid[0].length;
    const l=addLevel(m,d.floor||(!d.evacuation&&d.name)||'Level 1',w,h,d.metres===1,plan);
    m.levels[l].rows=d.grid.map(r=>r.replaceAll('#','|').replaceAll('?',' '));
    const f=m.editor.floors[l];
    setSite(m,d.site,plan);
    f.up=d.up||'';f.root=d.evacuation?.provenance?.root||'';
    const p=([x,y])=>[Math.min(w-1,Math.floor(w*x/1000)),Math.min(h-1,Math.floor(h*y/1000))];
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(d.grid[y][x]==='+')gate(m,l,[x,y],plan);
    if(d.evacuation){
      const {topology,network}=d.evacuation;
      const used=new Set();
      const area=s=>(s.bounds[2]-s.bounds[0])*(s.bounds[3]-s.bounds[1]);
      // Boxes can overlap. Smaller spaces claim their observed floor first.
      for(const s of [...topology.spaces].sort((a,b)=>area(a)-area(b))){
        const cells=box(p(s.bounds),p(s.bounds.slice(2))).filter(q=>free(cell(m,l,q))&&!used.has(String(q)));
        if(cells.length){
          space(m,l,cells,s.name||s.type.replaceAll('_',' '),s.type,null,plan);
          cells.forEach(q=>used.add(String(q)));
        }
      }
      for(const g of topology.portals){
        const [x,y,u,v]=g.segment;
        gate(m,l,p([(x+u)/2,(y+v)/2]),plan);
      }
      for(const a of topology.features){
        if(a.role==='outdoor_place'||a.role==='assembly_point')continue;
        if(a.code)continue;
        const exit=a.role==='exit';
        mark(m,l,p(a.xy),exit?'Exit':'You are here',exit?'exit_point':'landmark',plan);
      }
      const points=new Map(network.points.map(q=>[q.id,q.xy]));
      for(const a of network.passages){
        if(a.evidence!=='printed_arrow')continue;
        const s=p(points.get(a.starts_at)),t=p(points.get(a.ends_at));
        if(!eq(s,t))passage(m,l,s,t,false,plan);
      }
    }
    if(!d.evacuation)for(const a of d.labels){
      const id=mark(m,l,a.point,a.label,'landmark',plan,true);
      if(a.cue)stamp(m,id,{cue:a.cue},plan);
    }
    for(const route of d.walks){
      route.legs.forEach((leg,i)=>{
        const a=route.points[i],b=route.points[i+1];
        if(!eq(a,b))passage(m,l,a,b,false,walk);
        if(leg.label){
          const id=mark(m,l,b,leg.label,'landmark',walk);
          if(leg.cue)stamp(m,id,{cue:leg.cue},walk);
        }
      });
    }
    if(d.metres&&d.metres!==1)f.scaleHint=d.metres;
    return validate(m);
  }
  // Splice a single converted floor into a building, keeping its storey ID,
  // user-visible floor number and neighbouring floors. Import IDs are local.
  function replaceFloor(m,l,src){
    validate(src);
    assert(src.levels.length===1&&!src.links.length,'Choose one floor without vertical links.');
    assert(!m.links.some(t=>t.a.level===l||t.b.level===l),'Remove the links to this floor before replacing its plan.');
    const storey=m.levels[l].storey,number=m.editor.floors[l].number;
    const removed=new Set(atLevel(m,l).map(t=>t.id));
    for(const list of [m.spaces,m.zones,m.gates,m.marks,m.editor.passages,m.holds])
      for(let i=list.length-1;i>=0;i--)if(removed.has(list[i].id||list[i].zone))list.splice(i,1);
    for(const id of removed)delete m.editor.info[id];
    m.levels[l]={...structuredClone(src.levels[0]),storey};
    const notes=structuredClone(src.editor.floors[0]);
    Object.assign(notes,{number,pending:false,images:[]});
    m.editor.floors[l]=notes;
    stamp(m,storey,{},notes.source==='plan'?plan:notes.source==='walk'?walk:staff);
    const ids=new Map();
    for(const [source,dest,prefix] of [[src.spaces,m.spaces,'space'],[src.gates,m.gates,'gate'],
        [src.marks,m.marks,'mark'],[src.editor.passages,m.editor.passages,'passage']]){
      for(const t of source){
        const id=next(m,prefix);
        ids.set(t.id,id);
        dest.push({...structuredClone(t),id,level:l});
        if(t.cells)m.zones.push({...structuredClone(zone(src,t.id)),id,part_of:storey});
        m.editor.info[id]=structuredClone(meta(src,t.id));
      }
    }
    for(const value of Object.values(notes.underWall||{})){
      if(value.id)value.id=ids.get(value.id);
    }
    for(const h of src.holds)if(ids.has(h.zone))m.holds.push({...h,zone:ids.get(h.zone)});
  }
  function fromWalk(d){
    assert(d.legs.length&&d.legs.length<=200,'Empty or overlong walk.');
    const points=[[0,0]];
    for(const leg of d.legs){
      const v=[[1,0],[0,1],[-1,0],[0,-1]][['right','down','left','up'].indexOf(leg.heading)];
      assert(v&&Number.isInteger(leg.steps)&&leg.steps>=1&&leg.steps<=400,'Invalid walk step.');
      points.push(plus(points.at(-1),v.map(n=>n*leg.steps)));
    }
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),offset=[2-Math.min(...xs),2-Math.min(...ys)];
    const m=fresh(d.building||'Office'),l=addLevel(m,d.floor||'Walk',Math.max(...xs)+offset[0]+3,Math.max(...ys)+offset[1]+3,false,walk);
    setSite(m,d.site,walk);
    m.editor.floors[l].up=d.reference||'';
    mark(m,l,offset,d.origin||'Start','landmark',walk);
    d.legs.forEach((leg,i)=>{
      const a=plus(points[i],offset),b=plus(points[i+1],offset);
      line(a,b).forEach(p=>write(m,l,p,'#',walk));
      passage(m,l,a,b,false,walk);
      const id=mark(m,l,b,leg.label||'Stop','landmark',walk);
      if(leg.landmark)stamp(m,id,{cue:[leg.side,leg.landmark].filter(Boolean).join(' · ')},walk);
    });
    return validate(m);
  }
  function sample(){
    const m=fresh('Garden offices'),l=addLevel(m,'Ground floor',34,21,true);
    addLevel(m,'First floor',34,21,true);
    paint(m,l,box([1,1],[32,19]),'|');
    for(const [a,b,name,type] of [
      [[2,2],[9,8],'Reception','lobby'],[[11,2],[20,8],'Studio','office'],[[22,2],[26,8],'Pine','room'],
      [[28,2],[31,8],'Lift','elevator_shaft'],[[2,10],[31,10],'Gallery','hallway'],
      [[2,12],[12,18],'Library','room'],[[14,12],[23,18],'Workshop','room'],[[25,12],[31,18],'Cedar','room']
    ])space(m,l,box(a,b),name,type,null,name==='Studio'?plan:staff);
    for(const p of [[6,9],[15,9],[24,9],[29,9],[6,11],[18,11]])gate(m,l,p);
    mark(m,l,[1,10],'West exit','exit_point');
    write(m,l,[1,10],'.');
    mark(m,l,[9,10],'Blue clock');
    passage(m,l,[11,10],[28,10],true);
    link(m,{level:0,at:[29,5]},{level:1,at:[29,5]},'lift','Lift A','Lift A · L1',30);
    m.holds.push({unit:'Design',zone:m.spaces[1].id,from:0,until:0});
    return m;
  }
  return {fresh,setSite,replaceFloor,addLevel,space,drop,paint,toggleWall,join,split,gate,mark,passage,link,move,checks,scale,register,world,events,read,
    validate,fromFloor,fromWalk,sample,History,zone,item,atLevel,loc,meta,owners,stamp,write,free,cell,point,near,
    eq,minus,len,line,box,dirs,staff,plan,walk,trace,spaceTypes,markTypes};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=LevelEditor;
