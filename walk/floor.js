// Floor studio is local to this browser tab. The public route panel reads none of its state.
function floorStudio(){
  const view=new WorldMap(el('floorMap'));
  const info=s=>el('pNote').textContent=s;
  const summary=s=>el('pReadout').textContent=s;
  const valid=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
  const number=id=>Number(el(id).value);
  const blank=(start=null,scale=1)=>({start,scale,legs:[]});
  const fresh=(grid,source,name,metres=null)=>({format:'nina.floor/1',state:'unreviewed',source,name,metres,
    grid,labels:[],walks:[],active:blank(null,metres?Math.min(12,Math.round(.7/metres*1000)/1000):1)});
  let d, modeName='Setup', undo=[], rank=0, options=[], pin=false, firstTap=null, labelPoint;
  let picture=null, dir=0, crop, ref, action='', taps=[], overlay='', ticks=0, recording=false, stopTimer;
  let stepSource='manual',turn,pulse,rotation=null,loading=0;
  let dirty=false;
  const leaveOK=()=>!dirty || confirm('Replace this local floor draft? Export it first to keep a copy.');
  const visible=()=>!el('floorStudio').hidden;
  const showPhoto=on=>{
    el('floorMap').classList.toggle('comparing',on);
    el('pPhoto').setAttribute('aria-pressed',String(on));
    view.view.world.style.backgroundImage=on?'url('+overlay+')':'';
  };
  function resetInput(){
    el('pSteps').value=''; el('pAngle').value=0;
    el('pLabel').value='';el('pCue').value='';stepSource='manual';pin=false;
  }
  function page(name){
    halt();
    modeName=name;pin=false; firstTap=null;action='';taps=[];
    for(const id of ['Setup','Walk','Files']){
      el('p'+id+'Area').hidden=id!==name;
      el('p'+id).setAttribute('aria-pressed',String(id===name));
    }
    info({Setup:'Load a picture, or try the sample. Choose a tool and tap the grid to refine it.',
      Walk:'Set your initial direction. Match one straight leg at a time. Tap a label for its cue.',
      Files:'Local, unreviewed drafts only. Export before closing this page.'}[name]);
    render();
  }
  function install(draft,url=''){
    d=checkFloor(draft);refreshContext();undo=[];rank=0;dirty=false;overlay=url;
    el('pName').value=d.name;el('pScale').value=d.active.scale;
    el('pTool').value='start';el('pEdit').hidden=true;
    showPhoto(false);
    el('pDemo').hidden=d.source!=='sample';
    resetInput();page('Setup');render(true);
  }
  function forgetImage(){
    loading++;picture?.close();picture=null;
    el('pCanvas').width=1;el('pCalibration').hidden=true;el('pCols').disabled=false;
  }
  function sample(){
    forgetImage();
    const g=Array.from({length:15},(_,y)=>Array.from({length:25},(_,x)=>{
      if(!x || x===24 || !y || y===14)return '#';
      if(y===8)return x===12||x===20?'+':'#';
      if(y<8 && x===16)return y===4?'+':'#';
      return '.';
    }).join(''));
    const f=fresh(g,'sample','Sample office',.5);
    f.active=blank([3,11],1);
    f.labels=[{point:[3,11],label:'Entrance',cue:'Face along the hall.'}];
    install(f);
  }
  function pickLabel(l){
    summary(l.label+' · ['+l.point+'] · '+(l.cue||'No cue yet'));
    if(modeName==='Setup'){
      el('pTool').value='label';editLabel(l.point);
    }
    view.view.look(...l.point);
  }
  const button=(parent,text,fn)=>{
    const b=document.createElement('button');b.textContent=text;b.onclick=fn;parent.append(b);return b;
  };
  let renderId=0;
  async function render(fit=false){
    const stamp=++renderId;
    const a=d.active, n=a.legs.length;
    el('pOrientation').textContent=[d.site,d.building,d.floor,d.up?'↑ '+d.up:''].filter(Boolean).join(' · ');
    options=matchWalk(d.grid,a.start,a.scale,a.legs);
    if(!options[rank])rank=0;
    const path=options[rank];
    el('pHeading').textContent=(d.name||'Floor')+' · '+d.grid[0].length+' × '+d.grid.length+
      (d.metres?' · '+d.metres+' m/cell':' · unscaled');
    el('pFirst').hidden=!!n;el('pRelative').hidden=!n;
    el('pKeep').disabled=!n||!path||recording;
    el('pMatches').hidden=!n||!path||modeName!=='Walk';
    el('pBack').disabled=!rank; el('pForward').disabled=rank>=options.length-1;
    el('pRank').textContent='Match '+(rank+1)+' / '+options.length;
    el('pUndo').disabled=!n||recording;el('pRevert').disabled=!undo.length;
    el('pWorld').disabled=!a.start;
    const list=el('pList'), history=el('pHistory');
    list.replaceChildren();history.replaceChildren();
    for(const l of d.labels)button(list,l.label,()=>pickLabel(l));
    const m=toWorldMap(d);
    const pos=path?.points.at(-1)||a.start;
    m.agent={pos:pos||[0,0],ch:'@',name:n?'Proposed end':'Walk start'};
    for(const [i,l] of a.legs.entries()){
      const point=path?.points[i+1];
      const b=button(list,(i+1)+' · '+(l.label||'Bend')+' · '+l.steps+' steps · '+l.angle+'°'+
        (l.pin?' · pinned':''),()=>{
        summary((l.label||'Bend')+' · '+(point?'['+point+']':'no fit')+' · '+(l.cue||'No arrival cue'));
        if(point)view.view.look(...point);
      });
      if(i+1===n)b.className='active';
      if(point)m.entities.push({pos:point,id:'leg'+i,name:l.label||'Bend',ch:String(i+1)});
    }
    for(const [i,w] of d.walks.entries()){
      const row=document.createElement('p');history.append(row);
      row.append('Walk '+(i+1)+' · ');
      for(const [j,l] of w.legs.entries())button(row,l.label||'Bend '+(j+1),()=>{
        const p=w.points[j+1]; view.view.look(...p);
        summary((l.label||'Bend')+' · ['+p+'] · '+(l.cue||'No cue')+' · '+l.steps+' steps · '+l.source);
      });
      button(row,'Remove',()=>{
        if(!confirm('Remove this walk from the local draft?'))return;
        d.walks.splice(i,1);undo=[];dirty=true;render();
      });
    }
    if(!n)summary((a.start?'Start ['+a.start+']':'Set the start on a floor cell')+' · '+a.scale+' cells/step · '+
      d.labels.length+' labels · '+d.walks.length+' saved walks · Unreviewed');
    else if(!path)summary('No fit. Check the last turn, scale, count or wall. Undo the leg to correct it.');
    else summary((a.legs.at(-1).label||'End')+' · ['+pos+'] · '+(a.legs.at(-1).cue||'No cue')+
      (options.length>1?' · Several fits. Compare or pin the end.':' · One fit in search. Verify on site.'));
    await view.load(m);
    if(stamp!==renderId)return;
    view.els.get('@agent').style.display=pos?'':'none';
    const cells=view.grid.children,cell=([x,y])=>cells[y*m.cols+x];
    d.grid.forEach((row,y)=>[...row].forEach((v,x)=>{
      const c=cell([x,y]);
      c.classList.add(({'#':'wall','+':'door','?':'outside','.':'open'})[v]);
      c.title=x+', '+y;
    }));
    for(const w of d.walks)for(const p of traceCells(w.points))cell(p).classList.add('walked');
    if(path)for(const p of traceCells(path.points))cell(p).classList.add('proposed');
    if(fit)view.view.fit();
  }
  function editLabel(p){
    labelPoint=p;
    const l=d.labels.find(l=>sameCell(l.point,p));
    el('pEdit').hidden=false;
    el('pPlace').value=l?.label||'';el('pLandmark').value=l?.cue||'';
    info('Editing ['+p+']. Enter a name and a cue. An empty name removes the label.');
  }
  function edit(fn){
    const previous=structuredClone(d);
    fn();
    try{checkFloor(d);}catch{
      d=previous;info('This would invalidate a label, start or saved walk. Move or remove it first.');return;
    }
    undo.push(previous);if(undo.length>40)undo.shift();
    dirty=true;rank=0;render();
  }
  function tap(p){
    const tool=el('pTool').value,open=passable(d.grid,...p);
    if(recording)return;
    if(pin && d.active.legs.length){
      if(!open)return info('Pin a possible floor cell.');
      const a=structuredClone(d.active);
      a.legs.at(-1).pin=p;
      if(!matchWalk(d.grid,a.start,a.scale,a.legs).length)return info('No fit at this cell. Try another point or correct the leg.');
      d.active=a;dirty=true;pin=false;rank=0;render();info('End pinned.');return;
    }
    if(modeName!=='Setup'){
      const l=d.labels.find(l=>sameCell(l.point,p));
      if(l)pickLabel(l);
      else summary('Cell ['+p+'] · '+(open?'Possible floor':'Wall or unknown'));
      return;
    }
    if(['start','label','scale'].includes(tool)&&!open)return info('Choose an open cell or correct the wall first.');
    if(tool==='label')return editLabel(p);
    if(tool==='start'){
      if(d.active.legs.length)return info('Keep or undo the current walk before moving the start.');
      edit(()=>d.active.start=p);return;
    }
    if(tool==='scale'){
      if(!firstTap){firstTap=p;return info('Tap the other end of the counted straight walk.');}
      const count=number('pCount'),scale=Math.hypot(firstTap[0]-p[0],firstTap[1]-p[1])/count;
      firstTap=null;
      if(!Number.isInteger(count)||!valid(count,1,200)||!valid(scale,.1,12))return info('Check the step count and both points.');
      el('pScale').value=scale.toFixed(3);el('pScale').onchange();return;
    }
    const [x,y]=p,row=d.grid[y];
    if(tool==='#'&&row[x]==='+')return info('Mark unknown first to replace a door.');
    const tile=tool==='#'&&row[x]==='#'?'.':tool;
    edit(()=>{d.grid[y]=row.slice(0,x)+tile+row.slice(x+1);});
  }
  view.showTask=()=>{};
  view.view.world.addEventListener('click',e=>{
    const rect=view.view.world.getBoundingClientRect();
    const p=[Math.floor((e.clientX-rect.left)/view.view.px),Math.floor((e.clientY-rect.top)/view.view.px)];
    if(d.grid[p[1]]?.[p[0]])tap(p);
  });
  el('pTool').onchange=()=>{
    firstTap=null;el('pEdit').hidden=true;
    info('Tap the map to '+el('pTool').selectedOptions[0].textContent.toLowerCase()+'.');
  };
  el('pApply').onclick=()=>{
    const label=el('pPlace').value.trim(),cue=el('pLandmark').value.trim();
    edit(()=>{
      d.labels=d.labels.filter(l=>!sameCell(l.point,labelPoint));
      if(label)d.labels.push({label,cue,point:labelPoint});
    });
    el('pEdit').hidden=true;
  };
  el('pRevert').onclick=()=>{
    if(!undo.length)return;
    d=undo.pop();refreshContext();el('pEdit').hidden=true;el('pScale').value=d.active.scale;el('pName').value=d.name;render();
  };
  el('pScale').onchange=()=>{
    const scale=number('pScale');
    if(!valid(scale,.1,12)){el('pScale').value=d.active.scale;return info('Use 0.1–12 cells per step.');}
    edit(()=>d.active.scale=scale);
    info('Scale updated for this walk. Saved walks retain their own values.');
  };
  el('pName').onchange=()=>edit(()=>d.name=el('pName').value.trim());
  // Drafts intentionally omit pixels. Reattach the original without replacing edits.
  el('pPhoto').onclick=()=>overlay?showPhoto(el('pPhoto').getAttribute('aria-pressed')!=='true'):el('pCompareFile').click();
  el('pCompareFile').onchange=async e=>{
    const file=e.target.files[0],draft=d;
    e.target.value='';
    if(!file)return;
    let img;
    try{
      if(file.size>20000000)throw Error();
      img=await createImageBitmap(file);
      if(d!==draft)return;
      const turns=d.measurement?.quarter_turns??0;
      const [w,h]=turns%2?[img.height,img.width]:[img.width,img.height];
      const [x,y,X,Y]=d.measurement?.crop||[0,0,w,h];
      if(![x,y,X,Y,turns].every(Number.isFinite)||x<0||y<0||X>w||Y>h||x>=X||y>=Y)throw Error();
      const c=document.createElement('canvas'),cx=c.getContext('2d');
      const pitch=d.measurement?.pixels_per_cell;
      const width=pitch&&!d.extraction?d.grid[0].length*pitch:X-x;
      const height=pitch&&!d.extraction?d.grid.length*pitch:Y-y;
      if(!(width>0&&height>0&&width<=2*w&&height<=2*h))throw Error();
      const k=Math.min(1,1800/Math.max(width,height));
      c.width=Math.round(width*k);c.height=Math.round(height*k);
      cx.scale(k,k);cx.translate(w/2-x,h/2-y);cx.rotate(turns*Math.PI/2);
      cx.drawImage(img,-img.width/2,-img.height/2);
      overlay=c.toDataURL();showPhoto(true);
      info('Comparing with your picture. For manual alignment, open the pencil and use Pin ×2.');
    }catch{info('Choose the original picture in the same orientation, up to 20 MB.')}
    finally{img?.close()}
  };
  function refreshContext(){
    for(const k of ['Site','Building','Floor','Up']){
      const id=k.toLowerCase(),input=el('p'+k);
      input.value=d[id]||'';
      input.onchange=()=>edit(()=>d[id]=input.value.trim());
    }
  }
  function loadReference(text){
    try{
      const data=JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
      const next=data.format==='nina.plan/1'?compileReference(data):checkFloor(data);
      if(!leaveOK())return;
      forgetImage();
      install(next);el('pJson').value='';el('pPaste').open=false;
      info('Draft loaded. Check the walls and openings. Use Place or edit label to correct names and cues.');
    }catch(error){info('Cannot load draft. '+error.message);}
  }
  el('pUse').onclick=()=>loadReference(el('pJson').value);
  el('pPrompt').onclick=async()=>{
    const area=el('pPromptText');
    try{await navigator.clipboard.writeText(area.value);info('Prompt copied. Attach the plan in your chosen chat.');}
    catch{area.hidden=false;area.select();info('Copy the selected prompt.');}
  };
  el('pImport').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    if(f.size>160000)return info('File too large.');
    loadReference(await f.text());
  };
  function download(name,data){
    const link=document.createElement('a');
    const json=typeof data!=='string';
    link.href=URL.createObjectURL(new Blob([json?JSON.stringify(data,null,2):data],{type:json?'application/json':'text/plain'}));
    link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
  el('pExport').onclick=()=>{download('floor-draft.json',checkFloor(d));info('Export requested. Check your downloads before closing.');};
  el('pWorld').onclick=()=>download('floor-map.json',toWorldMap(d));
  el('pAscii').onclick=()=>download('floor-map.txt',asciiMap(d));
  el('pReset').onclick=()=>{if(leaveOK())sample();};
  function showSource(){
    const c=el('pCanvas'),cx=c.getContext('2d');
    c.width=dir%2?picture.height:picture.width;
    c.height=dir%2?picture.width:picture.height;
    cx.fillStyle='white';cx.fillRect(0,0,c.width,c.height);
    cx.save();cx.translate(c.width/2,c.height/2);cx.rotate(dir*Math.PI/2);
    cx.drawImage(picture,-picture.width/2,-picture.height/2);cx.restore();
    cx.lineWidth=Math.max(c.width/140,1);
    cx.strokeStyle='#c45d17';cx.strokeRect(crop[0],crop[1],crop[2]-crop[0],crop[3]-crop[1]);
    cx.strokeStyle='#007468';cx.fillStyle='#007468';
    if(ref){cx.beginPath();cx.moveTo(...ref[0]);cx.lineTo(...ref[1]);cx.stroke();}
    for(const p of taps){cx.beginPath();cx.arc(...p,c.width/80,0,Math.PI*2);cx.fill();}
    el('pCols').disabled=!!ref;
    el('pScaleText').textContent=ref?'Scale marked. Enter the known length and select Convert.':'Tap Set scale and mark both ends of a printed dimension.';
  }
  function resetCrop(){
    loading++;
    crop=[0,0,dir%2?picture.height:picture.width,dir%2?picture.width:picture.height];
    action='';ref=null;taps=[];showSource();
  }
  el('pPicture').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    const token=++loading;
    try{
      if(file.size>16000000||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error();
      const img=await createImageBitmap(file);
      if(img.width*img.height>24000000 || token!==loading){img.close();throw Error();}
      picture?.close();picture=img;dir=0;
      el('pCalibration').hidden=false;el('pMetres').value='';resetCrop();
      info('Rotate upright, crop and set a scale. Convert applies the photo to a new draft.');
    }catch{info('Choose a PNG, JPEG or WebP up to 16 MB and 24 megapixels.');}
  };
  el('pRotate').onclick=()=>{dir=(dir+3)%4;resetCrop();};
  for(const key of ['Crop','Measure'])el('p'+key).onclick=()=>{
    action=key;taps=[];showSource();
    info(key==='Crop'?'Tap opposite corners of the plan on the picture.':'Tap the two ends of the known length on the picture.');
  };
  el('pCanvas').onclick=e=>{
    if(!action)return info('Choose Crop or Set scale first.');
    const c=el('pCanvas'),rect=c.getBoundingClientRect();
    taps.push([Math.round((e.clientX-rect.left)*c.width/rect.width),Math.round((e.clientY-rect.top)*c.height/rect.height)]);
    if(taps.length===2){
      loading++;
      const [[x,y],[X,Y]]=taps;
      if(action==='Crop' && Math.abs(X-x)>25 && Math.abs(Y-y)>25){
        crop=[Math.min(x,X),Math.min(y,Y),Math.max(x,X),Math.max(y,Y)];info('Crop set.');
      }else if(action==='Measure' && Math.hypot(X-x,Y-y)>=10){
        ref=taps;info('Enter the printed length in metres.');
      }else info('Points too close. Select the tool again.');
      action='';taps=[];
    }
    showSource();
  };
  el('pSend').onclick=async()=>{
    const result=msg=>el('pResult').textContent=msg;
    if(!service?.vision || !picture || !leaveOK())return;
    if(!service.local_staff&&!el('pAccess').value.trim())return result('Enter the Mapper staff access code.');
    const [x,y,X,Y]=crop, metres=ref?number('pCell'):null;
    if(ref&&(!valid(metres,.05,2)||number('pMetres')<=0))return result('Enter the measured length and cell size.');
    const px=ref?Math.hypot(ref[0][0]-ref[1][0],ref[0][1]-ref[1][1])/number('pMetres')*metres:(X-x)/number('pCols');
    const cols=Math.ceil((X-x)/px),rows=Math.ceil((Y-y)/px);
    if(!valid(cols,8,64)||!valid(rows,4,80))return result('Adjust cell size to fit 8–64 columns and 4–80 rows.');
    const capture=document.createElement('canvas'),cx=capture.getContext('2d');
    const scale=Math.min(1,1800/Math.max(X-x,Y-y)),c=el('pCanvas');
    capture.width=Math.round((X-x)*scale);capture.height=Math.round((Y-y)*scale);
    cx.fillStyle='white';cx.fillRect(0,0,capture.width,capture.height);
    cx.scale(scale,scale);cx.translate(c.width/2-x,c.height/2-y);cx.rotate(dir*Math.PI/2);
    cx.drawImage(picture,-picture.width/2,-picture.height/2);
    const auth=el('pAccess').value.trim(), ticket=loading, before=JSON.stringify(d);
    el('pAccess').value='';el('pSend').disabled=true;
    result('Tracing room polygons, walls and doors…');
    try{
      const data=new FormData();
      data.append('picture',await new Promise(resolve=>capture.toBlob(resolve,'image/png')),'crop.png');
      data.append('cols',cols);data.append('rows',rows);
      if(metres)data.append('metres',metres);
      const response=await fetch('/mapper-api/extract',{method:'POST',headers:staffHeaders(auth),
        body:data,signal:AbortSignal.timeout(130000)});
      if(!response.ok){
        const body=await response.json().catch(()=>({}));
        return result(body.error||(response.status===403?(service.local_staff?'Local access failed. Check the host staff file.':'Check the Mapper staff code.'):'Extraction unavailable. Use Convert locally.'));
      }
      const next=checkFloor(await response.json());
      if(ticket!==loading || before!==JSON.stringify(d) || !visible() || modeName!=='Setup')
        return result('The picture or draft changed. Your edits were kept.');
      for(const field of ['site','building','floor','up'])next[field]=d.source==='sample'?'':d[field]||'';
      if(d.source!=='sample')next.name=d.name;
      next.measurement={quarter_turns:dir,crop,reference:ref,known_metres:ref?number('pMetres'):null,pixels_per_cell:px};
      install(next,capture.toDataURL());dirty=true;
      const msg=next.labels.length+' spaces. '+next.extraction.skipped_doors+' unresolved openings. Compare the image and set a start.';
      info(msg);result(msg);
    }catch{result('Could not complete extraction. Keep the current floor or use Convert locally.');}
    finally{el('pSend').disabled=false;}
  };
  el('pBuild').onclick=()=>{
    if(!picture)return info('Choose a floor picture first.');
    if(!leaveOK())return;
    try{
      const [x,y,X,Y]=crop,metres=ref?number('pCell'):null;
      if(ref&&(!valid(metres,.05,2)||number('pMetres')<=0))return info('Enter known metres and metres per cell.');
      if(!valid(number('pInk'),1,95))return info('Set sensitivity from 1 to 95.');
      const px=ref?Math.hypot(ref[0][0]-ref[1][0],ref[0][1]-ref[1][1])/number('pMetres')*metres:(X-x)/number('pCols');
      if(!Number.isFinite(px)||px<=0)throw Error('Check the grid width.');
      const c=document.createElement('canvas'),cx=c.getContext('2d');
      c.width=picture.width;c.height=picture.height;
      cx.fillStyle='white';cx.fillRect(0,0,c.width,c.height);cx.drawImage(picture,0,0);
      const grid=suppressSpecks(scanGrid(cx.getImageData(0,0,c.width,c.height),dir,crop,px,number('pInk')));
      const next=fresh(grid,'picture','New floor',metres);
      next.measurement={quarter_turns:dir,crop,reference:ref,known_metres:ref?number('pMetres'):null,pixels_per_cell:px};
      const canvas=el('pCanvas');
      c.width=Math.ceil(grid[0].length*px);c.height=Math.ceil(grid.length*px);
      cx.translate(canvas.width/2-x,canvas.height/2-y);cx.rotate(dir*Math.PI/2);
      cx.drawImage(picture,-picture.width/2,-picture.height/2);
      install(next,c.toDataURL());dirty=true;
      info('Draft converted. Use Compare image. Check the perimeter, close false gaps and mark doors.');
    }catch(e){info(e.message);}
  };
  function halt(){
    ticks++;clearTimeout(stopTimer);
    window.removeEventListener('devicemotion',motion);
    recording=false;el('pMotion').textContent='Start motion';
    for(const id of ['pSteps','pAdd','pAngle','pBearing'])el(id).disabled=false;
    for(const b of document.querySelectorAll('[data-angle]'))b.disabled=false;
    if(d){el('pUndo').disabled=!d.active.legs.length;el('pKeep').disabled=!d.active.legs.length||!options.length;}
  }
  function armTimeout(){
    clearTimeout(stopTimer);
    stopTimer=setTimeout(()=>{halt();info('Motion timed out. Check the values or type them manually.');},3500);
  }
  function motion(e){
    const a=e.accelerationIncludingGravity;
    if(!recording||!a||![a.x,a.y,a.z].every(Number.isFinite))return;
    armTimeout();
    if(pulse(e.timeStamp,a.x,a.y,a.z))el('pSteps').value=number('pSteps')+1;
    rotation=turn(e.timeStamp,Math.abs(a.z)>7?e.rotationRate?.alpha:null);
    if(d.active.legs.length)el('pAngle').value=rotation??'';
    if(number('pSteps')>=200){halt();info('Leg limit reached. Check the count.');}
  }
  el('pMotion').onclick=async()=>{
    if(recording){halt();info(d.active.legs.length&&rotation===null?'Turn unavailable. Enter it manually.':'Review the step and turn estimates.');return;}
    const token=++ticks;
    try{
      if(!window.isSecureContext||!window.DeviceMotionEvent)throw Error();
      if(typeof DeviceMotionEvent.requestPermission==='function'&&await DeviceMotionEvent.requestPermission()!=='granted')throw Error();
      if(token!==ticks||!visible()||document.hidden)return;
      pulse=peakCounter();turn=turnIntegrator();rotation=null;recording=true;stepSource='motion';
      el('pSteps').value=0;el('pMotion').textContent='Stop motion';
      for(const id of ['pSteps','pAdd','pAngle','pBearing','pUndo','pKeep'])el(id).disabled=true;
      for(const b of document.querySelectorAll('[data-angle]'))b.disabled=true;
      window.addEventListener('devicemotion',motion);armTimeout();info('Counting. Stop at the next bend or sign.');
    }catch{if(token===ticks){halt();info('Motion unavailable. Enter the count and turn manually.');}}
  };
  el('pSteps').oninput=()=>stepSource='manual';
  for(const b of document.querySelectorAll('[data-angle]'))b.onclick=()=>el('pAngle').value=b.dataset.angle;
  el('pAdd').onclick=()=>{
    const a=d.active,steps=number('pSteps'),angle=a.legs.length?number('pAngle'):number('pBearing');
    if(!a.start)return info('Set a starting point in Plan first.');
    if(!Number.isInteger(steps)||!valid(steps,1,200)||a.legs.length>=24)return info('Use 1–200 steps per leg and up to 24 legs per walk.');
    if(a.legs.length&&(!el('pAngle').value||!Number.isInteger(angle)||Math.abs(angle)>180))return info('Enter a turn from −180 to 180 degrees.');
    a.legs.push({angle,steps,label:el('pLabel').value.trim(),cue:el('pCue').value.trim(),pin:null,source:stepSource});
    resetInput();dirty=true;undo=[];rank=0;render();
  };
  el('pUndo').onclick=()=>{
    const l=d.active.legs.pop();if(!l)return;
    el('pLabel').value=l.label;el('pCue').value=l.cue;el('pSteps').value=l.steps;
    el(d.active.legs.length?'pAngle':'pBearing').value=l.angle;
    stepSource=l.source;pin=false;undo=[];dirty=true;rank=0;render();
  };
  el('pKeep').onclick=()=>{
    if(d.walks.length>=30)return info('Limit of 30 walks per draft.');
    const a=d.active;
    if(!a.legs.length||!options[rank])return;
    d.walks.push({...a,points:options[rank].points});d.active=blank(a.start,a.scale);
    resetInput();dirty=true;undo=[];rank=0;render();info('Selected match saved locally. Export to keep the draft.');
  };
  el('pPin').onclick=()=>{pin=true;info('Tap the observed endpoint on the map.');};
  el('pBack').onclick=()=>{rank--;render();};
  el('pForward').onclick=()=>{rank++;render();};
  el('pDemo').onclick=()=>{
    if(!leaveOK())return;
    sample();d.active.legs=[[8,0,'Hall bend'],[7,-82,'Kitchen'],[7,94,'Table']].map(([steps,angle,label])=>
      ({steps,angle,label,cue:'',source:'synthetic',pin:null}));
    page('Walk');info('The count suggests column 11. The left turn through the doorway moves the bend to column 12.');
  };
  for(const id of ['Setup','Walk','Files'])el('p'+id).onclick=()=>page(id);
  function open(){
    stop();surveying=false;el('classic').hidden=true;el('floorStudio').hidden=false;
    for(const id of ['visitor','staff','plan'])el(id).setAttribute('aria-pressed',String(id==='plan'));
    el('tag').textContent='Floor reference · Unreviewed';
    el('title').textContent='Map a floor';
    el('subtitle').textContent='Convert a picture or paste a reference. Check walls, label places and match walks.';
    if(!d)sample();else render(true);
  }
  for(const id of ['visitor','staff'])el(id).addEventListener('click',()=>{
    halt();el('classic').hidden=false;el('floorStudio').hidden=true;el('pAccess').value='';el('plan').setAttribute('aria-pressed','false');
    map.view.fit();
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)halt();});
  window.addEventListener('pagehide',halt);
  window.addEventListener('resize',()=>{if(visible())view.view.fit();});
  window.addEventListener('message',e=>{
    if(e.source===parent&&e.origin===location.origin&&e.data==='mapper:pause')halt();
  });
  const initial=document.getElementById('local-floor');
  if(initial || location.hash==='#survey-floor')open();
  if(initial)loadReference(initial.textContent);
  return {open,pause(){halt();el('pAccess').value=''},current:()=>({d,url:overlay})};
}
const floorTools=floorStudio();
