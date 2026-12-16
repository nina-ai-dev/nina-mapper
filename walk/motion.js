// Screen up, phone top pointing forward. Map turns increase clockwise.
function turnIntegrator(){
  let last,angle=0,samples=0,gap=false;
  return (time,rate)=>{
    if(!Number.isFinite(rate) || !Number.isFinite(time)) {gap=true;return null;}
    if(last!==undefined){
      const dt=time-last;
      if(dt<=0 || dt>300) gap=true;
      else { angle-=rate*dt/1000; samples++; }
    }
    last=time;
    return gap || samples<4 ? null : Math.round(((angle%360+540)%360)-180);
  };
}

// DeviceMotionProvider. A native bridge can expose the same start(sample), stop() interface.
function browserMotion(){
  let epoch=0,handler;
  function stop(){
    epoch++;
    if(handler)window.removeEventListener('devicemotion',handler);
    handler=null;
  }
  async function start(sample){
    stop();
    const id=epoch;
    if(!window.isSecureContext||!window.DeviceMotionEvent)throw Error('Motion unavailable');
    if(typeof DeviceMotionEvent.requestPermission==='function' && await DeviceMotionEvent.requestPermission()!=='granted')throw Error('Permission denied');
    if(id!==epoch||document.hidden)return false;
    handler=e=>{
      const a=e.accelerationIncludingGravity;
      if(a&&[a.x,a.y,a.z].every(Number.isFinite))
        sample({timestamp:e.timeStamp,acceleration:[a.x,a.y,a.z],rotationRate:e.rotationRate?.alpha});
    };
    window.addEventListener('devicemotion',handler);
    return true;
  }
  return {start,stop};
}
