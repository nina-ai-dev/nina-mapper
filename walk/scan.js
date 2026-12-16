// Floor scans use the source as measurements only. x,y are in the upright
// plan, before trimming. dir counts quarter turns clockwise from the photo.
function scanGrid(image,dir,crop,pitch,ink=22){
  const W=image.width,H=image.height;
  const [left,top,right,bottom]=crop;
  const cols=Math.ceil((right-left)/pitch),rows=Math.ceil((bottom-top)/pitch);
  if(cols<8 || rows<4 || cols>64 || rows>80 || pitch<3) throw Error('Try a different cell size or crop. Use 8–64 columns and 4–80 rows.');
  const sample=(x,y)=>{
    const i= Math.floor(x)+left,j=Math.floor(y)+top;
    const k=4*[j*W+i,(H-1-i)*W+j,(H-1-j)*W+W-1-i,i*W+W-1-j][dir];
    return (image.data[k]+2*image.data[k+1]+image.data[k+2])*.25;
  };
  // Look for long, dark strokes in two orientations. A line may drift
  // by a few percent on a phone photo. Ignore isolated text and numbers.
  const grid=Array.from({length:rows},()=>Array(cols).fill('.'));
  const cutoff=85+ink*2;
  for(const vertical of [true,false]){
    const width=vertical?bottom-top:right-left, height=vertical?right-left:bottom-top;
    const threshold=Math.max(8,Math.round(pitch*1.65));
    for(const slope of [-.04,-.02,0,.02,.04]){
      for(let a=-Math.ceil(width*.05);a<height+width*.05;a++){
        let first=-1,last=-1,count=0;
        for(let b=0;b<=width+3;b++){
          const v=Math.floor(a+slope*b);
          const dark=b<width && v>0 && v<height-1 && (vertical?sample(v,b):sample(b,v))<cutoff;
          if(dark){
            if(first<0) first=b;
            count++;last=b;
          }else if(first>=0 && b-last>=3){
            if(last-first+1>=threshold && count>=(last-first+1)*.68){
              for(let k=first;k<=last;k++){
                const ii=Math.floor(k/pitch),jj=Math.floor((a+slope*k)/pitch);
                if(vertical) grid[ii][jj]='#'; else grid[jj][ii]='#';
              }
            }
            first=-1;count=0;
          }
        }
      }
    }
  }
  return grid.map(r=>r.join(''));
}

// Retain small walls attached to the structure, suppress isolated lettering.
function suppressSpecks(grid){
  const cells=grid.map(r=>[...r]), seen=new Set();
  for(let y=0;y<cells.length;y++)for(let x=0;x<cells[y].length;x++){
    if(cells[y][x]!=='#' || seen.has(x+','+y))continue;
    const queue=[[x,y]];
    seen.add(x+','+y);
    for(const [a,b] of queue)for(const [dx,dy] of floorAxes){
      const p=[a+dx,b+dy];
      if(cells[p[1]]?.[p[0]]!=='#'||seen.has(p.join()))continue;
      queue.push(p);seen.add(p.join());
    }
    if(queue.length<8) for(const [a,b] of queue)cells[b][a]='.';
  }
  return cells.map(r=>r.join(''));
}
function toWorldMap(floor){
  const {grid,labels}=floor;
  const cells=grid.map((row,y)=>[...row].map((c,x)=>{
    if(c==='?')return null;
    if(c==='#'){
      const vertical=[grid[y-1]?.[x],grid[y+1]?.[x]].every(v=>v==='#'||v==='+');
      return {t:'wall',ch:vertical?'|':'-'};
    }
    return c==='+'?{t:'door',ch:'+'}:{t:'floor',ch:'.'};
  }));
  const entities=labels.map((l,i)=>({name:l.label,pos:l.point,id:'label'+i,kind:'place',ch:String(i+1)}));
  const pos=floor.active.start;
  const agent=pos?{pos,ch:'@',name:'Start'}:null;
  return {world:'mapper',level:floor.name,cols:grid[0].length,rows:grid.length,cells,entities,agent,
    state:'unreviewed',metres_per_cell:floor.metres,tileset:{index:[]},
    site:floor.site||'',building:floor.building||'',floor:floor.floor||'',up:floor.up||''};
}

function asciiMap(floor){
  const world=toWorldMap(floor);
  const rows=world.cells.map(row=>row.map(c=>c?.ch||' '));
  if(world.agent){const [x,y]=world.agent.pos;rows[y][x]='@';}
  return rows.map(r=>r.join('')).join('\n')+'\n';
}
