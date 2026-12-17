// One site project holds independent place.File building drafts. Floor numbers are
// display labels, never array indexes. Appending floors keeps link endpoints stable.
function siteCatalog(E){
  function name(text){
    if(typeof text!=='string'||!text.trim()||text.length>80)throw Error('Use a name of 1–80 characters.');
    return text.trim();
  }
  function numbers(text){
    const match=/^(-?\d{1,4})(?:\s*:\s*(-?\d{1,4}))?$/.exec(text.trim());
    if(!match)throw Error('Enter a floor number or a range such as -2:3.');
    const first=Number(match[1]),last=Number(match[2]??first);
    if(last<first||last-first>=64)throw Error('Use an ascending range of up to 64 floors.');
    return Array.from({length:last-first+1},(_,i)=>first+i);
  }
  const building=m=>m.zones.find(z=>z.class==='building');
  function addFloors(m,text){
    const range=numbers(text);
    const used=new Set(m.editor.floors.map(f=>f.number));
    if(range.some(n=>used.has(n)))throw Error('A floor in that range already exists in this building.');
    if(range.length+m.levels.length>64)throw Error('A building can have up to 64 floors.');
    for(const n of range){
      const i=E.addLevel(m,'Floor '+n,1,1,false);
      Object.assign(m.editor.floors[i],{number:n,pending:true});
    }
  }
  function check(m,site){
    const b=building(m),parent=b&&E.zone(m,b.part_of);
    if(m.zones.filter(z=>z.class==='building').length!==1||parent?.class!=='site'||parent.name!==site||
       m.levels.some(l=>E.zone(m,l.storey)?.part_of!==b.id))throw Error('Invalid building hierarchy.');
    const floors=m.editor.floors;
    if(floors.some(f=>!Number.isInteger(f.number)||Math.abs(f.number)>9999||typeof f.pending!=='boolean')||
       new Set(floors.map(f=>f.number)).size!==floors.length)throw Error('Check the floor numbers.');
    name(b.name);
    return m;
  }
  class Site{
    constructor(title){this.name=name(title);this.buildings=[]}
    add(map){
      check(map,this.name);
      const key=m=>building(m).name.trim().toLowerCase();
      if(this.buildings.some(h=>key(h.map)===key(map)))throw Error('This building already exists at the site.');
      return this.buildings.push(new E.History(map))-1;
    }
    create(title,range){
      const m=E.fresh(name(title));
      E.setSite(m,this.name);
      addFloors(m,range);
      return this.add(m);
    }
    file(){return {format:'nina.site/1',name:this.name,buildings:this.buildings.map(h=>check(E.validate(h.map),this.name))}}
    static read(file){
      if(file.format!=='nina.site/1'||!Array.isArray(file.buildings))throw Error('Choose a Nina site file.');
      const site=new Site(file.name);
      for(const m of file.buildings)site.add(E.read(m));
      return site;
    }
  }
  return {Site,numbers,building,addFloors};
}
if(typeof module!=='undefined'&&module.exports)module.exports=siteCatalog;
