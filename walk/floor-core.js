// Plan coordinates are integer cell centres, x right and y down. No diagonals.
const floorAxes = [[1,0],[0,1],[-1,0],[0,-1]];
const passable = (grid,x,y) => ['.','+'].includes(grid[y]?.[x]);
// Compare the whole sequence on every new leg. A later turn can move an earlier bend.
function matchWalk(grid,start,scale,segments) {
  if(!start || !passable(grid,...start) || !(scale>0)) return [];
  let paths=[{points:[start],score:0}];
  for(const leg of segments){
    const candidates=[];
    const expected=leg.steps*scale;
    const tolerance=Math.max(1.05,expected*.28);
    for(const path of paths){
      const [x,y]=path.points.at(-1);
      const heading=path.heading===undefined?leg.angle:path.heading*90+leg.angle;
      for(const [h,[dx,dy]] of floorAxes.entries()){
        const error=Math.abs(((heading-h*90+540)%360)-180);
        if(error>60) continue;
        for(let distance=1; distance<=expected+tolerance; distance++){
          const point=[x+dx*distance,y+dy*distance];
          if(!passable(grid,...point)) break;
          if(Math.abs(distance-expected)>tolerance || (leg.pin && !sameCell(leg.pin,point))) continue;
          const score=path.score+((distance-expected)/tolerance)**2+(error/40)**2;
          candidates.push({points:[...path.points,point],score,heading:h});
        }
      }
    }
    // Preserve more than one history at a cell, so an ambiguous approach stays visible.
    const counts=new Map();
    paths=[];
    for(const p of candidates.sort((a,b)=>a.score-b.score)){
      const k=p.points.at(-1).join(',')+':'+p.heading;
      const n=counts.get(k)||0;
      if(n===2) continue;
      counts.set(k,n+1);
      paths.push(p);
      if(paths.length>=96) break;
    }
    if(!paths.length) break;
  }
  return paths;
}
const sameCell=(a,b)=>a[0]===b[0] && a[1]===b[1];
function traceCells(points) {
  const cells=[points[0]];
  for(let i=1;i<points.length;i++){
    let [x,y]=points[i-1];
    const [ex,ey]=points[i], dx=Math.sign(ex-x), dy=Math.sign(ey-y);
    if(dx && dy) throw Error('Diagonal leg');
    while(x!==ex || y!==ey) { x+=dx; y+=dy; cells.push([x,y]); }
  }
  return cells;
}

function checkFloor(d){
  const require=ok=>{if(!ok) throw Error('Invalid floor draft');};
  const text=(s,n)=>typeof s==='string' && s.length<=n;
  require(d.format==='nina.floor/1' && d.state==='unreviewed' && text(d.name,70) &&
    (d.metres===null || (Number.isFinite(d.metres) && d.metres>=.05 && d.metres<=2)) &&
    ['picture','sample','reference'].includes(d.source) && Array.isArray(d.grid) &&
    d.grid.length>=4 && d.grid.length<=80 && d.grid[0].length>=8 && d.grid[0].length<=64 &&
    d.grid.every(r=>typeof r==='string' && r.length===d.grid[0].length && !/[^#.+?]/.test(r)));
  for(const k of ['site','building','floor','up'])require(text(d[k]??'',k==='up'?100:50));
  const validPoint=p=>Array.isArray(p) && p.length===2 && p.every(Number.isInteger) && passable(d.grid,...p);
  const validScale=s=>Number.isFinite(s) && s>=.1 && s<=12;
  require(Array.isArray(d.labels) && d.labels.length<=60 &&
    d.labels.every(l=>validPoint(l.point) && text(l.label,50) && text(l.cue,100)));
  require(Array.isArray(d.walks) && d.walks.length<=30);
  function check(w,saved){
    require(validScale(w.scale) && Array.isArray(w.legs) && w.legs.length<=24 &&
      (validPoint(w.start) || (!saved && !w.legs.length && w.start===null)));
    for(const [i,l] of w.legs.entries()){
      require(Number.isInteger(l.steps) && l.steps>=1 && l.steps<=200 &&
        Number.isInteger(l.angle) && (i?Math.abs(l.angle)<=180:[0,90,180,270].includes(l.angle)) &&
        ['motion','manual','synthetic'].includes(l.source) && text(l.label,50) && text(l.cue,100) &&
        (l.pin===null || validPoint(l.pin)));
    }
    if(saved){
      require(w.legs.length && Array.isArray(w.points) && w.points.length===w.legs.length+1 && w.points.every(validPoint));
      const constrained=w.legs.map((l,i)=>({...l,pin:w.points[i+1]}));
      require(w.legs.every((l,i)=>!l.pin || sameCell(l.pin,w.points[i+1])) &&
        sameCell(w.start,w.points[0]) && matchWalk(d.grid,w.start,w.scale,constrained).length);
    }
  }
  check(d.active,false);
  for(const w of d.walks) check(w,true);
  return d;
}
