const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d');
const game={phase:'play',player:{x:0},gate:{open:false},lighting:'day',blocked:0};
function act(type){
 if(type==='right'){
  if(game.player.x===1&&!game.gate.open)game.blocked++;
  else game.player.x=Math.min(4,game.player.x+1);
 }
 if(type==='gate'&&game.player.x===1)game.gate.open=true;
 if(type==='light')game.lighting=game.lighting==='day'?'dusk':'day';
 draw();
}
function draw(){
 const {width:w,height:h}=canvas, dusk=game.lighting==='dusk';
 const sky=ctx.createLinearGradient(0,0,0,h);sky.addColorStop(0,dusk?'#1a2040':'#236a8a');sky.addColorStop(1,dusk?'#ee936f':'#b8dcd7');
 ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
 ctx.fillStyle=dusk?'#ffc192':'#fff1b0';ctx.beginPath();ctx.arc(412,dusk?145:83,34,0,Math.PI*2);ctx.fill();
 for(let i=0;i<3;i++){
  ctx.fillStyle=[dusk?'#404868':'#75a3a9',dusk?'#343b5a':'#487f82','#253d4f'][i];
  ctx.beginPath();ctx.moveTo(0,h);for(let x=0;x<=w;x+=12)ctx.lineTo(x,168+22*i+21*Math.sin(x*.023+i)+13*Math.cos(x*.008+i));ctx.lineTo(w,h);ctx.fill();
 }
 ctx.fillStyle=dusk?'#243344':'#3d766f';ctx.fillRect(0,230,w,h-230);
 for(let i=0;i<5;i++){
  ctx.fillStyle=i%2?'#3d5856':'#456260';ctx.fillRect(48+i*100,240,90,38);
 }
 const x=48+game.player.x*100;
 ctx.fillStyle='#1b293f';ctx.fillRect(x+21,236,49,6);
 ctx.fillStyle='#ffca85';ctx.beginPath();ctx.roundRect(x+22,195,45,45,12);ctx.fill();
 ctx.fillStyle='#46556d';ctx.fillRect(x+49,208,7,7);
 ctx.fillStyle='#203248';ctx.fillRect(235,162,43,78);
 ctx.fillStyle=game.gate.open?'#95ded1':'#d69374';ctx.fillRect(241,170,game.gate.open?4:31,70);
 document.querySelector('output').textContent='位置 '+game.player.x+' / 门'+(game.gate.open?'已开':'关闭')+' / '+(dusk?'黄昏':'白天');
}
const keys={ArrowRight:'right',e:'gate',l:'light'};
addEventListener('keydown',e=>{if(keys[e.key]){e.preventDefault();act(keys[e.key]);}});
for(const b of document.querySelectorAll('button[data-move]'))b.addEventListener('click',()=>act(b.dataset.move));
window.__gamekitRuntime={
 getState:()=>structuredClone(game),
 runSelfTests:()=>({bounds:Number.isInteger(game.player.x)&&game.player.x>=0&&game.player.x<=4,
  noWalkThrough:game.player.x<=1||game.gate.open,
  consistentView:document.querySelector('output').textContent.includes('位置 '+game.player.x)})
};
draw();

