// Offline staff editor. Images stay in memory and never enter a map or an event.
function mapEditor(E){
  const $=id=>el('ed'+id), canvas=$('Canvas'),ctx=canvas.getContext('2d');
  const tools=[
    ['select','Select / move','V','M4 3l15 10-7 1-3 7z'],
    ['pan','Pan / zoom','H','M12 2v20M2 12h20M9 5l3-3 3 3M5 9l-3 3 3 3M9 19l3 3 3-3M19 9l3 3-3 3'],
    ['wall','Wall','W','M2 5h20v14H2zM2 12h20M8 5v7m8 0v7'],
    ['space','Name space','S','M3 3h18v13h-6v5H3zM7 7h10v5h-6v5H7z'],
    ['gate','Door / gate','D','M3 21h18M6 21V3h12v18M14 12h1'],
    ['passage','Passage','P','M3 8h18l-4-4M21 16H3l4 4'],
    ['exit','Exit point','X','M11 3H4v18h7M9 12h12l-4-4m4 4-4 4'],
    ['link','Vertical link','U','M2 20h6v-6h6V8h7M4 10l6-6H5m5 0v5'],
    ['mark','Landmark','M','M12 22S4 15 4 10a8 8 0 1 1 16 0c0 5-8 12-8 12M9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0'],
    ['label','Label','T','M4 7V4h16v3M12 4v16M8 20h8'],
    ['erase','Eraser','E','M3 14 14 3l7 7-10 10H9zM8 9l7 7M10 20h11'],
    ['scale','Measure','R','M2 15 15 2l7 7L9 22zM6 11l3 3m1-7 3 3m1-7 3 3']
  ];
  const tips={
    select:'Select an item or drag to move it. Scroll to zoom.',pan:'Drag to pan. Scroll to zoom around the pointer.',
    wall:'Tap to add or remove a wall. Drag from a wall to clear it.',space:'Drag a rectangle to name a space.',
    gate:'Choose a cell on a wall or space boundary.',passage:'Choose the start and end cells of a passage.',
    exit:'Place an exit point on the grid.',link:'Choose the first landing on this level.',
    mark:'Place a landmark, checkpoint or meeting point.',label:'Click the grid to add a text label.',
    erase:'Click an item to remove it. Drag to erase grid cells.',scale:'Pick two points with a known distance between them.'
  };
  let history=new E.History(E.sample()),level=0,selectedId=null,tool='select',action='',first=null,drag=null;
  let panX=0,panY=0,z=20,dirty=false,hover=null,focus=null,alignment=null,linkStart=null;
  let mode='box',both=false,opacity=.68,opened=false;
  let images=new Map();
  const layers={Grid:true,Spaces:true,Walls:true,Doors:true,Passages:true,Marks:true,Labels:true,Photos:true};
  const m=()=>history.map,floor=()=>m().levels[level],data=()=>m().editor.floors[level];
  const size=()=>[floor().rows[0].length,floor().rows.length];
  const sc=([x,y])=>[panX+x*z,panY+y*z],center=([x,y])=>sc([x+.5,y+.5]);
  const xy=([x,y])=>[(x-panX)/z,(y-panY)/z];
  const inside=p=>E.point(m(),level,p);
  const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const input=(key,title,val='',attrs='')=>`<label>${title}<input id="ed${key}" value="${esc(val)}" maxlength="80" ${attrs}></label>`;
  const opt=(key,title,options,value)=>`<label>${title}<select id="ed${key}">${options.map(o=>{
    const [v,s]=Array.isArray(o)?o:[o,o.replaceAll('_',' ')];
    return `<option value="${esc(v)}" ${String(v)===String(value)?'selected':''}>${esc(s)}</option>`;
  }).join('')}</select></label>`;
  const button=(key,title,cls='')=>`<button type="button" class="${cls}" id="ed${key}">${title}</button>`;
  const setTip=(text=tips[tool],error=false)=>{
    const tip=$('Tip');
    tip.textContent=text;tip.classList.toggle('error',error);
    if(text===tips[tool]){
      const name=document.createElement('strong');
      name.textContent=tools.find(t=>t[0]===tool)[1]+' · ';
      tip.prepend(name);
    }
  };
  const fail=e=>setTip(e.message||'Cannot open this file.',true);
  const label=t=>E.zone(m(),t.id)?.name||t.name||E.meta(m(),t.id).name||t.kind||t.id;
  const title=l=>E.zone(m(),m().levels[l].storey).name||m().levels[l].storey;
  const current=()=>E.item(m(),selectedId);
  const palette=['#3d9d90','#8795d9','#d49848','#489ec2','#ac80bb','#60a66f'];
  function fit(){
    const W=canvas.clientWidth,H=canvas.clientHeight;
    if(!W||!H||level<0)return;
    const [w,h]=size();
    z=Math.max(.2,Math.min((W-32)/w,(H-106)/h,70));
    panX=(W-z*w)/2;panY=(H-z*h)/2;draw();
  }
  function zoom(factor,p=[canvas.clientWidth/2,canvas.clientHeight/2]){
    const [x,y]=xy(p);z=Math.max(.2,Math.min(140,z*factor));panX=p[0]-x*z;panY=p[1]-y*z;draw();
  }
  function line(a,b,color,width=1,dashed=false){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dashed?[5,4]:[]);
    ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();ctx.setLineDash([]);
  }
  function dot([x,y],r,fill,stroke='#fff',dash=false){
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
    ctx.strokeStyle=stroke;ctx.lineWidth=1.6;ctx.setLineDash(dash?[3,2]:[]);ctx.stroke();ctx.setLineDash([]);
  }
  function arrow(a,b,color,bothWays,low){
    line(a,b,color,2.4,low);
    for(const [p,q] of bothWays?[[a,b],[b,a]]:[[a,b]]){
      const theta=Math.atan2(q[1]-p[1],q[0]-p[0]);
      for(const angle of [theta+.5,theta-.5])line(q,[q[0]-8*Math.cos(angle),q[1]-8*Math.sin(angle)],color,2.5);
    }
  }
  function textAt([x,y],s,color='#173e4c',bg='#ffffffee',max=144){
    ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    let value=String(s).slice(0,50);
    while(value.length>2&&ctx.measureText(value).width>max)value=value.slice(0,-2)+'…';
    const w=ctx.measureText(value).width+11;
    ctx.fillStyle=bg;ctx.beginPath();ctx.roundRect(x-w/2,y-10,w,20,5);ctx.fill();ctx.fillStyle=color;ctx.fillText(value,x,y);
  }
  function picture(img,matrix,alpha){
    ctx.save();ctx.globalAlpha=alpha;ctx.translate(panX,panY);ctx.scale(z,z);ctx.transform(...matrix);
    ctx.drawImage(img,0,0);ctx.restore();
  }
  function draw(){
    const W=canvas.clientWidth,H=canvas.clientHeight,ratio=Math.min(2,window.devicePixelRatio||1);
    if(!W||!H)return;
    if(canvas.width!==Math.round(W*ratio)||canvas.height!==Math.round(H*ratio)){
      canvas.width=Math.round(W*ratio);canvas.height=Math.round(H*ratio);
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,W,H);
    const [w,h]=size(),list=E.atLevel(m(),level);
    const low=t=>E.meta(m(),t.id).trust<.7;
    const active=t=>selectedId===t.id;
    ctx.fillStyle='#fff';ctx.shadowColor='#809ca040';ctx.shadowBlur=14;ctx.fillRect(panX,panY,w*z,h*z);ctx.shadowBlur=0;
    if(alignment?.phase==='image'){
      const {img,frame:[x,y,k],src}=alignment;
      ctx.fillStyle='#e7edee';ctx.fillRect(0,0,W,H);ctx.drawImage(img,x,y,img.width*k,img.height*k);
      src.forEach(([u,v])=>dot([u*k+x,v*k+y],6,'#cf523a'));return;
    }
    if(layers.Photos)for(const record of data().images){
      const img=images.get(record.key);
      if(img)picture(img,record.matrix,record.opacity);
    }
    const showPicture=layers.Photos&&data().images.some(i=>images.has(i.key));
    const spaces=list.filter(t=>t.cells);
    const cellLow=p=>(data().sources[p]||data().source)==='plan';
    floor().rows.forEach((row,y)=>[...row].forEach((c,x)=>{
      const [u,v]=sc([x,y]);
      if(u>W||v>H||u+z<0||v+z<0)return;
      if('|-'.includes(c)&&layers.Walls){
        ctx.fillStyle='#324a57';ctx.fillRect(u,v,z+.3,z+.3);
        if(cellLow([x,y]))line([u,v+z/2],[u+z,v+z/2],'#fff4bf',1.5,true);
      }else if(E.free(c)){
        ctx.fillStyle=showPicture?'#9ccbd22e':'#f0f6f7';ctx.fillRect(u,v,z+.3,z+.3);
      }
    }));
    if(layers.Spaces)spaces.forEach((s,i)=>{
      const own=new Set(s.cells.map(String)),selected=active(s);
      const color=selected?'#007761':palette[i%palette.length];
      ctx.fillStyle=color+(selected?'54':showPicture?'33':'40');
      for(const [x,y] of s.cells){
        const [u,v]=sc([x,y]);ctx.fillRect(u,v,z+.2,z+.2);
        const pts=[[u,v],[u+z,v],[u+z,v+z],[u,v+z]];
        E.near([x,y]).forEach((p,k)=>{if(!own.has(String(p)))line(pts[k],pts[(k+1)%4],color,selected?2.8:1.55,low(s))});
      }
    });
    if(layers.Grid&&z>4){
      for(let x=0;x<=w;x++)line(sc([x,0]),sc([x,h]),'#26485721');
      for(let y=0;y<=h;y++)line(sc([0,y]),sc([w,y]),'#26485721');
    }
    if(layers.Labels&&layers.Spaces)for(const s of spaces){
      if(!s.cells.length)continue;
      const avg=[0,1].map(i=>s.cells.reduce((a,p)=>a+p[i],0)/s.cells.length);
      const mid=s.cells.reduce((a,b)=>E.len(E.minus(a,avg))<E.len(E.minus(b,avg))?a:b);
      const available=Math.sqrt(s.cells.length)*z;
      if(!active(s)&&available<28)continue;
      textAt(center(mid),label(s),active(s)?'white':'#1c4146',active(s)?'#006d60':'#ffffffdf',active(s)?160:Math.max(28,available));
    }
    if(layers.Passages)for(const t of list.filter(t=>t.to)){
      arrow(center(t.at),center(t.to),active(t)?'#042dd1':'#08688e',t.both,low(t));
    }
    for(const t of list.filter(t=>!t.cells&&!t.to)){
      const gate=m().gates.includes(t);
      if(!(gate?layers.Doors:layers.Marks))continue;
      const p=E.loc(t,level),[x,y]=center(p),r=Math.max(5,Math.min(z*.42,11));
      if(active(t))dot([x,y],r+6,'#a8e8d7','#006354');
      if(gate){
        ctx.fillStyle=t.open?'#ffd88a':'#ffe2c7';ctx.fillRect(x-r,y-r,2*r,2*r);
        ctx.strokeStyle='#a3530c';ctx.lineWidth=1.8;ctx.setLineDash(low(t)?[3,2]:[]);
        ctx.strokeRect(x-r,y-r,2*r,2*r);ctx.setLineDash([]);
        if(t.way)arrow([x-t.way[0]*r,y-t.way[1]*r],[x+t.way[0]*r,y+t.way[1]*r],'#974710',false,false);
        else line([x-r*.55,y],[x+r*.55,y],'#a3530c',2);
      }else{
        const color=t.a?'#623692':t.kind==='exit_point'?'#11705e':'#194a65';
        if(!E.meta(m(),t.id).label){
          dot([x,y],r,color,low(t)?'#ffb342':'#fff',low(t));
          ctx.fillStyle='white';ctx.font='bold '+Math.max(9,r*1.35)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.fillText(t.a?'↕':t.kind==='exit_point'?'↗':'•',x,y);
        }
        if(layers.Labels&&(z>=10||active(t)))textAt([x,y-(E.meta(m(),t.id).label?0:r+12)],t.b?.level===level?E.meta(m(),t.id).landing||label(t):label(t),'white',color);
      }
    }
    if(focus)dot(center(focus),Math.max(10,z*.72),'#f4af322b','#db7510');
    if(first)dot(center(first),6,'#007965');
    if(first&&hover&&inside(hover))line(center(first),center(hover),'#12675e',2,true);
    if(drag?.cells){
      ctx.fillStyle='#046dd653';
      for(const p of drag.cells)ctx.fillRect(...sc(p),z,z);
    }
    if(alignment)for(const p of alignment.dst)dot(sc(p),6,'#cb4733');
  }

  const dialog=$('Dialog');
  let submitDialog,cancelJob;
  function form(title,fields,ok,fn){
    $('DialogTitle').textContent=title;$('Fields').innerHTML=fields;$('OK').textContent=ok;
    $('OK').disabled=false;$('Progress').textContent='';submitDialog=fn;
    if(!dialog.open)dialog.showModal();
  }
  $('Close').onclick=()=>dialog.close();
  dialog.onclose=()=>{cancelJob?.();cancelJob=null;$('Fields').replaceChildren()};
  $('Form').onsubmit=async e=>{
    e.preventDefault();
    try{if(await submitDialog?.()!==false)dialog.close()}
    catch(err){$('Progress').textContent=err.message;$('OK').disabled=false}
  };
  function edit(fn){
    const id=history.change(fn,inCatalog()?level:null);
    if(typeof id==='string')selectedId=id;
    dirty=true;focus=null;refresh();
  }
  function choose(name,id=selectedId){
    first=null;drag=null;focus=null;linkStart=null;alignment=null;action='';tool=name;selectedId=id;
    if(tool==='space')mode='box';
    for(const b of $('Tools').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.tool===name));
    canvas.style.cursor=name==='pan'?'grab':name==='select'?'default':'crosshair';
    setTip();refresh();
  }
  function canUndo(stack){
    return stack.length>0&&(!inCatalog()||stack.at(-1).level===level);
  }
  function undo(redo=false){
    if(!canUndo(redo?history.future:history.past))return;
    history.undo(redo);dirty=true;level=Math.min(level,m().levels.length-1);
    if(inCatalog()&&data().pending){navigate(buildingIndex,level);return}
    choose('select',null);fit();setTip(redo?'Edit restored.':'Edit undone.');
  }
  function inspect(){
    const t=current()||E.zone(m(),floor().storey),id=t.id,attr=E.meta(m(),id);
    const isSpace=!!t.cells,isFloor=t.class==='storey',isGate=m().gates.includes(t),isMark=m().marks.includes(t);
    const managed=isSpace||isFloor||isGate||t.a;
    const cls=isGate?'zone_interface':t.a?'vertical_link':t.to?'passage':isMark?t.kind:E.zone(m(),id)?.class;
    let html='';
    const toolOption=(key,name,values,value,fn)=>{
      html+=opt(key,name,values,value);
      queueMicrotask(()=>{if($(key))$(key).onchange=e=>fn(e.target.value)});
    };
    if(tool==='passage')toolOption('Flow','Draw new passage',[[0,'One way'],[1,'Two ways']],+both,v=>both=v==='1');
    if(tool==='space')toolOption('Paint','Space tool',[['box','New rectangle'],['brush','Paint new space'],...(isSpace?[['add','Extend selected space']]:[])],mode,v=>{mode=v;setTip('Drag over cells to paint the space.')});
    html+=`<b>${esc(label(t))}</b><div class="edTrust ${attr.trust<.7?'low':''}">${esc(attr.source||'map')} · ${Number(attr.trust??1).toFixed(2)} trust ${attr.trust<.7?' · check':''}</div>`;
    html+=isMark||isSpace||t.a?opt('Class','Class',isMark?E.markTypes:isSpace?E.spaceTypes:['lift','stair'],t.a?t.kind:cls):`<div class="edEmpty">Class · ${esc(cls)}</div>`;
    html+=input('Name','Name',label(t));
    if(isMark)html+=input('Cue','Orientation cue',attr.cue);
    if(isFloor&&data().scaleHint)html+=button('UseScale','Convert '+data().scaleHint+' m cells to 1 m');
    if(isFloor){
      const building=m().zones.find(z=>z.class==='building');
      if(building&&!inCatalog())html+=input('SiteName','Building',building.name)+input('Site','Site',E.zone(m(),building.part_of)?.name);
      html+=input('Up','Top of map faces',data().up);
    }
    if(isFloor||isSpace)html+=input('Team','Team responsible',m().holds.filter(h=>h.zone===id&&!h.until).map(h=>h.unit).join(', '),'placeholder="Team name"');
    if(t.a)html+=input('Landing','Second landing · '+esc(title(t.b.level)),attr.landing||'')+
      input('Seconds','Seconds each way',t.seconds,'type="number" min="0"')+button('Other','Go to other landing ↗');
    if(isGate)html+=opt('Open','Gate',[['open','Open'],['closed','Closed']],t.open?'open':'closed')+
      opt('Way','Direction',[['','Both ways'],['1,0','Right →'],['-1,0','Left ←'],['0,-1','Up ↑'],['0,1','Down ↓']],String(t.way||''));
    if(t.to)html+=opt('Dir','Direction',[[0,'One way'],[1,'Two ways']],+t.both)+button('Reverse','Reverse direction')+
      '<div class="edEmpty">Arrows stay in the editor. Gate direction controls movement on the grid.</div>';
    if(managed){
      html+=opt('Access','Step-free',[['','Unknown'],['yes','Yes'],['no','No']],attr.step_free==null?'':attr.step_free?'yes':'no');
      html+=input('Audience','Open to · audiences',(attr.open_to||[]).join(', '),'placeholder="visitor, employee"');
    }
    html+=button('Apply','Apply changes','primary');
    if(isSpace)html+='<div class="edPair">'+button('Join','Join')+button('Split','Split')+'</div>';
    if(!isFloor)html+=button('Delete','Remove item','edDanger');
    if(isFloor)html+=`<div class="edEmpty">${size().join(' × ')} cells · ${data().scaled?'1 m grid':'Scale needed'}<br>${m().spaces.filter(s=>s.level===level).length} spaces · ${m().gates.filter(g=>g.level===level).length} gates</div>`;
    $('Inspect').innerHTML=html;
    if($('UseScale'))$('UseScale').onclick=()=>{
      try{edit(map=>E.scale(map,level,data().scaleHint));fit();setTip('Grid rescaled. Inspect narrow rooms and doors.')}
      catch(err){fail(err)}
    };
    $('Apply').onclick=()=>{try{
      edit(map=>{
        const target=E.item(map,id),name=$('Name').value.trim(),extra={name};
        if(!name)throw Error('Give the item a name.');
        if(isSpace||isFloor){
          const z=E.zone(map,id);z.name=name;
          if(isSpace){
            z.class=$('Class').value;
            for(const p of target.cells)if(['.','#'].includes(E.cell(map,level,p)))E.write(map,level,p,z.class==='hallway'?'#':'.');
          }else{
            const building=map.zones.find(z=>z.class==='building');
            if(building&&!inCatalog()){
              building.name=$('SiteName').value.trim();
              E.setSite(map,$('Site').value.trim());
            }
            map.editor.floors[level].up=$('Up').value.trim();
          }
          map.holds=map.holds.filter(h=>h.zone!==id||h.until);
          for(const unit of new Set($('Team').value.split(',').map(s=>s.trim()).filter(Boolean)))map.holds.push({unit,zone:id,from:0,until:0});
        }
        if(isMark){extra.cue=$('Cue').value.trim();target.name=name;target.kind=$('Class').value}
        if(isGate){
          target.open=$('Open').value==='open';extra.closed=!target.open;
          target.way=$('Way').value?$('Way').value.split(',').map(Number):null;
        }
        if(target.a){
          extra.landing=$('Landing').value.trim();
          if(!extra.landing)throw Error('Enter the second landing name.');
          target.seconds=Number($('Seconds').value);target.kind=$('Class').value;
        }
        if(t.to){target.both=$('Dir').value==='1';E.trace(map,target)}
        if(managed){
          extra.step_free=$('Access').value===''?null:$('Access').value==='yes';
          if(isGate||target.a){
            if(target.kind==='stair')extra.step_free=false;
            target.step_free=extra.step_free===true;
          }
          const values=$('Audience').value.split(',').map(s=>s.trim()).filter(Boolean);
          if(values.length||attr.open_to)extra.open_to=values;
        }
        E.stamp(map,id,extra);
      });
      setTip('Changes applied · staff edit');
    }catch(err){fail(err)}};
    if(t.a)$('Other').onclick=()=>{const end=t.a.level===level?t.b:t.a;level=end.level;choose('select',id);fit();focus=end.at;draw()};
    if(t.to)$('Reverse').onclick=()=>{try{edit(map=>{
      const a=E.item(map,id);[a.at,a.to]=[a.to,a.at];E.trace(map,a);E.stamp(map,id);
    })}catch(err){fail(err)}};
    if(isSpace){
      $('Join').onclick=()=>{choose('select',id);action='join';setTip('Click another space to merge into this one. Current name and settings win.')};
      $('Split').onclick=()=>{choose('select',id);action='split';setTip('Drag a rectangle around the part to separate.')};
    }
    if(!isFloor)$('Delete').onclick=()=>remove(id);
  }
  function remove(id){
    if(!id)return;
    try{edit(map=>E.drop(map,id));choose('select',null)}catch(err){fail(err)}
  }
  function refresh(){
    if(inCatalog())siteTrail();
    if(!E.atLevel(m(),level).some(t=>t.id===selectedId))selectedId=null;
    $('Level').replaceChildren(...m().levels.map((a,i)=>new Option(title(i),i)));
    $('Level').value=level;$('Building').textContent=m().zones.find(z=>z.class==='building')?.name||'Map editor';
    $('Undo').disabled=!canUndo(history.past);$('Redo').disabled=!canUndo(history.future);
    $('Scale').textContent=data().scaled?'1 cell = 1 m':data().scaleHint?data().scaleHint+' m per source cell':'Unscaled grid';
    const checks=E.checks(m(),level);
    $('Checks').replaceChildren();
    for(const [key,name] of Object.entries({rooms:'No door',free:'Unassigned cells',passages:'Passages to check',scale:data().scaleHint?'Convert to 1 m':'Missing scale'})){
      const arr=checks[key],b=document.createElement('button');let n=0;
      b.textContent=arr.length+'  '+name;b.disabled=!arr.length;b.dataset.check=key;
      b.onclick=()=>{
        if(key==='scale'){choose(data().scaleHint?'select':'scale',null);return}
        const issue=arr[n%arr.length];focus=issue.at;selectedId=issue.id||null;inspect();
        z=Math.max(z,26);panX=canvas.clientWidth/2-(focus[0]+.5)*z;panY=canvas.clientHeight/2-(focus[1]+.5)*z;
        setTip((issue.reason||name)+' · '+(n%arr.length+1)+' of '+arr.length+' · click again for next');n++;draw();
      };
      $('Checks').append(b);
    }
    inspect();imagePanel();draw();
  }
  function imagePanel(){
    $('Images').replaceChildren();
    data().images.forEach((r,i)=>{
      const row=document.createElement('div'),loaded=images.has(r.key);
      row.innerHTML=`<label>Plan ${i+1} · ${loaded?'opacity':'reload picture'}<input type="range" min="0" max="100" value="${Math.round(r.opacity*100)}"></label>`+
        button('Reload'+i,loaded?'Replace':'Reload')+' '+(loaded?button('Pin'+i,'Pin ×2'):'')+' '+button('Remove'+i,'Remove');
      $('Images').append(row);
      row.querySelector('input').oninput=e=>{r.opacity=Number(e.target.value)/100;dirty=true;draw()};
      $('Reload'+i).onclick=()=>pickImage(i);
      if(loaded)$('Pin'+i).onclick=()=>align(i,images.get(r.key));
      $('Remove'+i).onclick=()=>edit(map=>{map.editor.floors[level].images.splice(i,1)});
    });
    $('Under').disabled=data().images.length>=8;
    $('Under').textContent=data().images.length?'＋ Overlay photo':'＋ Add underlay';
  }
  function align(i,img){
    studio.classList.remove('showInspector');$('Details').textContent='Inspector';
    choose('select',null);
    alignment={i,img,phase:'map',dst:[],src:[]};
    setTip('Pin 1 of 2 · choose a point on the current map. Esc cancels.');
  }
  function pin(pos){
    const a=alignment;
    if(a.phase==='map'){
      a.dst.push(xy(pos));
      if(a.dst.length===2){
        const k=Math.min((canvas.clientWidth-24)/a.img.width,(canvas.clientHeight-94)/a.img.height);
        a.frame=[(canvas.clientWidth-k*a.img.width)/2,(canvas.clientHeight-k*a.img.height)/2,k];a.phase='image';
      }
    }else{
      const [x,y,k]=a.frame;
      a.src.push([(pos[0]-x)/k,(pos[1]-y)/k]);
      if(a.src.length===2){
        alignment=null;
        const matrix=E.register(a.src,a.dst);
        attach(a.img,a.i,matrix);setTip('Aligned using the two pins. Adjust opacity to compare.');return;
      }
    }
    setTip(a.phase==='map'?'Pin 2 of 2 · choose a second map point.':'Photo · click matching point '+(a.src.length+1)+' of 2.');
    draw();
  }
  function attach(img,i,matrix){
    const key='image-'+(++imageID);
    images.set(key,img);
    edit(map=>{
      const f=map.editor.floors[level];
      f.images[i]={key,matrix,opacity:i ? .47 : opacity};
    });
  }
  function underlay(img,i){
    if(i===undefined)i=data().images.length;
    if(i>0&&!data().images[i]){align(i,img);return}
    const [w,h]=size(),old=data().images[i];
    attach(img,i,old?.matrix||[w/img.width,0,0,h/img.height,0,0]);
  }
  let imageID=Date.now(),replaceIndex;
  function pickImage(i){replaceIndex=i;$('Image').click()}
  $('Under').onclick=()=>pickImage(undefined);
  for(const name of Object.keys(layers)){
    const label=document.createElement('label'),c=document.createElement('input');
    c.type='checkbox';c.checked=true;c.onchange=()=>{layers[name]=c.checked;draw()};
    label.append(c,name);$('Layers').append(label);
  }

  const local=(event)=>{
    const r=canvas.getBoundingClientRect();return [event.clientX-r.left,event.clientY-r.top];
  };
  function hit(p){
    const items=E.atLevel(m(),level);
    return items.find(t=>!t.cells&&!t.to&&E.eq(E.loc(t,level),p)&&(m().gates.includes(t)?layers.Doors:layers.Marks))||
      items.find(t=>layers.Passages&&t.to&&E.line(t.at,t.to).some(q=>E.eq(q,p)))||
      items.find(t=>layers.Spaces&&t.cells?.some(q=>E.eq(q,p)));
  }
  function gestureCells(d,end){
    if(action==='split'||tool==='space'&&mode==='box')return E.box(d.start,end);
    return [...new Map([...d.cells,...E.line(d.end,end)].map(q=>[String(q),q])).values()];
  }
  canvas.onpointerdown=e=>{
    if(drag||e.button===2)return;
    const pos=local(e),p=xy(pos).map(Math.floor);
    if(alignment){try{pin(pos)}catch(err){fail(err)}return}
    const pan=plain||tool==='pan'||e.button===1||e.altKey;
    if(!pan&&!inside(p))return;
    canvas.setPointerCapture(e.pointerId);
    drag={pos,start:p,end:p,pan,x:panX,y:panY,shift:e.shiftKey,hit:pan?null:hit(p),cells:[p]};
    focus=null;
  };
  canvas.onpointermove=e=>{
    const pos=local(e),p=xy(pos).map(Math.floor);hover=p;
    $('Coord').textContent=inside(p)?'x '+p[0]+'   y '+p[1]:'Grid '+size().join(' × ');
    if(drag?.pan){panX=drag.x+pos[0]-drag.pos[0];panY=drag.y+pos[1]-drag.pos[1]}
    else if(drag&&inside(p)){
      drag.cells=gestureCells(drag,p);drag.end=p;
    }
    if(drag||first)draw();
  };
  canvas.onpointercancel=()=>{drag=null;draw()};
  canvas.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.15:1/1.15,local(e))};
  canvas.onpointerup=e=>{
    const d=drag;drag=null;
    if(!d||d.pan)return;
    const p=d.end,moved=!E.eq(p,d.start);
    try{
      if(action==='join'){
        const other=E.owners(m(),level).get(String(p));
        edit(map=>E.join(map,selectedId,other));choose('select');
      }else if(action==='split'){
        form('Split space',input('NewName','New space name','New room','required'),'Split',()=>{
          edit(map=>E.split(map,selectedId,d.cells,$('NewName').value));choose('select')
        });
      }else if(tool==='select'){
        selectedId=d.hit?.id||null;
        if(moved&&selectedId)edit(map=>E.move(map,selectedId,level,E.minus(p,d.start)));
        refresh();
      }else if(tool==='wall')edit(map=>E.toggleWall(map,level,d.cells,d.shift));
      else if(tool==='erase'){
        if(!moved&&d.hit)remove(d.hit.id);
        else edit(map=>E.paint(map,level,d.cells,' '));
      }else if(tool==='space'){
        if(mode==='add'&&current()?.cells)edit(map=>E.space(map,level,d.cells,'','room',selectedId));
        else form('Name this space',input('NewName','Space name','','required')+opt('NewType','Class',E.spaceTypes,'room'),'Create space',()=>{
          edit(map=>E.space(map,level,d.cells,$('NewName').value.trim(),$('NewType').value));
          choose('select');
        });
      }else if(tool==='gate')edit(map=>E.gate(map,level,p));
      else if(['mark','exit','label'].includes(tool)){
        const kind=tool==='exit'?'exit_point':'landmark';
        form(tool==='label'?'Add label':tool==='exit'?'Add exit':'Add landmark',input('NewName','Name',tool==='exit'?'Exit':'','required')+
          (tool==='mark'?opt('NewType','Class',E.markTypes,kind):''),'Add',()=>{
          edit(map=>E.mark(map,level,p,$('NewName').value,$('NewType')?.value||kind,E.staff,tool==='label'));
          choose('select');
        });
      }else if(tool==='link'){
        if(linkStart){
          const a=linkStart;
          edit(map=>E.link(map,a.end,{level,at:p},a.kind,a.name,a.landing,a.seconds));
          choose('select');
        }else{
          const levels=m().levels.flatMap((f,i)=>i===level||m().editor.floors[i].pending?[]:[[i,title(i)]]);
          if(!levels.length)throw Error('Define a second floor in this building first.');
          form('Connect two levels',opt('Kind','Connection',['stair','lift'],'stair')+
            input('NewName','Landing on '+esc(title(level)),'','required')+opt('Dest','Other level',levels,levels[0][0])+
            input('NewLanding','Name of other landing','','required')+input('Travel','Seconds each way',20,'type="number" min="0" required'),
            'Choose other landing',()=>{
              linkStart={end:{level,at:p},kind:$('Kind').value,name:$('NewName').value,landing:$('NewLanding').value,seconds:Number($('Travel').value)};
              level=Number($('Dest').value);refresh();fit();focus=p;draw();setTip('Place '+linkStart.landing+' on '+title(level)+'.');
            });
        }
      }else if(tool==='passage'||tool==='scale'){
        if(moved&&!first)first=d.start;
        if(!first){first=p;setTip('Choose the second point. Esc cancels.')}
        else{
          const a=first;first=null;
          const distance=E.len(E.minus(p,a));
          if(!distance)throw Error('Pick two different cells.');
          if(tool==='passage'){
            edit(map=>E.passage(map,level,a,p,both));setTip(both?'Two-way path drawn.':'One-way stroke drawn. Check its gate direction.');
          }else{
            form('Set the grid scale',`<p>${distance.toFixed(2)} cells · ${data().scaled?'about '+distance.toFixed(2)+' m':'unscaled'}. This redraws the level at one metre per cell. Inspect narrow rooms and doors afterwards.</p>`+
              input('Distance','Known distance in metres','','type="number" step="any" min="0.05" required'),'Apply scale',()=>{
              edit(map=>E.scale(map,level,Number($('Distance').value)/distance));choose('select',null);fit()
            });
          }
        }
      }
    }catch(err){fail(err)}
    draw();
  };
  for(const [i,[name,title,key,path]] of tools.entries()){
    if([0,2,9].includes(i))$('Tools').insertAdjacentHTML('beforeend',`<div class="edHeading">${i===0?'Navigate':i===2?'Draw':'Annotate'}</div>`);
    const b=document.createElement('button');b.title=title+' ('+key+')';b.dataset.tool=name;b.setAttribute('aria-label',title);
    b.innerHTML=`<svg viewBox="0 0 24 24"><path d="${path}"/></svg><span>${title}</span><kbd>${key}</kbd>`;
    b.onclick=()=>choose(name);$('Tools').append(b);
  }
  $('Deselect').onclick=()=>choose('select',null);
  $('Level').onchange=()=>{level=Number($('Level').value);choose('select',null);fit()};
  $('Add').onclick=()=>{
    const [w,h]=size();
    form('Add a level',input('NewName','Level name','Level '+(m().levels.length+1),'required')+
      '<div class="edPair">'+input('Width','Columns',w,'type="number" min="1" max="512"')+input('Height','Rows',h,'type="number" min="1" max="512"')+'</div>'+
      '<p>One metre per cell. Keep a common origin and orientation across levels.</p>','Add level',()=>{
      let l;edit(map=>{l=E.addLevel(map,$('NewName').value,Number($('Width').value),Number($('Height').value))});
      level=l;choose('select',null);fit();
    });
  };
  $('Fit').onclick=fit;$('In').onclick=()=>zoom(1.25);$('Out').onclick=()=>zoom(.8);
  $('Undo').onclick=()=>undo();$('Redo').onclick=()=>undo(true);
  function help(){
    form('Map a floor',`<p>Photograph the whole plan straight on, in good light. Avoid glare. Use <b>${inCatalog()?'Scan':'Photo of the plan'}</b> or drop a picture here. Nothing leaves this page by itself: ChatGPT or Gemini sees the picture when you paste it there, the host when you Convert on host.</p>
    <p>Click the pencil to edit. Dashed outlines need checking. Select an item and apply its details. Use Measure to calibrate. Download before leaving.</p>
    <p>For a second picture choose Overlay photo. Pick two points on this map, then the same points in order on the photo.</p>
    <div class="edPair">${tools.map(t=>'<div style="min-width:42%"><kbd>'+t[2]+'</kbd> '+t[1]+'</div>').join('')}</div>
    <p>Alt-drag to pan · Wheel to zoom · 0 to fit · Delete removes the selection · Esc cancels · Ctrl Z undoes · Ctrl Shift Z redoes · ? opens help.</p>`,'Got it');
  }
  $('Help').onclick=help;
  document.addEventListener('keydown',e=>{
    if(studio.classList.contains('catalogOnly')||$('Canvas').closest('[hidden]')||dialog.open||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
    const key=e.key.toLowerCase();
    if(key==='?')return help();
    if(key==='0')return fit();
    if(plain)return;
    if((e.ctrlKey||e.metaKey)&&key==='z'){e.preventDefault();return undo(e.shiftKey)}
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(key==='escape')return choose('select',null);
    if(key==='delete'||key==='backspace'){e.preventDefault();return remove(selectedId)}
    const t=tools.find(t=>t[2].toLowerCase()===key);if(t){e.preventDefault();choose(t[0])}
  });

  function install(map,picture){
    if(inCatalog())return installFloor(map,picture);
    history=new E.History(map);fromDraft=null;level=0;dirty=false;images.clear();
    choose('select',null);fit();
    if(picture){
      underlay(picture);history.past=[];refresh();
    }
    const missing=data().images.length&&!picture;
    setTip(missing?'Map opened. Reload each underlay to restore the photos.':data().scaled?'Level ready. Select an item to inspect it.':'Unscaled plan · check dashed items and measure a known length.');
  }
  async function photo(file){
    if(file.size>20000000)throw Error('Use an image below 20 MB.');
    const img=await createImageBitmap(file);
    if(img.width*img.height>36000000){img.close();throw Error('Choose a smaller photo.')}
    const k=Math.min(1,1800/Math.max(img.width,img.height)),c=document.createElement('canvas');
    c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
    const context=c.getContext('2d');context.fillStyle='white';context.fillRect(0,0,c.width,c.height);
    context.drawImage(img,0,0,c.width,c.height);img.close();
    return c;
  }
  function showPhoto(img){
    const enabled=service?.editor;
    const pending=atFloor()&&data().pending;
    const methods=[['gemini','ChatGPT or Gemini · your account'],...(enabled?[['host','Convert on host · Gemini Flash']]:[]),['local','Trace grid locally'],...(pending?[]:[['layer','Underlay on this level']])];
    const gem=Gemini.gem.get();
    const which=Gemini.chat.get(),chatName=()=>Gemini.CHATS[$('Chat').value][0];
    const gemini='<div id="edGem"><p><b>ChatGPT or Gemini, signed in.</b> '+(gem?'Your Gem holds the prompt: paste the picture there and send.':'Two pastes in the chat: the picture, then the prompt; then send.')+'</p>'+
      (gem?'':opt('Chat','Chat',Object.entries(Gemini.CHATS).map(([k,[n]])=>[k,n]),which))+
      '<div class="edPair">'+button('GemGo',gem?'1. Copy picture · open your Gem':'1. Copy picture · open '+Gemini.CHATS[which][0],'primary')+(gem?'':button('GemPrompt','2. Copy prompt'))+'</div>'+
      '<p class="edGemSay" aria-live="polite"></p>'+
      '<label>'+(gem?'2':'3')+'. The chat\'s answer (its JSON)<textarea id="edGemAnswer" rows="5" placeholder="Paste the chat\'s reply here (its Copy button), then Convert"></textarea></label>'+
      '<details><summary>One paste: use a Gemini Gem</summary><p>In Gemini, make a Gem once (Gems → New Gem), paste the prompt as its instructions, save it and copy its address here.</p>'+
      '<div class="edPair">'+button('GemCopy','Copy prompt')+'</div>'+input('GemUrl','Gem address',gem,'placeholder="https://gemini.google.com/gem/…"')+'</details></div>';
    form('Photo of the plan','<img alt="Selected plan">'+opt('Method','Use this image',methods,methods[0][0])+
      (enabled?'<div id="edAuth">'+opt('Model','Model',['gemini-3.8-flash','gemini-3.6-flash'],'gemini-3.8-flash')+
       (service.local_staff?'':input('Code','Mapper staff code','','type="password" autocomplete="off"'))+
       '<p>Convert sends this photo through the host to Google Gemini. Only send a plan you can share.</p></div>':
       '')+'<p id="edLocal">Trace grid detects lines only.</p>'+gemini+
       (inCatalog()?'<p>Plan for <b>'+esc(siteTitle())+'</b>. Other floors stay unchanged.</p>':'<p>Conversion replaces the open map. Download first to keep edits.</p>'),'Convert',async()=>{
      const method=$('Method').value;
      if(method==='layer'){toggle(false);underlay(img);return}
      const replace=inCatalog() ? !pending : dirty;
      if(replace&&!confirm(inCatalog()?'Replace this floor plan and its edits?':'Replace the current map and its edits?'))return false;
      if(method==='gemini'){
        const url=$('GemUrl').value.trim();
        if(url&&!Gemini.gemOK(url))throw Error('A Gem address looks like https://gemini.google.com/gem/…');
        Gemini.gem.set(url);
        const r=Gemini.read($('GemAnswer').value);
        if(r.plan){
          // an opening the reference cannot hold (not on a shared wall, no floor both sides) stays a closed wall, as
          // the prompt asks of an uncertain one; the rest of the answer is not lost for it
          // a box over one before it is left out and named, as a door off a shared wall is left closed
          const spaceErr=/^(Conflicting boxes|Invalid bounds|Label outside|Check box)/,spaces=[],dropped=[];
          for(const s of r.plan.spaces){try{compileReference({...r.plan,spaces:[...spaces,s],openings:[]});spaces.push(s)}
            catch(err){if(spaceErr.test(err.message))dropped.push(String(s?.label||'?'));else spaces.push(s)}}
          const plan={...r.plan,spaces},closed=[];
          const openings=plan.openings.filter((o,k)=>{try{compileReference({...plan,openings:[o]});return true}catch{closed.push(k+1);return false}});
          install(E.fromFloor(compileReference({...plan,openings})),img);toggle(false);
          setTip('Converted from the answer · dashed items need checking'+(dropped.length?' · '+dropped.length+' room'+(dropped.length>1?'s':'')+' left out, over another ('+dropped.join(', ')+'): draw '+(dropped.length>1?'them':'it')+' in':'')+(closed.length?' · '+closed.length+' door'+(closed.length>1?'s':'')+' left closed, not on a shared wall (number '+closed.join(', ')+')':'')+'.');return;
        }
        install(E.fromFloor(checkFloor(Gemini.compileFloor({raw:r.observation,width:img.width,height:img.height,model:'gemini (signed in)',version:'v2'}))),img);toggle(false);setTip('Converted from the answer · dashed items need checking.');return;
      }
      if(method==='local'){
        const pitch=Math.max(3,img.width/64,img.height/80);
        const grid=scanGrid(img.getContext('2d').getImageData(0,0,img.width,img.height),0,[0,0,img.width,img.height],pitch);
        install(E.fromFloor({grid,labels:[],walks:[],floor:'New level'}),img);toggle(false);return;
      }
      const code=$('Code')?.value.trim();
      if(!service.local_staff&&!code)throw Error('Enter the Mapper staff code.');
      if($('Code'))$('Code').value='';
      $('OK').disabled=true;$('Method').disabled=true;
      const abort=new AbortController(),start=Date.now();
      const tick=()=>{$('Progress').textContent='Converting on host · '+Math.floor((Date.now()-start)/1000)+' s · Close to cancel'};
      tick();const timer=setInterval(tick,1000),timeout=setTimeout(()=>abort.abort(),135000);
      cancelJob=()=>abort.abort();
      try{
        const body=new FormData();body.append('model',$('Model').value);
        body.append('picture',await new Promise(r=>img.toBlob(r,'image/png')),'plan.png');
        const res=await fetch('/mapper-api/plan',{method:'POST',headers:staffHeaders(code),body,signal:abort.signal});
        const data=await res.json().catch(()=>({}));
        if(!res.ok)throw Error(data.error||(res.status===403?(service.local_staff?'Local access failed. Check the host staff file.':'Check the staff code.'):'Conversion failed. The current level is unchanged.'));
        if(!dialog.open||abort.signal.aborted)return false;
        const map=E.fromFloor(checkFloor(data));
        install(map,img);toggle(false);setTip('Converted in '+((Date.now()-start)/1000).toFixed(1)+' s · dashed items need checking.');
      }catch(err){
        if(!dialog.open)return false;
        throw Error(abort.signal.aborted?'Timed out. Try a smaller picture or trace locally.':err.message);
      }finally{
        clearInterval(timer);clearTimeout(timeout);cancelJob=null;
        if($('Method'))$('Method').disabled=false;
      }
    });
    $('Fields').querySelector('img').src=img.toDataURL('image/jpeg',.78);
    const say=t=>{const p=$('Fields').querySelector('.edGemSay');if(p)p.textContent=t};
    const gemURL=()=>{const u=$('GemUrl').value.trim();return Gemini.gemOK(u)?u:Gemini.CHATS[$('Chat')?.value||'gemini'][1]};
    if($('Chat'))$('Chat').onchange=()=>{Gemini.chat.set($('Chat').value);$('GemGo').textContent='1. Copy picture · open '+chatName()};
    $('GemGo').onclick=async()=>{
      try{await Gemini.copyPicture(img);window.open(gemURL(),'_blank','noopener');
        say(Gemini.gemOK($('GemUrl').value.trim())?'Picture copied. In your Gem press Ctrl+V (⌘V), send, then copy its answer here.':'Picture copied. In '+chatName()+' press Ctrl+V (⌘V), then come back for the prompt.')}
      catch(err){say('The picture was not copied ('+err.message+'). Save it and attach it in the chat with +.')}
    };
    const prompt=async()=>{try{await Gemini.copyPrompt();say('Prompt copied. In the chat press Ctrl+V (⌘V) after the picture and send; then copy its answer here (its Copy button).')}catch(err){say('The prompt was not copied: '+err.message)}};
    if($('GemPrompt'))$('GemPrompt').onclick=prompt;
    $('GemCopy').onclick=prompt;
    $('Method').onchange=()=>{
      $('Gem').hidden=$('Method').value!=='gemini';
      $('Local').hidden=$('Method').value!=='local';
      if($('Auth'))$('Auth').hidden=$('Method').value!=='host';
      $('OK').textContent=$('Method').value==='layer'?'Add underlay':'Convert';
    };
    $('Method').onchange();
  }
  async function load(file,kind){
    if(!file)return;
    const context=history,initialLevel=level,initialMode=inCatalog();
    const stillHere=()=>context===history&&initialLevel===level&&initialMode===inCatalog()&&!treeOpen;
    if(inCatalog()&&(!atFloor()||treeOpen)){
      if(file.type.startsWith('image/'))return status('Choose a floor before adding a scan.');
      try{if(file.size>64000000)throw Error('Choose a smaller file.');readSite(JSON.parse(await file.text()))}
      catch(err){status(err.message)}
      return;
    }
    try{
      if(kind==='layer'||kind==='camera'||file.type.startsWith('image/')){
        const img=await photo(file);
        if(!stillHere())return;
        if(kind==='layer'){
          studio.classList.remove('showInspector');$('Details').textContent='Inspector';
          underlay(img,replaceIndex);
        }else showPhoto(img);
        return;
      }
      if(file.size>32000000)throw Error('Choose a map below 32 MB.');
      const json=JSON.parse(await file.text());
      if(!stillHere())return;
      if(inCatalog()&&json.format==='nina.site/1')return readSite(json);
      const map=json.format==='nina.floor/1'?E.fromFloor(checkFloor(json)):json.format==='nina.plan/1'?E.fromFloor(compileReference(json)):
        json.format==='nina.walk/1'?E.fromWalk(json):E.read(json);
      if(inCatalog()){
        if(data().pending||confirm('Replace only this floor plan and its edits?'))installFloor(map);
      }else if(!dirty||confirm('Replace your current map? Download first to keep edits.'))install(map);
    }catch(error){if(inCatalog())status(error.message);else fail(error)}
  }
  for(const [id,kind] of [['File','open'],['ScanFile','open'],['Camera','camera'],['Image','layer']]){
    $(id).onchange=e=>{const file=e.target.files[0];e.target.value='';load(file,kind)};
  }
  $('Photo').onclick=()=>$('Camera').click();$('Open').onclick=()=>$('File').click();
  const studio=el('studio');
  studio.ondragover=e=>e.preventDefault();
  studio.ondrop=e=>{e.preventDefault();if(!dialog.open)load(e.dataTransfer.files[0],'open')};
  function download(name,value){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
    a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }
  $('Save').onclick=()=>form(inCatalog()?'Export building':'Download map',
    opt('Format','Format',[['level','Building map + editor notes'],['map','Building map only'],['events','Staff events · map_edit + map_told']],'level')+
    (inCatalog()?'<p>Use Save site to keep every building. This export contains only the current building.</p>':'')+
    '<p>The default file reopens with all levels, notes and pins. Photos stay on this device. Reattach them after reopening.</p>'+
    '<p>The world reads cells and gates. Staff events assert the whole map outright. Check the plan before applying them.</p>'+
    (m().editor.floors.some(f=>!f.scaled)?'<p><b>Missing scale.</b> Use this as a draft only. Measure before using distances.</p>':''),'Download',()=>{
      const format=$('Format').value;
      download('nina-'+format,format==='events'?E.events(m()):format==='map'?E.world(m()):m());
      if(format==='level'&&!inCatalog())dirty=false;
    });
  let plain=true,fromDraft=null;
  function toggle(close){
    studio.classList.remove('showInspector');$('Details').textContent='Inspector';
    plain=close;studio.classList.toggle('edPlain',plain);
    $('Edit').setAttribute('aria-expanded',String(!plain));
    $('Edit').title=plain?'Edit map':'Close edit panel';$('Edit').setAttribute('aria-label',$('Edit').title);
    choose('select',null);fit();
    if(plain)setTip('Drag to pan · click the pencil to edit.');
  }
  $('Edit').onclick=()=>toggle(!plain);
  function open(draft,url){
    leaveCatalog();
    const key=draft&&JSON.stringify(draft);
    if(key&&key!==fromDraft&&dirty&&!confirm('Load this floor instead? Download the edited map first to keep it.'))return;
    stop();resetHandoff();surveying=false;el('classic').hidden=true;el('floorStudio').hidden=true;
    document.body.classList.add('editing');studio.hidden=false;
    for(const id of ['visitor','staff','plan','editor'])el(id).setAttribute('aria-pressed',String(id==='editor'));
    if(key&&key!==fromDraft){
      try{install(E.fromFloor(draft));fromDraft=key}
      catch(e){toggle(true);fail(e);return}
    }
    if(url&&!data().images.length){
      const img=new Image(),session=history;
      img.onload=()=>{if(history===session&&level===0&&!data().images.length)underlay(img)};
      img.src=url;
    }
    toggle(!draft);
    if(!opened&&!draft){
      let firstTime=true;
      try{firstTime=!localStorage.getItem('mapper-editor-help');localStorage.setItem('mapper-editor-help','1')}catch{}
      if(firstTime)help();
    }
    opened=true;
  }
  // Site navigation lives in this same card. The floor canvas is mounted only at a leaf.
  const C=siteCatalog(E);
  let unmountMap=null;
  let site=null,buildingIndex=-1,treeOpen=false,standalone=null,siteDirty=false;
  const siteImages=new Map();
  const inCatalog=()=>!!standalone;
  const atFloor=()=>inCatalog()&&buildingIndex>=0&&level>=0;
  const onPlan=()=>atFloor()&&!data().pending;
  const floorName=(map,i)=>{
    const z=E.zone(map,map.levels[i].storey),n=map.editor.floors[i].number;
    return z.name==='Floor '+n?z.name:'Floor '+n+' · '+z.name;
  };
  const displayFloors=map=>map.editor.floors.map(({number,pending},i)=>({number,pending,i})).sort((a,b)=>b.number-a.number);
  const caption=(b,i)=>floorName(site.buildings[b].map,i);
  const status=msg=>$('SiteStatus').textContent=msg;
  const buildingName=b=>C.building(site.buildings[b].map).name;
  const siteTitle=()=>[site.name,buildingIndex>=0&&buildingName(buildingIndex),atFloor()&&caption(buildingIndex,level)].filter(Boolean).join(' → ');
  const row=(text,note,b,i=-1)=>`<button class="catRow" data-building="${b}" data-floor="${i}"><strong>${esc(text)}</strong><small>${esc(note)}</small><span>›</span></button>`;
  function siteTrail(){
    if(!inCatalog())return;
    const crumbs=site?[site.name]:['Create map'];
    if(buildingIndex>=0)crumbs.push(buildingName(buildingIndex));
    if(atFloor())crumbs.push(caption(buildingIndex,level));
    $('Trail').innerHTML=crumbs.map((title,i)=>`<button title="${esc(title)}" data-crumb="${i}" ${i===crumbs.length-1?'aria-current="page"':''}>${esc(title)}</button>`).join('<span>→</span>');
    $('Trail').querySelectorAll('button').forEach(btn=>btn.onclick=()=>{
      const index=Number(btn.dataset.crumb);
      navigate(index?buildingIndex:-1,index===2?level:-1);
    });
  }
  function siteTree(){
    if(!site){$('Tree').replaceChildren();return}
    $('Tree').innerHTML=`<h3>Site tree</h3><button data-building="-1" class="catRoot">${esc(site.name)}</button>`+
      site.buildings.map(({map},b)=>`<details ${b===buildingIndex?'open':''}>
        <summary>${esc(buildingName(b))}</summary>
        <button data-building="${b}">All floors</button>
        ${displayFloors(map).map(f=>`<button data-building="${b}" data-floor="${f.i}" ${b===buildingIndex&&level===f.i?'aria-current="page"':''}>${esc(caption(b,f.i))} <small>${f.pending?'○':'●'}</small></button>`).join('')}
      </details>`).join('')+button('TreeAdd','＋ Add building','catLink');
    $('TreeAdd').onclick=()=>addBuilding();
  }
  function bindRows(){
    $('CatalogPage').querySelectorAll('[data-building]').forEach(btn=>{
      btn.onclick=()=>navigate(Number(btn.dataset.building),Number(btn.dataset.floor??-1));
    });
  }
  function addBuilding(){
    const example='Use one number or a range. For example, -2:3 includes ground floor 0.';
    const pin=!!site.geography&&buildingIndex<0;
    form('Add building',input('NewBuilding','Building name','','required placeholder="Building A"')+
      input('Range','Floors','0','required placeholder="-2:3"')+'<p>'+example+'</p><p id="edRangePreview"></p>',pin?'Place on map':'Add building',()=>{
        const b=site.create($('NewBuilding').value,$('Range').value);
        dirty=true;
        if(pin)navigate(-1,-1,b);else navigate(b);
      });
    showRange();
  }
  function showRange(){
    const update=()=>{
      try{const ns=C.numbers($('Range').value);$('RangePreview').textContent=ns.length===1?'Floor '+ns[0]:ns.length+' floors · '+ns.join(', ')}
      catch(e){$('RangePreview').textContent=e.message}
    };
    $('Range').oninput=update;update();
  }
  function addNumbers(){
    form('Add floors',input('Range','Floor number or range','','required placeholder="-2:3"')+'<p id="edRangePreview"></p>','Add floors',()=>{
      // Appending catalog entries must not be undone by the floor brush.
      const extended=structuredClone(m());
      C.addFloors(extended,$('Range').value);
      site.buildings[buildingIndex]=new E.History(extended);
      dirty=true;navigate(buildingIndex);
    });
    showRange();
  }
  function workspace(show){
    studio.classList.toggle('catalogOnly',!show);
    $('CatalogPage').hidden=show;
    $('TreeButton').setAttribute('aria-expanded',String(treeOpen));
    $('TreeButton').disabled=!site;
    $('SiteSave').hidden=!site;
    $('Details').hidden=!show;
    $('Photo').textContent='Scan';
    $('Open').textContent='Import';
    $('Save').textContent='Export';
    $('Open').title='Import one floor';
    $('Save').title='Export this building';
    $('CatalogPage').classList.toggle('onlyTree',treeOpen);
    $('Tree').hidden=!site;
  }
  function navigate(b=-1,i=-1,pin=-1){
    unmountMap?.();unmountMap=null;
    treeOpen=false;buildingIndex=b;level=i;
    if(b>=0)history=site.buildings[b];
    studio.classList.remove('showInspector');
    $('Details').textContent='Inspector';
    status('');siteTrail();siteTree();
    const main=$('CatalogMain');
    main.replaceChildren();main.scrollTop=0;$('CatalogPage').scrollTop=0;
    workspace(onPlan());
    if(onPlan()){toggle(true);return}
    const heading=(type,title,subtitle)=>`<div class="catType">${esc(type)}</div><h2>${esc(title)}</h2><p>${esc(subtitle)}</p>`;
    if(!site){
      main.innerHTML=heading('Site → Building → Floor','Create a map','Start with a site. Add buildings and choose a floor for each scan.')+
        '<form id="edStart">'+input('NewSite','Site name','','required placeholder="Riverside campus"')+
        '<button class="primary">Create site →</button></form><div class="catLinks">'+button('SiteOpen','Open site file')+button('Single','Single floor tools')+'</div>';
      $('Start').onsubmit=e=>{
        e.preventDefault();
        try{site=new C.Site($('NewSite').value);dirty=true;navigate()}
        catch(err){status(err.message)}
      };
    }else if(b<0){
      main.innerHTML='<div class="smTitle"><h2>'+esc(site.name)+'</h2>'+button('BuildingAdd','＋ Add building','primary')+'</div>'+
        '<div id="siteMap"></div>'+
        site.buildings.map(({map},j)=>row(buildingName(j),map.levels.length+(map.levels.length===1?' floor':' floors'),j)).join('')+
        '<div class="catLinks">'+button('NewMap','New map')+button('SiteOpen','Open site file')+button('Single','Single floor tools')+'</div>';
      unmountMap=SiteMap.mount(el('siteMap'),site,{name:buildingName,open:j=>navigate(j),selected:pin,changed:()=>{dirty=true;status('')}});
      $('BuildingAdd').onclick=addBuilding;
      $('NewMap').onclick=()=>{
        if(dirty&&!confirm('Start a new site and discard unsaved changes?'))return;
        site=null;siteImages.clear();dirty=false;navigate();
      };
    }else if(i<0){
      const floors=displayFloors(m()),count=floors.filter(f=>!f.pending).length;
      main.innerHTML=heading('Building',buildingName(b),count+' of '+floors.length+' floors mapped')+
        button('Numbers','＋ Add floors','primary')+floors.map(f=>row(caption(b,f.i),f.pending?'Add plan':'View map',b,f.i)).join('');
      $('Numbers').onclick=addNumbers;
    }else{
      main.innerHTML=heading('Floor plan',caption(b,i),'Photograph the whole evacuation plan straight on in good light. You can also upload a scan or a converted floor file.')+
        button('Scan','Photograph evacuation plan','primary')+button('UploadScan','Upload scan or floor file')+
        button('Empty','Draw a blank floor','catLink')+
        (canUndo(history.future)?button('Restore','Redo floor edit','catLink'):'');
      if($('Restore'))$('Restore').onclick=()=>{history.undo(true);dirty=true;navigate(b,i)};
      $('Scan').onclick=()=>$('Camera').click();
      $('UploadScan').onclick=()=>$('ScanFile').click();
      $('Empty').onclick=()=>form('Blank floor',input('Width','Columns',34,'type="number" min="1" max="512" required')+
        input('Height','Rows',21,'type="number" min="1" max="512" required')+'<p>One metre per cell.</p>','Draw floor',()=>{
          const src=E.fresh();E.addLevel(src,'Floor',Number($('Width').value),Number($('Height').value));installFloor(src);
        });
    }
    if($('Single'))$('Single').onclick=()=>{leaveCatalog();studio.hidden=true;document.body.classList.remove('editing');floorTools.open()};
    if($('SiteOpen'))$('SiteOpen').onclick=()=>$('SiteFile').click();
    bindRows();
  }
  function installFloor(src,img){
    const l=level,b=buildingIndex;
    history.change(map=>{
      E.replaceFloor(map,l,src);
      if(img){
        const key='image-'+(++imageID),rows=map.levels[l].rows;
        map.editor.floors[l].images.push({key,opacity,matrix:[rows[0].length/img.width,0,0,rows.length/img.height,0,0]});
        images.set(key,img);
      }
    },l);
    dirty=true;navigate(b,l);toggle(false);
  }
  function readSite(json){
    const next=C.Site.read(json);
    if(dirty&&!confirm('Open another site and discard unsaved changes?'))return;
    site=next;siteImages.clear();dirty=false;navigate();
  }
  // Nina's plugin (nina.js): the site as it is, opened from her Drive, saved there
  window.ninaMapper={E,site:()=>site,building:()=>buildingIndex,saved:()=>{dirty=false},
    open:json=>{const next=C.Site.read(json);site=next;siteImages.clear();dirty=false;navigate()}};
  $('SiteFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    try{
      if(f.size>64000000)throw Error('Choose a site file under 64 MB.');
      readSite(JSON.parse(await f.text()));
    }catch(err){status(err.message)}
  };
  $('SiteSave').onclick=()=>{download('nina-site',site.file());dirty=false;status('Site downloaded. Photos stay on this device.')};
  $('TreeButton').onclick=()=>{
    if(treeOpen){
      treeOpen=false;
      workspace(onPlan());
      if(onPlan())fit();
      return;
    }
    treeOpen=true;siteTree();bindRows();workspace(false);
  };
  function showInspector(show){
    studio.classList.toggle('showInspector',show);
    $('Details').textContent=show?'Map':'Inspector';
    if(!show)fit();
  }
  $('Details').onclick=()=>showInspector(!studio.classList.contains('showInspector'));
  $('Right').addEventListener('click',e=>{
    if(studio.classList.contains('showInspector')&&['edJoin','edSplit','edOther','edApply'].includes(e.target.id)
        &&!$('Tip').classList.contains('error'))showInspector(false);
  });
  $('Checks').addEventListener('click',()=>{if(studio.classList.contains('showInspector'))showInspector(false)},true);
  function enterCatalog(){
    floorTools.pause();stop();resetHandoff();surveying=false;
    if(!standalone){
      standalone={history,level,dirty,images};
      dirty=siteDirty;images=siteImages;
    }
    el('classic').hidden=true;el('floorStudio').hidden=true;studio.hidden=false;
    document.body.classList.add('editing');studio.classList.add('catalogMode');
    $('Catalog').hidden=false;
    for(const id of ['visitor','staff','plan','editor'])el(id).setAttribute('aria-pressed',String(id==='plan'));
    navigate();
  }
  function leaveCatalog(){
    if(!standalone)return;
    unmountMap?.();unmountMap=null;
    siteDirty=dirty;
    ({history,level,dirty,images}=standalone);standalone=null;treeOpen=false;
    studio.classList.remove('catalogOnly','catalogMode','showInspector');
    $('Catalog').hidden=true;$('Details').hidden=true;
    $('Photo').textContent='Photo of the plan';$('Open').textContent='Upload / Open';$('Save').textContent='Download ↓';
    $('Open').title='';$('Save').title='';
  }
  for(const id of ['visitor','staff'])el(id).addEventListener('click',()=>{
    leaveCatalog();
    studio.hidden=true;document.body.classList.remove('editing');el('editor').setAttribute('aria-pressed','false');
  },true);
  el('plan').onclick=enterCatalog;
  el('editor').onclick=()=>{floorTools.pause();open()};
  el('pPencil').onclick=()=>{floorTools.pause();const {d,url}=floorTools.current();open(d,url)};
  new ResizeObserver(()=>fit()).observe($('Stage'));
  el('pCapture').onclick=()=>{
    floorTools.pause();opened=true;open();$('Camera').click();
  };
  if(!el('local-floor')&&(location.hash==='#plan'||(!location.hash&&service?.editor_only)))enterCatalog();
  else if(location.hash==='#editor')open();
}
mapEditor(LevelEditor);
