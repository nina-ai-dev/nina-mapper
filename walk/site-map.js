// Web Mercator in 256 px XYZ tiles. Only the visible area requests tiles.
// The overlay has no external script dependencies or cached copies of maps.
const SiteMap=(()=>{
  const project=({lat,lon},z)=>{
    const span=256*2**z;
    return [(lon/360+.5)*span,(.5-Math.asinh(Math.tan(lat*Math.PI/180))/(2*Math.PI))*span];
  };
  const unproject=([x,y],z)=>{
    const span=256*2**z;
    return {lat:Math.atan(Math.sinh(Math.PI*(1-2*Math.max(0,Math.min(1,y/span)))))*180/Math.PI,
            lon:((x/span*360%360)+360)%360-180};
  };
  const searches=new Map();
  async function search(query,signal){
    const pair=/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/.exec(query);
    if(pair)return [{address:query,lat:+pair[1],lon:+pair[2]}];
    if(searches.has(query))return searches.get(query);
    const url=new URL('https://photon.komoot.io/api/');
    url.search=new URLSearchParams({q:query,limit:5});
    const response=await fetch(url,{credentials:'omit',signal,referrerPolicy:'no-referrer'});
    if(!response.ok)throw Error('Search unavailable');
    const data=await response.json(),hits=[];
    for(const f of data.features){
      if(f.geometry?.type!=='Point')continue;
      const [lon,lat]=f.geometry.coordinates,p=f.properties;
      if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85.05112878||Math.abs(lon)>180)continue;
      const address=[...new Set([p.name,[p.street,p.housenumber].filter(Boolean).join(' '),p.city||p.district,p.state,p.country].filter(Boolean))].join(', ');
      if(address)hits.push({address:address.slice(0,320),lat,lon,extent:p.extent});
    }
    if(searches.size>=30)searches.delete(searches.keys().next().value);
    searches.set(query,hits);return hits;
  }
  function mount(root,site,{name,open,changed,selected=-1}){
    root.innerHTML=`<form class="smLine" id="smSearch">
      <input id="smAddress" type="search" aria-label="Site address" autocomplete="off" placeholder="Street address, city or coordinates" maxlength="320" required>
      <button id="smFind" class="edAccent">Find</button>
    </form>
    <div id="smResults"></div>
    <a id="smSource" hidden href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">Photon · © OpenStreetMap contributors</a>
    <div id="smMessage" role="status"></div>
    <div id="smFrame" hidden>
      <div id="smSurface" tabindex="0" aria-label="Site map. Drag to pan, use plus or minus to zoom.">
        <div id="smTiles"></div><div id="smPins"></div>
      </div>
      <div class="smZoom">
        <button id="smIn" aria-label="Zoom site map in">+</button>
        <button id="smOut" aria-label="Zoom site map out">−</button>
        <button id="smHome" aria-label="Return to site address" title="Return to address">⌂</button>
      </div>
      <div id="smWarning" hidden></div>
      <a class="smCredit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
    </div>
    <div id="smControls" class="smLine">
      <select aria-label="Building" id="smBuilding"></select>
      <button id="smPlace"></button>
      <button id="smRemove" aria-label="Remove building marker" title="Remove marker">×</button>
      <button id="smOpen" class="primary">Floors ›</button>
    </div>
    <div id="smHint" role="status"></div>`;
    const get=id=>root.querySelector('#sm'+id);
    const address=get('Address'),frame=get('Frame'),surface=get('Surface'),pins=get('Pins'),tiles=get('Tiles');
    const select=get('Building'),message=get('Message'),hint=get('Hint'),results=get('Results');
    const web=['http:','https:'].includes(location.protocol);
    let geo=site.geography,active=Math.max(0,selected),placing=selected>=0&&!!geo;
    let job=null,drag=null,delay,dead=false;
    const tileCache=new Map();
    function fitAddress(extent){
      geo.center={...geo.anchor};geo.zoom=17;
      if(!Array.isArray(extent)||extent.length!==4||!extent.every(Number.isFinite))return;
      const [west,north,east,south]=extent;
      if(Math.max(Math.abs(north),Math.abs(south))>85||west>east||south>north)return;
      // Leave space around the geocoder's footprint, even on a narrow phone.
      for(let z=17;z>=14;z--){
        const [cx,cy]=project(geo.center,z);
        const [x0,y0]=project({lat:north,lon:west},z),[x1,y1]=project({lat:south,lon:east},z);
        geo.zoom=z;
        if(Math.max(cx-x0,x1-cx)<surface.clientWidth*.44&&Math.max(cy-y0,y1-cy)<surface.clientHeight*.42)break;
      }
    }
    const update=()=>{
      if(!geo)return;
      const has=site.buildings.length>0;
      select.value=String(active);
      get('Place').hidden=!has;
      get('Remove').hidden=!has||!site.marker(active)||placing;
      get('Place').textContent=placing?'Cancel':has&&site.marker(active)?'Move':'Place pin';
      get('Place').setAttribute('aria-pressed',String(placing));
      get('Open').disabled=placing;
      surface.classList.toggle('placing',placing);
      hint.textContent=!has?'Add a building to place its marker.':placing?'Tap the map to place '+name(active)+'.':
        site.marker(active)?'Tap a pin or choose Floors to enter a building.':'Select Place pin, then tap the building on the map.';
    };
    function redraw(fetchTiles=true){
      if(!geo||dead||!surface.clientWidth||!surface.clientHeight)return;
      const w=surface.clientWidth,h=surface.clientHeight,z=geo.zoom,n=2**z;
      const [cx,cy]=project(geo.center,z),left=Math.round(cx-w/2),top=Math.round(cy-h/2);
      const visible=new Set();
      if(web)for(let y=Math.max(0,Math.floor(top/256));y<=Math.min(n-1,Math.floor((top+h-1)/256));y++){
        for(let x=Math.floor(left/256);x<=Math.floor((left+w-1)/256);x++){
          const key=`${z}/${x}/${y}`;
          visible.add(key);
          let img=tileCache.get(key);
          if(!img&&fetchTiles){
            img=new Image(256,256);img.alt='';img.draggable=false;
            img.referrerPolicy='origin';
            img.onerror=()=>{if(img.isConnected){get('Warning').textContent='Some tiles unavailable';get('Warning').hidden=false}};
            img.src=`https://tile.openstreetmap.org/${z}/${(x%n+n)%n}/${y}.png`;
            tileCache.set(key,img);tiles.append(img);
          }
          if(img)img.style.transform=`translate(${x*256-left}px,${y*256-top}px)`;
        }
      }
      for(const [key,img] of tileCache)if(!visible.has(key)){img.remove();tileCache.delete(key)}
      pins.replaceChildren();
      function pin(p,i){
        const [px,py]=project(p,z);
        const x=px-left-Math.round((px-cx)/(256*n))*256*n,y=py-top;
        if(x<0||x>w||y<0||y>h)return;
        const el=document.createElement(i<0?'span':'button');
        el.style.left=x+'px';el.style.top=y+'px';
        if(i<0){
          el.className='smAnchor';el.title=geo.address;
        }else{
          el.className='smMarker'+(i===active?' active':'')+(y<45?' below':'');
          const label=document.createElement('span');label.textContent=name(i);el.append(label);
          el.title='Open '+name(i);
          el.setAttribute('aria-label','Open '+name(i));
          el.onclick=()=>open(i);
        }
        pins.append(el);
      }
      pin(geo.anchor,-1);
      site.buildings.forEach((_,i)=>{const p=site.marker(i);if(p)pin(p,i)});
      get('In').disabled=z===19;get('Out').disabled=z===2;
    }
    function display(extent){
      select.replaceChildren(...site.buildings.map((_,i)=>new Option(name(i),i)));
      get('Controls').hidden=!site.buildings.length;
      frame.hidden=!geo;
      if(!geo){
        get('Place').hidden=get('Remove').hidden=true;
        message.textContent='Search a public address with Photon, or enter latitude, longitude. Map tiles by OpenStreetMap.';
        return;
      }
      message.textContent='';
      if(extent)fitAddress(extent);
      address.value=geo.address;
      if(!web){get('Warning').hidden=false;get('Warning').textContent='Open the hosted card to see street tiles.'}
      update();redraw();
    }
    function locate(hit){
      if(dead)return;
      try{site.locate(hit.address,hit)}catch(err){message.textContent=err.message;return}
      geo=site.geography;results.replaceChildren();get('Source').hidden=true;placing=false;changed();display(hit.extent);
    }
    get('Search').onsubmit=async e=>{
      e.preventDefault();
      const q=address.value.trim();
      if(!q||job)return;
      get('Source').hidden=true;
      results.replaceChildren();message.textContent='Finding address…';get('Find').disabled=true;
      job=new AbortController();
      const timer=setTimeout(()=>job?.abort(),10000);
      try{
        const hits=await search(q,job.signal);
        if(dead||job.signal.aborted)return;
        if(!hits.length){message.textContent='No match. Include a city or enter latitude, longitude.';return}
        if(hits.length===1)return locate(hits[0]);
        get('Source').hidden=false;message.textContent='Select the site location.';
        for(const hit of hits){
          const button=document.createElement('button');
          button.textContent=hit.address;button.onclick=()=>locate(hit);results.append(button);
        }
      }catch{message.textContent='Address search unavailable. Enter latitude, longitude or retry.'}
      finally{clearTimeout(timer);job=null;get('Find').disabled=false}
    };
    address.oninput=()=>{job?.abort();results.replaceChildren();get('Source').hidden=true};
    select.onchange=()=>{
      active=Number(select.value);placing=false;
      if(!geo)return;
      const p=site.marker(active);
      if(p)geo.center={lat:p.lat,lon:p.lon};
      update();redraw();
    };
    get('Open').onclick=()=>open(active);
    get('Place').onclick=()=>{placing=!placing;update()};
    get('Remove').onclick=()=>{
      if(confirm('Remove the marker for '+name(active)+'? The building and floors will stay.')){
        site.place(active,null);changed();update();redraw();
      }
    };
    get('Home').onclick=()=>{
      fitAddress();
      redraw();
    };
    const zoom=d=>{
      geo.zoom=Math.max(2,Math.min(19,geo.zoom+d));redraw();
    };
    get('In').onclick=()=>zoom(1);get('Out').onclick=()=>zoom(-1);
    surface.onkeydown=e=>{
      if(e.key==='+'||e.key==='=')zoom(1);
      if(e.key==='-')zoom(-1);
      if(e.key==='Escape'){placing=false;update()}
    };
    surface.onpointerdown=e=>{
      if(drag||e.button!==0||e.target.closest('button'))return;
      surface.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,center:project(geo.center,geo.zoom),moved:false};
    };
    surface.onpointermove=e=>{
      if(e.pointerId!==drag?.id)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(!drag.moved&&Math.hypot(dx,dy)<5)return;
      drag.moved=true;
      geo.center=unproject([drag.center[0]-dx,drag.center[1]-dy],geo.zoom);
      redraw(false);clearTimeout(delay);delay=setTimeout(redraw,180);
    };
    surface.onpointerup=e=>{
      if(e.pointerId!==drag?.id)return;
      if(!drag.moved&&placing){
        const r=surface.getBoundingClientRect();
        const p=unproject([drag.center[0]+e.clientX-r.left-r.width/2,drag.center[1]+e.clientY-r.top-r.height/2],geo.zoom);
        site.place(active,p);placing=false;changed();update();
      }
      drag=null;clearTimeout(delay);redraw();
    };
    surface.onpointercancel=()=>{drag=null;redraw()};
    const resize=new ResizeObserver(()=>redraw());
    resize.observe(surface);display();
    return ()=>{dead=true;job?.abort();clearTimeout(delay);resize.disconnect()};
  }
  return {mount,project,unproject};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=SiteMap;
