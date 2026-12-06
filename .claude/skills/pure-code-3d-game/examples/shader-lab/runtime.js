function main(config, fragment) {
  const c=document.querySelector('canvas'), out=document.querySelector('output');
  const gl=c.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true});
  if(!gl) throw Error('WebGL2 unavailable');
  const vert='#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}';
  function compile(type,source){
    const sh=gl.createShader(type); gl.shaderSource(sh,source); gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  const pr=gl.createProgram();
  const stages=[compile(gl.VERTEX_SHADER,vert),compile(gl.FRAGMENT_SHADER,fragment)];
  for(const sh of stages)gl.attachShader(pr,sh);
  gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pr));
  for(const sh of stages)gl.deleteShader(sh);
  gl.useProgram(pr);
  const uniforms={amplitude:'uAmplitude',wavelength:'uWavelength',roughness:'uRoughness',exposure:'uExposure',ior:'uIor',seed:'uSeed',time:'uTime',resolution:'uResolution',material:'uMaterial'};
  const loc=Object.fromEntries(Object.entries(uniforms).map(([key,name])=>{
    const l=gl.getUniformLocation(pr,name);if(l===null)throw Error('inactive uniform '+name);return [key,l];
  }));
  const presets=Object.keys(config), indices={ice:0,snow:1,water:2};
  let material=presets[0],time=0,animating=false,lastStart=0;
  function draw(name,seconds,override={},size=null){
    if(!Object.hasOwn(config,name)||!Number.isFinite(seconds)||seconds<0||seconds>86400)throw Error('invalid replay frame');
    if(gl.isContextLost())throw Error('WebGL context lost');
    const v={...config[name],...override,time:seconds};
    const w=size?.[0]??Math.min(960,Math.max(240,Math.round(c.clientWidth*(devicePixelRatio||1))));
    const h=size?.[1]??Math.round(w*.58);
    if(c.width!==w||c.height!==h){ c.width=w; c.height=h; }
    gl.viewport(0,0,w,h);gl.uniform2f(loc.resolution,w,h);gl.uniform1i(loc.material,indices[name]);
    for(const k of Object.keys(v))gl.uniform1f(loc[k],v[k]);
    gl.drawArrays(gl.TRIANGLES,0,3);
    const err=gl.getError();if(err!==gl.NO_ERROR)throw Error('WebGL error '+err);
    return {expected:v,w,h};
  }
  function pixels(w,h){
    const result=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,result);
    if(gl.getError()!==gl.NO_ERROR)throw Error('pixel readback failed');
    return result;
  }
  const changed=(a,b)=>{let n=0,sum=0;for(let i=0;i<a.length;i+=4){let d=0;for(let k=0;k<3;k++)d+=Math.abs(a[i+k]-b[i+k]);n+=Number(d>0);sum+=d;}return {changedPixels:n,rgbMAE:sum/(a.length*.75)};};
  function inspect(name,seconds){
    const {expected,w,h}=draw(name,seconds,{},[256,144]);
    const bound=Object.fromEntries(Object.keys(expected).map(k=>[k,gl.getUniform(pr,loc[k])]));
    const resolution=Array.from(gl.getUniform(pr,loc.resolution));
    const mat=gl.getUniform(pr,loc.material), ext=gl.getExtension('WEBGL_debug_renderer_info');
    const a=pixels(w,h), variances={};
    for(const k of Object.keys(expected)){
      if(bound[k]!==Math.fround(expected[k])) throw Error('uniform mismatch '+k);
      const x=expected[k];const bounds={amplitude:[.001,1],wavelength:[.03,6],roughness:[.04,1],exposure:[.1,4],ior:[1.001,2.5],seed:[0,6.29],time:[0,86400]};
      const [lo,hi]=bounds[k], delta={amplitude:.012,wavelength:.12,roughness:.22,exposure:.23,ior:.21,seed:.37,time:.67}[k];
      const probe=x+delta<=hi?x+delta:Math.max(lo,x-delta);
      if(k==='time')draw(name,probe,{},[w,h]); else draw(name,seconds,{[k]:probe},[w,h]);
      variances[k]=changed(a,pixels(w,h));
    }
    draw(name,seconds,{},[w,h]);
    const deterministic=changed(a,pixels(w,h)).changedPixels===0;
    const active=Object.values(variances).every(x=>x.changedPixels>0);
    const ok=active&&deterministic&&mat===indices[name]&&resolution[0]===w&&resolution[1]===h;
    return {material:name,seconds,bound,expected,variances,deterministic,resolution,ok,renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null};
  }
  function show(){draw(material,time);out.textContent=material+' · '+time.toFixed(2)+' s';}
  function frame(t){if(!animating)return;time=((t-lastStart)/1000)%120;show();requestAnimationFrame(frame);}
  for(const name of presets){
    const button=document.createElement('button');button.textContent=name;
    button.onclick=()=>{material=name;show();};document.querySelector('nav').append(button);
  }
  document.querySelector('#play').onclick=e=>{
    animating=!animating;e.target.textContent=animating?'暂停':'播放';
    if(animating){lastStart=performance.now()-1000*time;requestAnimationFrame(frame);}
  };
  window.addEventListener('resize',()=>{if(!animating)show();});
  const qa=new URLSearchParams(location.search).has('qa');
  if(qa){
    const evidence=presets.map(n=>inspect(n,1.25));
    document.querySelector('pre').textContent=JSON.stringify(evidence);
    document.body.dataset.qa=evidence.every(e=>e.ok)?'SHADER_SAMPLE_PASS':'SHADER_SAMPLE_FAIL';
  }
  show();
}

