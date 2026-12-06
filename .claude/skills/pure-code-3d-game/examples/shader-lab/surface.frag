#version 300 es
precision highp float;
out vec4 color;
uniform vec2 uResolution;
uniform float uTime,uSeed,uAmplitude,uWavelength,uRoughness,uExposure,uIor;
uniform int uMaterial;
vec3 surface(vec2 p) {
  vec2 d=vec2(.8,.6), e=vec2(-.6,.8);
  float k=6.28318530718/uWavelength, a=k*dot(p,d)-1.65*uTime+uSeed, b=1.7*k*dot(p,e)+1.13*uTime+uSeed*.71;
  return vec3(uAmplitude*(sin(a)+.34*sin(b)),uAmplitude*k*(cos(a)*d+.578*cos(b)*e));
}
vec3 srgb(vec3 x) {
  return mix(1.055*pow(x,vec3(1./2.4))-.055,12.92*x,lessThanEqual(x,vec3(.0031308)));
}
void main(){
  vec2 uv=(2.*gl_FragCoord.xy-uResolution)/uResolution.y;
  vec3 skyA=vec3(.31,.49,.66), skyB=vec3(.69,.82,.92), sun=normalize(vec3(-.55,.51,.56));
  // Fixed downward camera over a world-space plane; no bitmap inputs.
  vec3 viewRay=normalize(vec3(uv.x,-.59+uv.y*.34,-1.));
  float t=2.75/max(.04,-viewRay.y);
  vec2 p=viewRay.xz*t;
  vec3 h=surface(p);
  float atten=1.-smoothstep(.25,1.55,length(fwidth(p))/uWavelength);
  vec3 n=normalize(vec3(-h.y*atten,1.,-h.z*atten));
  vec3 v=-viewRay, halfAngle=normalize(sun+v);
  float nv=max(dot(n,v),0.), nl=max(dot(n,sun),0.), nh=max(dot(n,halfAngle),0.);
  float f0=pow((uIor-1.)/(uIor+1.),2.);
  float f=f0+(1.-f0)*pow(1.-nv,5.);
  float rough=clamp(max(uRoughness,.04)+.14*(1.-atten),.04,1.);
  float a2=pow(rough,4.), div=nh*nh*(a2-1.)+1.;
  float d=a2/max(3.14159265*div*div,.00001);
  float gk=(rough+1.)*(rough+1.)*.125;
  float vis=1./(4.*mix(nl,1.,gk)*mix(nv,1.,gk));
  vec3 r=reflect(viewRay,n), reflected=mix(skyB,skyA,clamp(r.y,0.,1.));
  float band=.5+.5*sin(p.x*.63+p.y*.49);
  float fine=1.-smoothstep(.009,.07,length(fwidth(p)));
  float ridges=pow(.5+.5*sin(43.*p.x+12.*sin(9.1*p.y)+uSeed),13.)*fine;
  vec3 body;
  if(uMaterial==0)body=mix(vec3(.045,.18,.23),vec3(.22,.55,.61),band)+.05*ridges;
  else if(uMaterial==1)body=mix(vec3(.49,.61,.72),vec3(.85,.90,.93),band)+.07*ridges;
  else body=mix(vec3(.018,.115,.19),vec3(.045,.31,.32),band)+.035*max(h.x/uAmplitude,0.);
  vec3 lit=body*(.41+.57*nl)*(1.-f)+reflected*f+vec3(1.,.90,.70)*(f*d*vis*nl*.35);
  lit=mix(lit,skyB,smoothstep(6.,48.,t)*.71);
  vec3 mapped=1.-exp(-max(lit,vec3(0.))*uExposure);
  color=vec4(srgb(mapped),1.);
}

