'use strict'
// Offline comparison only. No conversion to a monitoring dataset.
function validate(x, size) {
  if (!(x instanceof Float64Array) || x.length !== size || size < 12 || size%3 ||
      !x.every(Number.isFinite) || x[0]!==0 || x[1]!==0 || x[2]!==0)
    throw Error('Expected finite FAR-origin XYZ vertices in millimetres')
}
function createCyclical(base, settings) {
  const {reference,vertical,cyclical,otherAdjustments,baselineConfirmed}=settings||{}
  if(reference!=='FAR'||vertical!==true||cyclical!==true||otherAdjustments!==false||baselineConfirmed!==true)
    throw Error('Confirm vertical FAR, baseline and cyclical only')
  validate(base,base?.length)
  const origin=new Float64Array(base), smooth=origin.slice()
  // Trailing three passes on baseline increments with a special fixed end.
  for(let axis=0;axis<2;axis++){
    const step=i=>origin[3*i+axis]-origin[3*i+axis-3]
    smooth[3+axis]=origin[6+axis]/2
    for(let i=3;i<origin.length/3;i++){
      const delta=i===3 ? (3*step(1)+4*step(2)+step(3))/8 :
        (step(i-3)+3*step(i-2)+3*step(i-1)+step(i))/8
      smooth[3*i+axis]=smooth[3*i+axis-3]+delta
    }
  }
  return current=>{
    validate(current,origin.length)
    const result=new Float64Array(current)
    for(let axis=0;axis<2;axis++){
      let last=0
      for(let k=3+axis;k<current.length;k+=3){
        let change=current[k]-origin[k]
        if(k+3<current.length){
          const a=change-last,b=(current[k+3]-origin[k+3])-change
          if(a*b<0){
            const lo=Math.min(Math.abs(a),Math.abs(b)),hi=Math.max(Math.abs(a),Math.abs(b))
            change+=Math.sign(b)*lo*(1+lo/hi)/2
          }
        }
        result[k]=smooth[k]+(change+last)/2
        last=change
      }
    }
    validate(result,origin.length)
    return result
  }
}
module.exports={createCyclical}

// Leave existing holds intact. Never substitute a later frame for a held baseline.
function createReview(baseFrame,settings){
  if(settings?.segmentMm!==500 || !baseFrame?.xyz || baseFrame.held)
    throw Error('Need a confirmed 500 mm array and valid baseline')
  const adjust=createCyclical(baseFrame.xyz,settings)
  return frame=>{
    if(!frame?.xyz)return {held:true,xyz:null,reason:'No usable sensor frame'}
    const xyz=adjust(frame.xyz),violations=[]
    for(let k=3;k<xyz.length;k+=3){
      const mm=Math.hypot(xyz[k]-xyz[k-3],xyz[k+1]-xyz[k-2],xyz[k+2]-xyz[k-1])
      if(!Number.isFinite(mm)||Math.abs(mm-500)>40)violations.push({segment:k/3,mm})
    }
    return {xyz,violations,held:Boolean(frame.held||violations.length),researchOnly:true}
  }
}
module.exports.createReview=createReview
