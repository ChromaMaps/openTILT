'use strict'
// Experimental vertical SAAV, fixed FAR end, millimetres. No adjustments.
// Acceleration is in g, indexed in cable-first order. Vertices start at FAR.
const {calibrator}=require('./saav.cjs')
const D=Math.PI/180
function check(ok,msg){if(!ok)throw Error(msg)}
function alignment(cal,azimuth) {
  const {n}=cal
  const rotations=Array.from({length:n},(_,j)=>{
    const k=3*j
    const [a,b,c]=cal.misalign.slice(k,k+3).map(v=>v*D)
    const ax=cal.btilt[k]*D,sy=Math.sin(cal.btilt[k+1]*D)/Math.cos(ax)
    check(Math.abs(ax)<Math.PI/2 && Math.abs(sy)<1,'Invalid board tilt')
    const ay=Math.asin(sy),r=(cal.roll[j]-azimuth)*D
    return [a,b,c,ax,ay,r].flatMap(t=>[Math.cos(t),Math.sin(t)])
  })
  return counts=>{
    check(counts.length===3*n&&counts.every(Number.isFinite),'Invalid calibrated counts')
    const acceleration=new Float64Array(3*n),gravity=new Float64Array(n)
    for(let j=0;j<n;j++){
      const k=j*3,[ca,sa,cb,sb,cc,sc,cx,sx,cy,sy,cr,sr]=rotations[j]
      const x=counts[k]/cal.gains[k],y=counts[k+1]/cal.gains[k+1],z=counts[k+2]/cal.gains[k+2]
      const u=cc*x-sc*y,v=ca*y-sa*z,w=cb*z-sb*x
      const p=cx*u+sx*w,q=cx*w-sx*u,h=cy*v+sy*q
      const gx=cr*p-sr*h,gy=sr*p+cr*h,gz=cy*q-sy*v
      acceleration.set([gx,gy,gz],k)
      gravity[j]=Math.hypot(gx,gy,gz)
      check(Number.isFinite(gravity[j]),'Nonfinite acceleration')
    }
    return {acceleration,gravity}
  }
}
function vertices(cal,acceleration) {
  const {n,length}=cal
  check(acceleration.length===3*n&&acceleration.every(Number.isFinite),'Invalid acceleration')
  const xyz=new Float64Array(3*(n+1))
  for(let i=0;i<n;i++){
    const j=3*(n-1-i),k=3*i
    const x=acceleration[j],y=acceleration[j+1],z=acceleration[j+2],dz=1-x*x-y*y
    check(z<0&&dz>0,'Outside supported vertical geometry')
    xyz[k+3]=xyz[k]-length*x
    xyz[k+4]=xyz[k+1]-length*y
    xyz[k+5]=xyz[k+2]+length*Math.sqrt(dz)
  }
  return xyz
}
function createModel(cal,setup) {
  check(setup?.reference==='FAR'&&setup.vertical===true&&Number.isFinite(setup.azimuth)&&setup.azimuth>=0&&setup.azimuth<360&&setup.adjustments===false,
    'Only confirmed unadjusted vertical FAR with explicit azimuth is supported')
  check(cal.id>=66000 && (cal.legacy ? cal.hardware===null : cal.hardware==='001' && cal.versions[0]!=='3.7.1'),'Unverified hardware')
  for(const k of ['use_2d_roll','azimuth','basepos','constrain','dontuse','ignorelink','roll2','use']){
    const values=cal.options[k]
    if(k==='use' && !cal.hasConstraints && !values)continue
    const size=['basepos','dontuse','ignorelink','roll2'].includes(k)?cal.n:1
    check(values?.length===size && values.every(v=>v===0),'Unsupported or missing calibration option '+k)
  }
  const convert=calibrator(cal),align=alignment(cal,setup.azimuth)
  return data=>{
    const {temperature,counts}=convert(data)
    const {acceleration,gravity}=align(counts)
    const flagged=[],rail=[]
    for(let i=0;i<gravity.length;i++) if(gravity[i]<0.97||gravity[i]>1.03)flagged.push(i+1)
    for(let i=0;i<3*cal.n;i++)if(data[i]<=0||data[i]>=65535)rail.push([1+Math.floor(i/3),'XYZ'[i%3]])
    const xyz=flagged.length||rail.length?null:vertices(cal,acceleration)
    return {temperature,counts,acceleration,gravity,flagged,rail,xyz}
  }
}
module.exports={createModel}
