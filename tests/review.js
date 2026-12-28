const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function run() {
  const frame={cid:'test',sx:x=>x,sy:y=>y}, style={color:'black',width:1,marker:'sq'};
  for(const gap of [[0,1,NaN,3,4],[0,1,null,3,4]]){
    for(const [x,y] of [[gap,[0,1,2,3,4]],[[0,1,2,3,4],gap]]){
      const svg=drawSeries(frame,style,x,y);
      assert.doesNotMatch(svg,/NaN|Infinity|undefined/);
      assert.deepEqual([...svg.matchAll(/points="([^"]+)"/g)].map(m=>m[1]),['0.0,0.0 1.0,1.0','3.0,3.0 4.0,4.0']);
    }
  }
  assert.equal(drawSeries(frame,style,[NaN],[0]),'');
  const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' vs '+y);
  const h={header:['TEST & <1>','','','','M','0.5','0','9','','','','12500'],surveys:[]};
  const make=date=>({head:[date,'1200',...Array(14).fill('')],data:Array.from({length:9},(_,i)=>[10*i,0,0,0])});
  const b=make('01012020'),s=make('01022020');
  h.surveys=[b,s];
  const zero=profilePage({hole:h,base:b,sets:[s],opt:newOpt(),col:0,kind:'res',P:{azBase:0}});
  assert.doesNotMatch(zero,/NaN|Infinity|undefined/);
  assert.match(zero,/Azimuth/);
  for (const v of ['2,,.2','2,.1,2,.3','3,.1,2,.2','1.5,.5','0,1','2,3.4.5','1,2,'.repeat(9)+'10,1']) assert.equal(parsePattern(v),null);
  near(compressionAt(parsePattern('1,-1,9,0'),1),-1);
  near(compressionAt(parsePattern('5,.4'),9),.4);
  const o=newOpt(), unchanged=JSON.stringify(s.data);
  s.head[REMARK1]='1,0,9,.25';s.head[3]='CMP!';
  near(effRows(h,s,o)[8][0],75);
  near(effRows(h,s,{...o,cmp:false})[8][0],80);
  near(displacement(h,s,b,0,o).inc[8],-5*.01);
  s.head[3]='CMQ!';
  near(effRows(h,s,o)[8][0],80);
  assert.throws(()=>siReview.audit(h,s,b,o),/CMQ/);
  s.head[3]='Cal_A=1.01 Cal_B=0.995 ZA=20';
  near(parseCorr(s).CALA,.01);
  near(parseCorr(s).CALB,-.005);
  assert.match(corrString(parseCorr(s)),/Cal_A=1\.01\s+Cal_B=0\.995/);
  const ref={...h,header:h.header.slice()};
  ref.header[7]='10';
  const testSurvey=(current,token)=>({head:['01022020','1200','',token,...Array(10).fill('')],
    data:Array.from({length:10},(_,i)=>[500+50*i+(current?10*(i+1):0),-500-50*i,current?230:250,-250])});
  const initial=testSurvey(false,''), current=testSurvey(true,'RotA=+.0100 RotB=-.0200');
  const compare=(axis,expected)=>displacement(ref,current,initial,axis,o).cum.forEach((v,i)=>near(v,expected[i]));
  compare(0,[5.02,4.968,4.816,4.564,4.212,3.76,3.208,2.556,1.804,.952]);
  compare(1,[-5.01,-4.608,-4.184,-3.738,-3.27,-2.78,-2.268,-1.734,-1.178,-.6]);
  current.head[3]='ZA=+10. RotB=+.0200';
  compare(1,[1.01,1.008,.984,.938,.87,.78,.668,.534,.378,.2]);
  current.head[3]='CMP!';
  current.head[REMARK1]='10,.225';
  compare(0,[1.09,.99,1.28,1.47,1.56,1.55,1.44,1.23,.92,.51]);
  current.head[REMARK1]='1,0,10,.225';
  const inc=displacement(ref,current,initial,0,o).inc;
  [.1,.15,.19,.24,.28,.33,.37,.42,.46,.51].forEach((v,i)=>near(inc[i],v));
  near(diffs(h,s,o)[0][8],101);
  near(diffs(h,s,{...o,corr:false})[0][8],80);
  assert.equal(unchanged,JSON.stringify(s.data));
  h.spiral=spiralValues([0,0,90,0,0,0,0,0,0],true);
  near(h.spiral[0],0);near(h.spiral[1],45);near(h.spiral[8],90);
  assert.throws(()=>spiralValues(['bad'],false));
  o.spiral=true;
  near(diffs(h,s,o)[1][8],101);
  near(diffs(h,s,{...o,delta:90})[0][8],101);
  s.data[4][0]+=1000;
  const q=checkReview(s,0,holeK(h)), hist=siReview.histogram(q);
  assert.equal(hist.bins.reduce((a,v)=>a+v.count,0),9);
  assert.equal(hist.bins.reduce((a,v)=>a+v.flags,0),1);
  const a=siReview.audit(h,s,b,o);
  const rows=a.csv.split('\r\n').map(r=>r.split(','));
  assert.equal(rows.length,10);assert.ok(rows.every(r=>r.length===rows[0].length));
  near(+rows[9][rows[0].indexOf('survey_B_processed')],101);
  const pages=[...a.pages,...siReview.profiles(h,b,[s],o,{},true),...siReview.profiles(h,b,[s],o,{},false)];
  assert.equal(pages.length,8);
  for(const p of pages) {assert.ok(p.includes('TEST &amp; &lt;1&gt;'));assert.doesNotMatch(p,/NaN|Infinity|undefined/);}
  assert.equal(siReview.profiles(h,b,Array(9).fill(s),o,{},true).length,4);
  s.data.pop();assert.throws(()=>siReview.audit(h,s,b,o),/Incomplete/);
  return pages;
}

const code=['core','plots','review'].map(f=>fs.readFileSync(__dirname+'/../src/'+f+'.js','utf8')).join('\n');
module.exports=vm.runInNewContext(code+'\n('+run.toString()+')()',{assert,console});
console.log('Passed SI correction, histogram, audit CSV and report layout checks.');
