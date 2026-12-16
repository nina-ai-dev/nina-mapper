// Compact exchange format for hand entry or LLM transcription.
// Boxes include their wall centres. Adjacent boxes share a boundary.
function compileReference(r){
  const check=(v,msg)=>{if(!v)throw Error(msg);};
  const text=(s,n)=>typeof s==='string' && s.length<=n && !!s.trim();
  check(r?.format==='nina.plan/1' && r.state==='unreviewed','Expected an unreviewed nina.plan/1 reference.');
  check(Number.isInteger(r.cols)&&r.cols>=8&&r.cols<=64&&Number.isInteger(r.rows)&&r.rows>=4&&r.rows<=80,'Grid limits are 8–64 columns, 4–80 rows.');
  check(Number.isFinite(r.metres)&&r.metres>=.05&&r.metres<=2,'Give metres per cell, from 0.05 to 2.');
  check(Array.isArray(r.spaces)&&r.spaces.length>=1&&r.spaces.length<=60&&Array.isArray(r.openings)&&r.openings.length<=100,'Check spaces and openings.');
  const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isInteger)&&p[0]>=0&&p[0]<r.cols&&p[1]>=0&&p[1]<r.rows;
  const g=Array.from({length:r.rows},()=>Array(r.cols).fill('?')),labels=[];
  for(const [i,s] of r.spaces.entries()){
    check(Array.isArray(s.box)&&s.box.length===4&&text(s.label,50)&&typeof s.cue==='string'&&s.cue.length<=100,'Check box, label and cue of space '+(i+1));
    const [x,y,X,Y]=s.box;
    check(point([x,y])&&point([X,Y])&&X-x>=2&&Y-y>=2,'Invalid bounds for '+s.label);
    for(let b=y;b<=Y;b++)for(let a=x;a<=X;a++){
      const wall=b===y||b===Y||a===x||a===X;
      check(g[b][a]==='?'||(wall&&g[b][a]==='#'),'Conflicting boxes at '+s.label+' ['+a+','+b+']');
      g[b][a]=wall?'#':'.';
    }
    const p=s.point??[Math.floor((x+X)/2),Math.floor((y+Y)/2)];
    check(point(p)&&p[0]>x&&p[0]<X&&p[1]>y&&p[1]<Y,'Label outside '+s.label);
    labels.push({label:s.label,point:p,cue:s.cue});
  }
  for(const [i,o] of r.openings.entries()){
    const msg='Opening '+(i+1)+' must lie on a shared wall with floor on both sides.';
    check(Array.isArray(o)&&o.length===4,msg);
    const [x,y,X,Y]=o;
    check(point([x,y])&&point([X,Y])&&x<=X&&y<=Y&&(x===X||y===Y),msg);
    for(let b=y;b<=Y;b++)for(let a=x;a<=X;a++){
      check(g[b][a]==='#'&&((g[b][a-1]==='.'&&g[b][a+1]==='.')||
        (g[b-1]?.[a]==='.'&&g[b+1]?.[a]==='.')),msg);
      g[b][a]='+';
    }
  }
  check(point(r.start)&&g[r.start[1]][r.start[0]]==='.', 'Place start inside a room.');
  check(text(r.name,70)&&text(r.up,100),'Give a name and a reference for up.');
  const context={};
  for(const k of ['site','building','floor']){
    check(typeof r[k]==='string'&&r[k].length<=50,'Check '+k);context[k]=r[k];
  }
  return checkFloor({format:'nina.floor/1',state:'unreviewed',source:'reference',...context,up:r.up,
    name:r.name,metres:r.metres,grid:g.map(row=>row.join('')),labels,walks:[],
    active:{start:r.start,scale:Math.min(12,Math.round(.7/r.metres*1000)/1000),legs:[]}});
}
