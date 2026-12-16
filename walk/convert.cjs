// Use the same plain JS compiler as the web card. Only load trusted repo scripts.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const core=vm.runInNewContext(['motion.js','floor-core.js','scan.js','reference.js']
  .map(f=>fs.readFileSync(path.join(__dirname,f),'utf8')).join('\n')+
  '\n;({compileReference,checkFloor,toWorldMap,asciiMap,matchWalk,scanGrid,suppressSpecks,turnIntegrator})');
module.exports=core;
if(require.main===module){
  try{
    const [input,output]=process.argv.slice(2).filter(s=>s!=='--preview');
    if(!input)throw Error('Usage: node walk/convert.cjs plan.json [output-directory]');
    const r=JSON.parse(fs.readFileSync(input,'utf8'));
    const d=r.format==='nina.plan/1'?core.compileReference(r):core.checkFloor(r);
    const world=core.toWorldMap(d);
    if(!world.agent&&!process.argv.includes('--preview'))throw Error('Choose a start before exporting a MiniHack map.');
    if(output){
      fs.mkdirSync(output,{recursive:true});
      const write=(name,value)=>fs.writeFileSync(path.join(output,name),value);
      write('floor.json',JSON.stringify(d,null,2)+'\n');
      if(world.agent)write('world.json',JSON.stringify(world)+'\n');
      else console.warn('Preview only. Choose a start to export world.json.');
      write('map.txt',core.asciiMap(d));
      if(process.argv.includes('--preview')){
        const html=fs.readFileSync(path.join(__dirname,'../web/mapper.html'),'utf8');
        const safe=JSON.stringify(d).replace(/</g,'\\u003c');
        write('preview.html',html.replace('<main>',()=>'<main><script type="application/json" id="local-floor">'+safe+'</script>'));
      }
    }
    console.log(d.name,world.cols+'x'+world.rows,d.metres?d.metres+' m/cell':'unscaled',d.state);
    console.log(core.asciiMap(d));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
