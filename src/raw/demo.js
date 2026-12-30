const name='SAAV_900001_2_500.cal'
const text=[
 '[meta]','hw SAAV','segments 2','seglen 500','cal_ver1 4.0','cal_ver2 4.0','cal_ver3 2.0',
 '[factory]','segnum 900001 900002','class 0 0','offsets -10 -10 -10 -10 -10 -10',
 'gains 5 5 5 5 5 5','btilt 0 0 0 0 0 0','misalign 0 0 0 0 0 0','roll 0 0','tchar 10 10',
 'tp1 2 1','tp2 -1 0',
 ...['xy','xz','yx','yz','zx','zy','tx','ty','tz'].flatMap(k=>[k+'1 0 0',k+'2 0 0'])
].join('\n')
const header=['TIMESTAMP','RECORD','SERIAL_NUMS',...[1,2].flatMap(i=>[1,2,3].map(j=>'SAA1_ACC_VALUES('+i+','+j+')')),'SAA1_TEMP_VALUES(1)','SAA1_TEMP_VALUES(2)']
const meta=text.replace('hw SAAV','hw SAAV\nhw_ver 001')+
  '\n[install]\nuse_2d_roll 0\nazimuth 0\nbasepos 0 0\nconstrain 0\n[field]\ndontuse 0 0\nignorelink 0 0\nroll2 0 0'

const demoInfo=['_XYZ_metr_X1Y1Z1_all','SAA Sernums: 900001','Reference = FAR: 1','Vertical: 1','Azimuth Offset: 0','is_xz_section: 0','900001 absent segments: 0','900001 slaved segments: 0','Antirot SET: False','Bias Shift SET: False','Cyclical Installation SET: False','Zero-Ends Installation SET: False'].join('\n')
function examples(){
 const rows=['"TOA5","demo"',header.map(x=>JSON.stringify(x)).join(','),'units','type']
 for(let [i,j] of [0,1,2,2,3,4,5,6,6,7].entries()){
 let values=[13,10,6,10,13,6,12,11]
 if(j%2)values[0]=7
 if(i===5)values[2]=10
 if(i===8)values[3]=13
 rows.push(['2025-01-01 0'+j+':00:00',i,900001,...values].join(','))
 }
 return {logs:[new File([rows.join('\n')],'example.dat')],coeff:new File([meta],name),side:new File([demoInfo],'saa_export_info.txt')}
}
