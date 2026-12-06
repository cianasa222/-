import {installFramePanel} from '../../tools/frame-panel.mjs';
const buildId='scripted-canvas-demo-413',canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d');
const plan=await fetch('./plan.json').then(r=>{if(!r.ok)throw Error('plan unavailable');return r.json();});
const state={buildId,scene:'track',qualityTier:'highest',qualityPreset:'demo-full',renderScale:1};
const panel=installFramePanel({plan,canvas,mount:document.querySelector('#capture'),readFrameState:()=>state,captureKind:'browser-smoke'});
function draw(t){
 const time=t*.001,w=canvas.width,h=canvas.height;
 ctx.fillStyle='#10233e';ctx.fillRect(0,0,w,h);
 const sky=ctx.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#436ec0');sky.addColorStop(.62,'#ffb694');sky.addColorStop(1,'#1f3a54');
 ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
 for(let i=0;i<3;i++){
  ctx.fillStyle=['#657b9a','#435e7d','#273f58'][i];ctx.beginPath();ctx.moveTo(0,h);
  for(let x=0;x<=w;x+=8)ctx.lineTo(x,210+i*30+32*Math.sin(x*.016+i)+6*Math.sin(x*.064+i));
  ctx.lineTo(w,h);ctx.fill();
 }
 ctx.fillStyle='#214861';ctx.fillRect(0,303,w,97);ctx.strokeStyle='#8bcfd2';
 for(let i=0;i<22;i++){
  const x=(i*41+time*23)%w,y=320+(i*13)%74;
  ctx.globalAlpha=.35+.27*Math.sin(time+i);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+14+i%8,y);ctx.stroke();
 }
 ctx.globalAlpha=1;ctx.fillStyle='#ffcf94';ctx.beginPath();
 ctx.arc(320+170*Math.sin(time),292,14,0,Math.PI*2);ctx.fill();
 // Call only after a real iteration of the existing render loop; no second rAF sampler.
 panel.frame(t);requestAnimationFrame(draw);
}
requestAnimationFrame(draw);

