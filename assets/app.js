{
const GHOST={};
// En páginas que no tienen un elemento, se usa uno invisible para que el código compartido no falle.
const $=id=>document.getElementById(id)||(GHOST[id]||=document.createElement('div'));
if(!document.getElementById('map')){const d=document.createElement('div');d.id='map';d.style.cssText='position:absolute;left:-9999px;top:0;width:320px;height:320px';document.body.appendChild(d)}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const dark=()=>{const t=document.documentElement.dataset.theme;return t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches};

// ---------- regiones, umbrales ----------
const AX=[[-3.3,-79.7],[-5,-79.4],[-6.5,-78.6],[-8,-77.9],[-9.5,-77.3],[-11,-76.4],[-12.5,-75.6],[-14,-74],[-15,-72.6],[-16,-71],[-17.5,-69.9],[-18.6,-69.6]];
function axis(la){if(la>=AX[0][0])return AX[0][1];for(let i=1;i<AX.length;i++)if(la>=AX[i][0]){const a=AX[i-1],b=AX[i],t=(la-a[0])/(b[0]-a[0]);return a[1]+t*(b[1]-a[1])}return AX[AX.length-1][1]}
const region=(la,lo,el)=>el!=null&&el>=2000?'sierra':lo<axis(la)?'costa':'selva';
const tsmN=la=>17+(la+18.3)*0.55;
const RN={costa:'Costa',sierra:'Sierra',selva:'Selva'};
const IND=[
 {id:'anom',g:'mar',n:'Anomalía TSM Niño 1+2',u:'°C',d:1,src:'NOAA CPC',T:{costa:[0,2],sierra:[0,2],selva:[0,2]}},
 {id:'tsm',g:'mar',n:'Temperatura del mar cercana (umbral ~26 °C)',u:'°C',d:1,src:'Open-Meteo Marine',T:{costa:[25,27.5]}},
 {id:'pw',g:'hum',n:'Agua precipitable',u:'mm',d:0,src:'GFS',T:{costa:[18,40],sierra:[10,22],selva:[45,60]}},
 {id:'hr5',g:'hum',n:'Humedad en altura (~5.5 km, 500 hPa)',u:'%',d:0,src:'GFS',T:{costa:[30,70],sierra:[50,80],selva:[60,85]}},
 {id:'cape',g:'ins',n:'CAPE',u:'J/kg',d:0,src:'GFS',T:{costa:[100,1000],sierra:[200,1000],selva:[1000,2500]}},
 {id:'li',g:'ins',n:'Lifted Index',u:'',d:1,src:'GFS',T:{costa:[4,-2],sierra:[2,-2],selva:[0,-4]}},
 {id:'k',g:'ins',n:'Índice K',u:'',d:0,src:'Calculado de GFS (850/700/500 hPa)',T:{costa:[20,35],sierra:[26,36],selva:[32,40]}},
 {id:'inv',g:'tapa',n:'Inversión (T850 − T950)',u:'°C',d:1,src:'GFS',T:{costa:[6,1]}},
 {id:'cin',g:'tapa',n:'Inhibición convectiva (CIN)',u:'J/kg',d:0,src:'GFS',T:{costa:[150,25],sierra:[60,5],selva:[40,5]}},
 {id:'u3',g:'dis',n:'Viento zonal 300 hPa (− = del este)',u:'m/s',d:0,src:'GFS',T:{costa:[5,-10],sierra:[0,-12],selva:[5,-8]}},
 {id:'div',g:'dis',n:'Divergencia 200 hPa',u:'×10⁻⁵ s⁻¹',d:1,src:'Calculado del viento GFS',T:{costa:[0,2.5],sierra:[0,2.5],selva:[0,3]}}
];
const ING=[{id:'mar',n:'Mar caliente'},{id:'hum',n:'Humedad'},{id:'ins',n:'Inestabilidad'},{id:'tapa',n:'Tapa rota'},{id:'dis',n:'Disparador'}];
const thr=(d,reg,la)=>{const t=d.T[reg];if(!t)return null;return t==='tsm'?[tsmN(la),tsmN(la)+2.5]:t};
const fmt=(x,d)=>x==null||isNaN(x)?'—':(d.d?(+x).toFixed(d.d):Math.round(x))+(d.u?' '+d.u:'');
const fmt1=(x,u)=>x==null?'—':(+x).toFixed(1)+' '+u,fmt0=(x,u)=>x==null?'—':Math.round(x)+u;
const geo=a=>Math.pow(a.reduce((p,x)=>p*Math.max(x,0.02),1),1/a.length);
const LV=[[75,'Muy alto','var(--r)','#e0412f'],[50,'Alto','var(--o)','#f08a24'],[25,'Moderado','var(--y)','#e9c42a'],[0,'Bajo','var(--g)','#2fae7a']];
const lvl=i=>LV.find(l=>i>=l[0]);

// ---------- paletas ----------
function ramp(stops){return v=>{if(v==null||isNaN(v))return null;if(v<=stops[0][0])return stops[0][1];for(let i=1;i<stops.length;i++)if(v<=stops[i][0]){const[a,ca]=stops[i-1],[b,cb]=stops[i],t=(v-a)/(b-a);return ca.map((c,j)=>c+t*(cb[j]-c))}return stops[stops.length-1][1]}}
const P_RISK=ramp([[0,[47,174,122,0]],[.12,[47,174,122,70]],[.25,[233,196,42,150]],[.5,[240,138,36,190]],[.75,[224,65,47,210]],[1,[150,20,70,225]]]);
const P_RAIN=ramp([[0,[120,190,255,0]],[.05,[120,190,255,0]],[.2,[120,190,255,110]],[.5,[70,150,240,170]],[2,[30,90,215,205]],[5,[90,40,190,215]],[15,[200,40,160,230]]]);
const P_STORM=ramp([[0,[150,110,230,0]],[.12,[150,110,230,40]],[.3,[150,100,230,140]],[.55,[120,70,220,190]],[.8,[242,220,61,220]],[1,[255,250,200,235]]]);
const P_RAIN2=ramp([[0,[120,190,255,0]],[.1,[120,190,255,40]],[.3,[90,160,240,130]],[.5,[40,110,225,180]],[.7,[80,50,200,210]],[.9,[200,40,160,230]]]);
const P_TEMP=ramp([[0,[60,80,200,170]],[.25,[70,170,220,170]],[.5,[120,200,120,170]],[.7,[240,200,60,190]],[.85,[240,120,40,200]],[1,[200,30,40,210]]]);
const P_HUM=ramp([[0,[230,200,140,60]],[.4,[230,220,170,90]],[.7,[120,200,200,150]],[.9,[40,130,200,190]],[1,[30,70,170,210]]]);
const P_SC=ramp([[0,[47,174,122,60]],[.5,[233,196,42,170]],[.8,[240,138,36,200]],[1,[224,65,47,220]]]);
const css=c=>c?`rgba(${c[0]|0},${c[1]|0},${c[2]|0},${(Math.max(c[3],160)/255).toFixed(2)})`:'transparent';
const LAYERS=[
 {id:'riesgo',n:'Riesgo',get:(F,j)=>F.idx[j]/100,pal:P_RISK,leg:{stops:[0,.25,.5,.75,1],lab:['Bajo','Moderado','Alto','Muy alto'],txt:'Riesgo de lluvia fuerte o tormenta, de 0 a 100.'}},
 {id:'lluvia',n:'Lluvia',get:(F,j)=>F.pr[j],pal:P_RAIN,leg:{stops:[.2,.5,2,5,15],lab:['0.2','0.5','2','5','15 mm/h'],txt:'Lluvia que pronostica el modelo GFS para esa hora.'}},
 {id:'tormenta',n:'Tormentas',get:(F,j)=>F.storm[j],pal:P_STORM,leg:{stops:[0,.3,.55,.8,1],lab:['Baja','','Alta','','Muy alta'],txt:'Probabilidad de tormenta con rayos según los ingredientes.'}},
 {id:'rayos',n:'Rayos',get:(F,j)=>{const c=D.vars.cape?.[F.f]?.[j],p=D.vars.pr?.[F.f]?.[j];return c==null||p==null?null:clamp(Math.log10(1+c*p)/3.7,0,1)},pal:P_STORM,leg:{stops:[0,.27,.54,.81,1],lab:['0','10','100','1000','5000'],txt:'Potencial de rayos: CAPE × lluvia (J/kg · mm/h), la aproximación de Romps et al. (2014).'}},
 {id:'aprendida',n:'Aprendida',get:(F,j)=>F.ml[j],pal:P_RAIN2,leg:{stops:[.1,.3,.5,.7,.9],lab:['10%','30%','50%','70%','90%'],txt:'Probabilidad de lluvia del modelo propio, entrenado con aciertos y errores pasados.'}},
 {id:'mar',n:'Mar',sea:true,pal:v=>P_SST(v),leg:{stops:[16,20,24,27,30],lab:['16','20','24','27','30 °C'],txt:'Temperatura del mar con isotermas cada 1 °C, puntos calientes y estaciones de IMARPE.'}},
 {id:'mar_anom',n:'Anomalía del mar',sea:true,pal:v=>P_ANOM(v),leg:{stops:[-2,0,3,6,10],lab:['−2','0','+3','+6','+10 °C'],txt:'Cuánto más caliente que lo normal está el mar (NOAA OISST).'}},
 {id:'t2',n:'Temperatura a 2 m',get:(F,j)=>{const v=D.vars.t2?.[F.f]?.[j];return v==null?null:clamp(v/36,0,1)},pal:P_TEMP,leg:{stops:[0,.25,.5,.75,1],lab:['0','9','18','27','36 °C'],txt:'Temperatura del aire a 2 m del suelo (GFS).'}},
 {id:'hr2',n:'Humedad a 2 m (la que se siente)',get:(F,j)=>{const v=D.vars.hr2?.[F.f]?.[j];return v==null?null:v/100},pal:P_HUM,leg:{stops:[.2,.4,.6,.8,1],lab:['20%','40%','60%','80%','100%'],txt:'Humedad relativa a 2 m del suelo: la que se siente en la calle (GFS).'}},
 ...IND.filter(d=>d.id!=='anom').map(d=>({id:d.id,n:d.n,ind:d,get:(F,j)=>F.sc[d.id][j],pal:P_SC,leg:{stops:[0,.5,.8,1],lab:['Normal','Acercándose','','Alerta'],txt:`${d.n}, comparado con lo normal para su región. Fuente: ${d.src}.`}}))
];

// ---------- estado ----------
let D=null,PTS=[],SEA=[],FR=[],TI=0,LAY=LAYERS[0],SEL=null,DEPS=[],ANOM=null,RES=0.5,EST=null,ML=null;
const CITIES=[['Tumbes',-3.567,-80.451],['Piura',-5.194,-80.632],['Sullana',-4.904,-80.685],['Talara',-4.577,-81.272],['Chiclayo',-6.771,-79.841],['Jaén',-5.708,-78.808],['Cajamarca',-7.164,-78.513],['Chachapoyas',-6.231,-77.869],['Moyobamba',-6.034,-76.972],['Tarapoto',-6.488,-76.36],['Yurimaguas',-5.9,-76.083],['Iquitos',-3.749,-73.253],['Trujillo',-8.112,-79.029],['Chimbote',-9.075,-78.594],['Huaraz',-9.528,-77.528],['Huánuco',-9.93,-76.242],['Tingo María',-9.295,-75.998],['Cerro de Pasco',-10.683,-76.256],['Pucallpa',-8.379,-74.553],['Huacho',-11.107,-77.605],['Lima',-12.046,-77.043],['Callao',-12.052,-77.125],['Chosica',-11.943,-76.709],['La Merced',-11.054,-75.329],['Satipo',-11.252,-74.638],['Huancayo',-12.067,-75.21],['Huancavelica',-12.787,-74.976],['Pisco',-13.71,-76.203],['Ica',-14.068,-75.726],['Nazca',-14.835,-74.938],['Ayacucho',-13.16,-74.224],['Abancay',-13.634,-72.881],['Quillabamba',-12.863,-72.692],['Cusco',-13.532,-71.967],['Puerto Maldonado',-12.593,-69.189],['Juliaca',-15.5,-70.133],['Puno',-15.84,-70.022],['Arequipa',-16.409,-71.537],['Moquegua',-17.195,-70.935],['Ilo',-17.639,-71.338],['Tacna',-18.013,-70.251]];
const LABELS=new Set(['Tumbes','Piura','Chiclayo','Cajamarca','Tarapoto','Iquitos','Trujillo','Huaraz','Pucallpa','Lima','Huancayo','Ica','Ayacucho','Cusco','Puerto Maldonado','Puno','Arequipa','Tacna','Chachapoyas','Huánuco','Abancay','Moquegua']);
$('clist').innerHTML=CITIES.map(c=>`<option value="${c[0]}">`).join('');

// ---------- utilidades geográficas ----------
function pipRing(lo,la,r){let ok=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const[xi,yi]=r[i],[xj,yj]=r[j];if((yi>la)!==(yj>la)&&lo<(xj-xi)*(la-yi)/(yj-yi)+xi)ok=!ok}return ok}
function pipGeom(lo,la,g){const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;return polys.some(p=>pipRing(lo,la,p[0])&&!p.slice(1).some(h=>pipRing(lo,la,h)))}
const nearest=(la,lo,max=1)=>{let b=null,bd=max*max;for(const p of PTS){const d=(p.la-la)**2+((p.lo-lo)*0.99)**2;if(d<bd){bd=d;b=p}}return b};
const cityNear=(la,lo)=>{let b=null,bd=0.45**2;for(const c of CITIES){const d=(c[1]-la)**2+(c[2]-lo)**2;if(d<bd){bd=d;b=c}}return b};
const tfmt=new Intl.DateTimeFormat('es-PE',{weekday:'short',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/Lima'});
const hfmt=new Intl.DateTimeFormat('es-PE',{hour:'2-digit',hour12:false,timeZone:'America/Lima'});
const T=i=>new Date(D.meta.horas[i]);
const tl=i=>{const s=tfmt.format(T(i)).replace('.','');return s.charAt(0).toUpperCase()+s.slice(1)};

// ---------- modelo aprendido (mismas variables que scripts/aprender.py) ----------
const sig=z=>1/(1+Math.exp(-clamp(z,-30,30)));
const dot=(w,x)=>w.reduce((s,v,i)=>s+v*x[i],0);
function feats(p,f){
 const V=D.vars,g=k=>{const v=V[k]?.[f]?.[p.j];return v==null||isNaN(v)?null:v},z=(k)=>g(k)??0;
 const t=T(f),h=((t.getUTCHours()-5)%24+24)%24,lead=clamp((t-new Date(D.meta.generado))/3600000,3,30);
 const mar=ANOM==null?0:clamp(ANOM/3,-1,2),d16=((h-16+12)%24+24)%24-12,tarde=p.reg!=='costa'?Math.exp(-d16*d16/18):0;
 const sstx=p.reg==='costa'&&p.tsm!=null?clamp(p.tsm-26,0,2.5):0;
 return[1,z('cape')/1000,z('li')/5,z('cin')/100,z('pw')/30,z('hr5')/50,z('k')/20,z('inv')/5,g('inv')==null?1:0,z('u3')/10,z('div')/3,g('div')==null?1:0,z('pp')/100,Math.log1p(Math.max(z('pr'),0)),p.reg==='costa'?1:0,p.reg==='sierra'?1:0,Math.sin(2*Math.PI*h/24),Math.cos(2*Math.PI*h/24),lead/24,mar,
  Math.log1p(Math.max(z('cape'),0)*Math.max(z('pr'),0)/100),sstx,clamp(z('w5')/5,-3,3),(z('pw')/30)*(z('hr5')/100),tarde];
}
const NF=25;
function setML(){const m=EST?.modelos;ML=m?.lluvia?.activo&&m.lluvia.w?.length===NF?{ll:m.lluvia.w,ts:m.tormenta?.activo&&m.tormenta.w?.length===NF?m.tormenta.w:null}:null}

// ---------- cálculo ----------
function compute(){
 const V=D.vars;RES=+D.meta.res||0.5;ANOM=D.meta.nino12?.anom??null;
 PTS=D.puntos.map(([la,lo,el],j)=>({j,la,lo,el,reg:region(la,lo,el)}));
 SEA=(D.mar||[]).map(([la,lo,t])=>({la,lo,tsm:t}));
 for(const p of PTS){if(p.reg!=='costa')continue;let b=null,bd=2.3;for(const s of SEA){const d=Math.hypot(s.la-p.la,s.lo-p.lo);if(d<bd){bd=d;b=s}}p.tsm=b?b.tsm:null}
 const nF=D.meta.horas.length,n=PTS.length;
 FR=[];
 for(let f=0;f<nF;f++){
  const F={f,ml:new Float32Array(n).fill(NaN),mt:new Float32Array(n).fill(NaN),idx:new Int16Array(n),rain:new Float32Array(n),storm:new Float32Array(n),pr:new Float32Array(n),pp:new Float32Array(n),g:{},sc:{}};
  for(const i of ING)F.g[i.id]=new Float32Array(n);
  for(const d of IND)F.sc[d.id]=new Float32Array(n).fill(NaN);
  for(const p of PTS){
   const j=p.j,acc={};
   for(const d of IND){const t=thr(d,p.reg,p.la);const v=d.id==='anom'?ANOM:d.id==='tsm'?p.tsm:V[d.id]?.[f]?.[j];if(!t||v==null||isNaN(v))continue;const s=clamp((v-t[0])/(t[1]-t[0]),0,1.5);F.sc[d.id][j]=Math.min(s,1);(acc[d.g]=acc[d.g]||[]).push(Math.min(s,1))}
   const g={};for(const i of ING){const a=acc[i.id];g[i.id]=a&&a.length?a.reduce((x,y)=>x+y,0)/a.length:(i.id==='tapa'?0.5:0);F.g[i.id][j]=g[i.id]}
   const fm=p.reg==='costa'?0.6+0.4*g.mar:0.9+0.1*g.mar;
   const r=Math.min(1,geo([g.hum,g.tapa,g.dis])*fm),s=Math.min(1,geo([g.hum,g.ins,g.tapa,g.dis])*fm);
   F.rain[j]=r;F.storm[j]=s;F.idx[j]=Math.round(100*(0.4*r+0.6*s));
   F.pr[j]=V.pr?.[f]?.[j]??0;F.pp[j]=V.pp?.[f]?.[j]??NaN;
   if(ML){const x=feats(p,f);F.ml[j]=sig(dot(ML.ll,x));F.mt[j]=ML.ts?sig(dot(ML.ts,x)):NaN}
  }
  FR.push(F);
 }
}

// ---------- mapa ----------
const map=L.map('map',{zoomControl:false,attributionControl:true,minZoom:4,maxZoom:11,zoomSnap:0.25}).fitBounds([[-18.4,-81.4],[-0.1,-68.7]]);window.__MAP=map;
L.control.zoom({position:'topright'}).addTo(map);
map.createPane('field').style.zIndex=350;map.createPane('lines').style.zIndex=420;map.getPane('lines').style.pointerEvents='none';
let tilesOk=false,tileErr=0,fallback=null;
const base=L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${dark()?'World_Dark_Gray_Base':'World_Light_Gray_Base'}/MapServer/tile/{z}/{y}/{x}`,{maxZoom:16,attribution:'Mapa base © Esri, HERE, Garmin, © OpenStreetMap'}).addTo(map);
base.on('tileload',()=>{tilesOk=true;if(fallback){map.removeLayer(fallback);fallback=null}});
base.on('tileerror',()=>{tileErr++;if(!tilesOk&&tileErr>2&&!fallback&&window.__PAISES){fallback=L.geoJSON(window.__PAISES,{pane:'tilePane',style:{color:'#9fb4b8',weight:1,fillColor:dark()?'#16323a':'#eef2f1',fillOpacity:1},interactive:false}).addTo(map)}});
let field=null,seaG=L.layerGroup().addTo(map),depL=null,selM=null;
const labels=L.layerGroup().addTo(map);
for(const [n,la,lo] of CITIES)if(LABELS.has(n))L.marker([la,lo],{icon:L.divIcon({className:'lbl',html:`<i></i>${n}`,iconSize:null,iconAnchor:[4,8]}),interactive:false,keyboard:false}).addTo(labels);

const B={n:0.25,s:-18.75,w:-82.25,e:-68.25};
const merc=la=>Math.log(Math.tan(Math.PI/4+la*Math.PI/360));
let MASK=null,GW=0,GH=0,G0={};
function buildMask(){
 GW=Math.round((B.e-B.w)/0.04);GH=Math.round((merc(B.n)-merc(B.s))/(0.04*Math.PI/180));
 MASK=new Uint8Array(GW*GH);const ring=window.__PERU;
 const yN=merc(B.n),yS=merc(B.s);
 for(let y=0;y<GH;y++){const la=Math.atan(Math.sinh(yN-(y+0.5)/GH*(yN-yS)))*180/Math.PI;
  // cruces de la fila con el contorno: relleno par-impar rápido
  const xs=[];for(let i=0,j=ring.length-1;i<ring.length;j=i++){const[xi,yi]=ring[i],[xj,yj]=ring[j];if((yi>la)!==(yj>la))xs.push((xj-xi)*(la-yi)/(yj-yi)+xi)}
  xs.sort((a,b)=>a-b);
  for(let k=0;k+1<xs.length;k+=2){const x0=Math.max(0,Math.floor((xs[k]-B.w)/(B.e-B.w)*GW)),x1=Math.min(GW,Math.ceil((xs[k+1]-B.w)/(B.e-B.w)*GW));for(let x=x0;x<x1;x++)MASK[y*GW+x]=1}
 }
 G0.rows=Math.round((0-(-18.5))/RES)+1;G0.cols=Math.round((-68.5-(-82))/RES)+1;
}
function gridOf(vals){
 const R=G0.rows,C=G0.cols,g=new Float32Array(R*C).fill(NaN);
 for(const p of PTS){const r=Math.round(-p.la/RES),c=Math.round((p.lo+82)/RES);const v=vals(p.j);if(r>=0&&r<R&&c>=0&&c<C&&v!=null&&!isNaN(v))g[r*C+c]=v}
 for(let it=0;it<3;it++){const h=g.slice();for(let r=0;r<R;r++)for(let c=0;c<C;c++){if(!isNaN(h[r*C+c]))continue;let s=0,n=0;for(const[dr,dc]of[[1,0],[-1,0],[0,1],[0,-1]]){const rr=r+dr,cc=c+dc;if(rr>=0&&rr<R&&cc>=0&&cc<C&&!isNaN(h[rr*C+cc])){s+=h[rr*C+cc];n++}}if(n)g[r*C+c]=s/n}}
 return g;
}
const cv=document.createElement('canvas');
function drawField(){
 if(field){map.removeLayer(field);field=null}
 seaG.clearLayers();
 if(LAY.sea){drawSea();return}
 if(!MASK)buildMask();
 const F=FR[TI],g=gridOf(j=>LAY.get(F,j)),R=G0.rows,C=G0.cols;
 cv.width=GW;cv.height=GH;const ctx=cv.getContext('2d'),img=ctx.createImageData(GW,GH),px=img.data;
 const yN=merc(B.n),yS=merc(B.s);
 for(let y=0;y<GH;y++){const la=Math.atan(Math.sinh(yN-(y+0.5)/GH*(yN-yS)))*180/Math.PI;const fr=-la/RES,r0=Math.floor(fr),tr=fr-r0;
  for(let x=0;x<GW;x++){const k=y*GW+x;if(!MASK[k])continue;const lo=B.w+(x+0.5)/GW*(B.e-B.w),fc=(lo+82)/RES,c0=Math.floor(fc),tc=fc-c0;
   const at=(r,c)=>{r=clamp(r,0,R-1);c=clamp(c,0,C-1);return g[r*C+c]};
   let a=at(r0,c0),b=at(r0,c0+1),c=at(r0+1,c0),d=at(r0+1,c0+1);
   const vs=[a,b,c,d].filter(v=>!isNaN(v));if(!vs.length)continue;const m=vs.reduce((s,v)=>s+v,0)/vs.length;
   if(isNaN(a))a=m;if(isNaN(b))b=m;if(isNaN(c))c=m;if(isNaN(d))d=m;
   const v=(a*(1-tc)+b*tc)*(1-tr)+(c*(1-tc)+d*tc)*tr;const col=LAY.pal(v);if(!col)continue;
   px[k*4]=col[0];px[k*4+1]=col[1];px[k*4+2]=col[2];px[k*4+3]=col[3]}}
 ctx.putImageData(img,0,0);
 field=L.imageOverlay(cv.toDataURL(),[[B.s,B.w],[B.n,B.e]],{pane:'field',interactive:false,className:'fld'}).addTo(map);
}
// ---------- mar: cuadrícula, isotermas, puntos calientes ----------
let MAR=null,SG=null;
function seaGrid(){
 const o=MAR?.oisst;
 if(o&&o.sst?.length){return{la0:o.la0,lo0:o.lo0,d:o.d,nla:o.nla,nlo:o.nlo,sst:o.sst.map(v=>v==null?NaN:v),anom:o.anom.map(v=>v==null?NaN:v),src:o.fuente+', '+o.fecha}}
 if(!SEA.length)return null;
 const d=RES,la0=Math.min(...SEA.map(s=>s.la)),lo0=Math.min(...SEA.map(s=>s.lo)),nla=Math.round((Math.max(...SEA.map(s=>s.la))-la0)/d)+1,nlo=Math.round((Math.max(...SEA.map(s=>s.lo))-lo0)/d)+1;
 const sst=new Array(nla*nlo).fill(NaN);for(const s of SEA)sst[Math.round((s.la-la0)/d)*nlo+Math.round((s.lo-lo0)/d)]=s.tsm;
 return{la0,lo0,d,nla,nlo,sst,anom:null,src:'Open-Meteo Marine (modelo)'};
}
function contours(G,vals,levels){
 const{nla,nlo,la0,lo0,d}=G,V=(i,j)=>vals[i*nlo+j],P=(i,j)=>[la0+i*d,lo0+j*d],out={};
 for(const lv of levels){const segs=[];
  for(let i=0;i<nla-1;i++)for(let j=0;j<nlo-1;j++){
   const a=V(i,j),b=V(i,j+1),c=V(i+1,j+1),e=V(i+1,j);if([a,b,c,e].some(isNaN))continue;
   const k=(a>=lv?8:0)|(b>=lv?4:0)|(c>=lv?2:0)|(e>=lv?1:0);if(k===0||k===15)continue;
   const I=(p,q,vp,vq)=>{const t=(lv-vp)/(vq-vp);return[p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]};
   const pa=P(i,j),pb=P(i,j+1),pc=P(i+1,j+1),pe=P(i+1,j);
   const T=I(pa,pb,a,b),R=I(pb,pc,b,c),B=I(pe,pc,e,c),Lf=I(pa,pe,a,e);
   const map={1:[[Lf,B]],2:[[B,R]],3:[[Lf,R]],4:[[T,R]],5:[[Lf,T],[B,R]],6:[[T,B]],7:[[Lf,T]],8:[[Lf,T]],9:[[T,B]],10:[[T,R],[Lf,B]],11:[[T,R]],12:[[Lf,R]],13:[[B,R]],14:[[Lf,B]]};
   for(const sg of map[k])segs.push(sg)}
  out[lv]=segs}
 return out;
}
function seaRaster(G,vals,pal){
 const W=G.nlo*6,H=G.nla*6;cv.width=W;cv.height=H;const ctx=cv.getContext('2d'),img=ctx.createImageData(W,H),px=img.data;
 for(let y=0;y<H;y++){const fi=(G.nla-1)-(y+.5)/H*G.nla+.5;const i0=Math.floor(fi-.5),ti=fi-.5-i0;
  for(let x=0;x<W;x++){const fj=(x+.5)/W*G.nlo-.5,j0=Math.floor(fj),tj=fj-j0;
   const g=(i,j)=>i<0||j<0||i>=G.nla||j>=G.nlo?NaN:vals[i*G.nlo+j];
   const q=[[g(i0,j0),(1-ti)*(1-tj)],[g(i0,j0+1),(1-ti)*tj],[g(i0+1,j0),ti*(1-tj)],[g(i0+1,j0+1),ti*tj]].filter(z=>!isNaN(z[0]));
   if(!q.length)continue;const ws=q.reduce((s,z)=>s+z[1],0);if(ws<.25)continue;const v=q.reduce((s,z)=>s+z[0]*z[1],0)/ws;
   const c=pal(v);if(!c)continue;const k=(y*W+x)*4;px[k]=c[0];px[k+1]=c[1];px[k+2]=c[2];px[k+3]=c[3]}}
 ctx.putImageData(img,0,0);
 const h=G.d/2;return L.imageOverlay(cv.toDataURL(),[[G.la0-h,G.lo0-h],[G.la0+(G.nla-1)*G.d+h,G.lo0+(G.nlo-1)*G.d+h]],{pane:'field',interactive:false,opacity:.9});
}
const P_SST=ramp([[14,[40,60,160,210]],[17,[40,120,200,210]],[20,[60,180,190,210]],[23,[150,210,120,210]],[25,[240,210,70,215]],[27,[240,130,40,220]],[29,[210,40,40,225]],[31,[140,10,70,230]]]);
const P_ANOM=ramp([[-3,[40,80,190,210]],[-1,[150,190,230,180]],[0,[235,235,235,120]],[2,[245,200,90,190]],[4,[240,130,40,210]],[7,[210,40,40,225]],[11,[120,0,60,235]]]);
function drawSea(){
 SG=SG||seaGrid();if(!SG){return}
 const anomMode=LAY.id==='mar_anom'&&SG.anom;
 const vals=anomMode?SG.anom:SG.sst;
 field=seaRaster(SG,vals,anomMode?P_ANOM:P_SST).addTo(map);
 const fin=vals.filter(v=>!isNaN(v)),mn=Math.floor(Math.min(...fin)),mx=Math.ceil(Math.max(...fin));
 const lv=[];for(let v=mn;v<=mx;v++)lv.push(v);
 const cs=contours(SG,vals,lv);
 for(const v of lv){const segs=cs[v];if(!segs.length)continue;const major=v%2===0;
  L.polyline(segs,{pane:'lines',color:dark()?'#ffffff':'#0c2a33',weight:major?1.6:.8,opacity:major?.85:.5,interactive:false}).addTo(seaG);
  if(major){const sg=segs.reduce((b,s)=>Math.abs(s[0][1]+84)<Math.abs(b[0][1]+84)?s:b,segs[0]);
   L.marker(sg[0],{icon:L.divIcon({className:'iso',html:`${v>0&&anomMode?'+':''}${v}°`,iconSize:null}),interactive:false,keyboard:false}).addTo(seaG)}}
 // puntos calientes: máximos de anomalía (o de temperatura si no hay anomalía)
 const hv=SG.anom||SG.sst,cands=[];
 for(let i=1;i<SG.nla-1;i++)for(let j=1;j<SG.nlo-1;j++){const v=hv[i*SG.nlo+j];if(isNaN(v))continue;let ok=true;for(let a=-1;a<=1&&ok;a++)for(let b=-1;b<=1;b++){if(!a&&!b)continue;const w=hv[(i+a)*SG.nlo+j+b];if(!isNaN(w)&&w>v){ok=false;break}}if(ok)cands.push([v,SG.la0+i*SG.d,SG.lo0+j*SG.d])}
 cands.sort((a,b)=>b[0]-a[0]);const hs=[];for(const c of cands){if(hs.every(h=>Math.hypot(h[1]-c[1],h[2]-c[2])>2.5))hs.push(c);if(hs.length===3)break}
 for(const[v,la,lo]of hs)L.marker([la,lo],{icon:L.divIcon({className:'hot',html:`<i></i><span>${SG.anom?(v>=0?'+':'')+v.toFixed(1)+' °C':v.toFixed(1)+' °C'}</span>`,iconSize:null,iconAnchor:[9,9]}),keyboard:false}).bindTooltip(SG.anom?`Punto caliente: ${v.toFixed(1)} °C sobre lo normal`:`Agua más cálida: ${v.toFixed(1)} °C`).addTo(seaG);
 // estaciones oficiales de IMARPE
 for(const e of MAR?.imarpe?.estaciones||[])L.marker([e.la,e.lo],{icon:L.divIcon({className:'imq',html:`<b>${esc(e.n)}</b> ${e.t==null?'s/d':e.t.toFixed(1)+'°'}${e.dt==null?'':` <em>${e.dt>=0?'+':''}${e.dt.toFixed(1)}</em>`}`,iconSize:null,iconAnchor:[-6,8]}),keyboard:false}).bindTooltip(`IMARPE, estación ${esc(e.n)}: ${e.t==null?'sin dato':e.t.toFixed(1)+' °C'}${e.dt==null?'':`, ${e.dt>=0?'+':''}${e.dt.toFixed(1)} °C sobre lo normal`} (${esc(MAR.imarpe.fecha_datos||'')})`).addTo(seaG);
}
function legend(){
 const l=LAY.leg,cols=l.stops.map(v=>css(LAY.pal(v)));
 $('leg').innerHTML=`<strong>${esc(LAY.n)}</strong><span class="tx"> · ${esc(l.txt)}</span><div class="bar" style="background:linear-gradient(90deg,${cols.join(',')})"></div><div class="tk">${l.lab.map(x=>`<span>${esc(x)}</span>`).join('')}</div>`;
}

// ---------- tarjeta del lugar ----------
let CMODE='h';
const dayfmt=new Intl.DateTimeFormat('es-PE',{weekday:'short',day:'numeric',timeZone:'America/Lima'});
const dkey=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima'}).format(t);
const cap1=x=>x.charAt(0).toUpperCase()+x.slice(1).replace('.','');
function smooth(pts){if(pts.length<2)return'';let d=`M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;for(let i=0;i<pts.length-1;i++){const p0=pts[i-1]||pts[i],p1=pts[i],p2=pts[i+1],p3=pts[i+2]||p2;const c1=[p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6],c2=[p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6];d+=`C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`}return d}
function chart(p){
 if(CMODE==='d')return days(p);
 const n=FR.length,W=640,H=200,L0=30,R0=34,top=22,bot=30,ih=H-top-bot,X=f=>L0+(f+.5)/n*(W-L0-R0),Y=v=>top+ih-v/100*ih;
 const pr=FR.map(F=>F.pr[p.j]),pmax=Math.max(4,...pr),YR=v=>top+ih-v/pmax*ih*.9;
 const pts=FR.map((F,f)=>[X(f),Y(F.idx[p.j])]);
 const yl=v=>Y(v).toFixed(1);
 let s=`<defs><linearGradient id="gr" gradientUnits="userSpaceOnUse" x1="0" y1="${Y(100)}" x2="0" y2="${Y(0)}"><stop offset="0" stop-color="#96144a"/><stop offset=".25" stop-color="#e0412f"/><stop offset=".5" stop-color="#f08a24"/><stop offset=".75" stop-color="#e9c42a"/><stop offset="1" stop-color="#2fae7a"/></linearGradient></defs>`;
 for(const v of[25,50,75])s+=`<line x1="${L0}" x2="${W-R0}" y1="${yl(v)}" y2="${yl(v)}" stroke="currentColor" opacity=".12"/><text x="${L0-4}" y="${(Y(v)+4).toFixed(1)}" font-size="12" text-anchor="end" fill="currentColor" opacity=".55">${v}</text>`;
 // separadores de día y horas
 let prev=null;FR.forEach((F,f)=>{const t=T(f),k=dkey(t),h=+hfmt.format(t);if(k!==prev){prev=k;if(f>0)s+=`<line x1="${(X(f)-(X(1)-X(0))/2).toFixed(1)}" x2="${(X(f)-(X(1)-X(0))/2).toFixed(1)}" y1="${top-16}" y2="${top+ih}" stroke="currentColor" opacity=".3"/>`;s+=`<text x="${(X(f)+2).toFixed(1)}" y="${top-6}" font-size="13" font-weight="600" fill="currentColor">${esc(cap1(dayfmt.format(t)))}</text>`}
  if(h%6===0)s+=`<text x="${X(f).toFixed(1)}" y="${H-10}" font-size="12" text-anchor="middle" fill="currentColor" opacity=".6">${String(h).padStart(2,'0')}h</text>`});
 // lluvia
 const bw=Math.max(2,(W-L0-R0)/n*.55);
 pr.forEach((v,f)=>{if(v>=0.05)s+=`<rect x="${(X(f)-bw/2).toFixed(1)}" y="${YR(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${(top+ih-YR(v)).toFixed(1)}" rx="1.5" fill="#2f7fe0" opacity=".55"/>`});
 s+=`<text x="${W-R0+4}" y="${(YR(pmax)+4).toFixed(1)}" font-size="11" fill="#2f7fe0">${pmax.toFixed(0)} mm</text>`;
 // riesgo
 const d=smooth(pts);
 s+=`<path d="${d}L${pts[n-1][0].toFixed(1)},${Y(0)}L${pts[0][0].toFixed(1)},${Y(0)}Z" fill="url(#gr)" opacity=".22"/><path d="${d}" fill="none" stroke="url(#gr)" stroke-width="3" stroke-linecap="round"/>`;
 // cursor
 const cx=X(TI),cv=FR[TI].idx[p.j];
 s+=`<line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${top}" y2="${top+ih}" stroke="#f2dc3d" stroke-width="2.5"/><circle cx="${cx.toFixed(1)}" cy="${Y(cv).toFixed(1)}" r="6" fill="${lvl(cv)[3]}" stroke="#fff" stroke-width="2"/>`;
 const lx=Math.min(Math.max(cx,L0+40),W-R0-40);
 s+=`<text x="${lx.toFixed(1)}" y="${(Math.max(Y(cv)-12,top+12)).toFixed(1)}" font-size="13" font-weight="700" text-anchor="middle" fill="currentColor">${hfmt.format(T(TI))}h · ${cv}</text>`;
 s+=`<rect class="hit" x="${L0}" y="${top-16}" width="${W-L0-R0}" height="${ih+16}" fill="transparent" style="cursor:crosshair"/>`;
 return `<svg class="ch" viewBox="0 0 ${W} ${H}" data-l="${L0}" data-r="${R0}" data-w="${W}" role="img" aria-label="Riesgo y lluvia hora por hora en las próximas 48 horas">${s}</svg>`;
}
function days(p){
 const g=new Map();FR.forEach((F,f)=>{const k=dkey(T(f));if(!g.has(k))g.set(k,[]);g.get(k).push(f)});
 return `<div class="days">${[...g.values()].map(fs=>{const j=p.j,mx=fs.reduce((b,f)=>FR[f].idx[j]>FR[b].idx[j]?f:b,fs[0]),v=FR[mx].idx[j],L0=lvl(v),rain=fs.reduce((s,f)=>s+FR[f].pr[j],0),st=Math.max(...fs.map(f=>FR[f].storm[j])),pp=Math.max(...fs.map(f=>FR[f].pp[j]||0)),ts=fs.map(f=>D.vars.t2?.[f]?.[j]).filter(x=>x!=null);
  return`<button data-f="${mx}" style="--c:${L0[3]}"><b>${esc(cap1(dayfmt.format(T(fs[0]))))}</b><span class="chip" style="background:${L0[2]}">${L0[1]} · ${v}</span><small>Pico ${hfmt.format(T(mx))}h · tormenta ${Math.round(st*100)}%</small><small>Lluvia ${rain.toFixed(1)} mm · prob. ${Math.round(pp)}%</small>${ts.length?`<small>${Math.round(Math.min(...ts))}° a ${Math.round(Math.max(...ts))} °C</small>`:''}<small style="opacity:.7">${fs.length*(D.meta.paso_h||1)} h de pronóstico</small></button>`}).join('')}</div>`;
}
function phrase(v,pr,pp){
 if(v>=75)return'<strong>Riesgo muy alto</strong> de lluvia fuerte o tormenta eléctrica.';
 if(v>=50)return'<strong>Riesgo alto:</strong> se juntan varios ingredientes para tormentas.';
 if(v>=25)return pr>=1?'<strong>Riesgo moderado</strong>, con lluvia prevista por el modelo.':'<strong>Riesgo moderado:</strong> algunos ingredientes presentes, vale la pena seguirlo.';
 return pr>=1?'Riesgo bajo de tormenta, aunque el modelo prevé algo de lluvia.':'<strong>Tranquilo:</strong> no se esperan tormentas.';
}
function place(){
 const p=SEL;if(!p||!FR.length)return;
 const F=FR[TI],j=p.j,v=F.idx[j],L0=lvl(v),c=p.name?[p.name]:cityNear(p.la,p.lo),dep=DEPS.find(d=>d.pts.includes(j));
 const peak=FR.reduce((b,F2,f)=>F2.idx[j]>b.v?{v:F2.idx[j],f}:b,{v:-1,f:0});
 const rain48=FR.reduce((s,F2)=>s+F2.pr[j],0);
 const rows=IND.map(d=>{const t=thr(d,p.reg,p.la);if(!t)return'';const val=d.id==='anom'?ANOM:d.id==='tsm'?p.tsm:D.vars[d.id]?.[TI]?.[j];const s=F.sc[d.id][j];const st=isNaN(s)?['Sin dato','var(--line)']:s>=1?['Se cumple','var(--r)']:s>=.5?['Cerca','var(--y)']:['Normal','var(--g)'];return`<tr><td>${esc(d.n)}</td><td class="n">${esc(fmt(val,d))}</td><td><span class="chip" style="background:${st[1]}">${st[0]}</span></td></tr>`}).join('');
 $('pbody').innerHTML=`<div><h3>${c?esc(c[0]):'Punto seleccionado'}</h3><div class="meta">${dep?esc(dep.n)+' · ':''}${RN[p.reg]}${p.el!=null?' · '+Math.round(p.el)+' m':''} · ${esc(tl(TI))}</div></div>
 <p class="say">${phrase(v,F.pr[j],F.pp[j])}</p>${D.vars.t2?`<p class="surf">En el suelo: <b>${fmt1(D.vars.t2[TI]?.[j],'°C')}</b> y <b>${fmt0(D.vars.hr2?.[TI]?.[j],'%')}</b> de humedad (la que se siente). En altura, a ~5.5 km: <b>${fmt0(D.vars.hr5?.[TI]?.[j],'%')}</b>.</p>`:''}${ML&&!isNaN(F.ml[j])?`<p class="say" style="font-size:15px">Modelo propio: <strong>${Math.round(F.ml[j]*100)}% de lluvia</strong>${isNaN(F.mt[j])?'':` y ${Math.round(F.mt[j]*100)}% de tormenta`} en esta hora.</p>`:''}
 <div class="now"><div><small>Riesgo</small><b>${v}</b> <span class="chip" style="background:${L0[2]}">${L0[1]}</span></div><div><small>Prob. de lluvia (GFS)</small><b>${isNaN(F.pp[j])?'—':Math.round(F.pp[j])+'%'}</b></div><div><small>Lluvia en ${D.meta.paso_h||1} h</small><b>${F.pr[j].toFixed(1)}</b> mm</div></div>
 <div class="seg" role="group" aria-label="Vista del pronóstico"><button data-m="h" aria-pressed="${CMODE==='h'}">Por horas</button><button data-m="d" aria-pressed="${CMODE==='d'}">Por días</button></div><div class="tl">${chart(p)}<div class="cap">${CMODE==="d"?"":`<span style="--c:#f08a24">Riesgo (0–100)</span><span style="--c:#2f7fe0">Lluvia por hora</span>`}<span>Pico: ${peak.v} el ${esc(tl(peak.f))} · ${rain48.toFixed(1)} mm en 48 h</span></div></div>
 <div class="ingr">${ING.map(i=>{const x=F.g[i.id][j];return`<div><span>${i.n}</span><span class="m"><i style="width:${Math.max(3,x*100)}%;background:${lvl(x*100)[3]}"></i></span><span>${Math.round(x*100)}%</span></div>`}).join('')}</div>
 <details class="tech"><summary>Detalle técnico de este punto</summary><table><thead><tr><th>Indicador</th><th>Valor</th><th>Estado</th></tr></thead><tbody>${rows}</tbody></table></details>`;
 if(selM)selM.setLatLng([p.la,p.lo]);else selM=L.circleMarker([p.la,p.lo],{radius:11,color:'#f2dc3d',weight:4,fill:false,interactive:false}).addTo(map);
}
$('pbody').addEventListener('click',e=>{const m=e.target.closest('.seg button');if(m){CMODE=m.dataset.m;place();return}const b=e.target.closest('[data-f]');if(b){setTime(+b.dataset.f);if(CMODE==='d'){CMODE='h';place()}}});
function chartPick(e){const sv=e.target.closest('svg.ch');if(!sv||!e.target.classList.contains('hit'))return;const r=sv.getBoundingClientRect(),W=+sv.dataset.w,l=+sv.dataset.l,rr=+sv.dataset.r,x=(e.clientX-r.left)/r.width*W,f=Math.floor((x-l)/(W-l-rr)*FR.length);if(f>=0&&f<FR.length&&f!==TI)setTime(f)}
$('pbody').addEventListener('pointerdown',chartPick);$('pbody').addEventListener('pointermove',e=>{if(e.buttons||e.pointerType==='mouse')chartPick(e)});
function select(p,fly,name){if(!p)return;SEL=name?{...p,name}:p;place();if(fly)map.flyTo([p.la,p.lo],Math.max(map.getZoom(),7),{duration:.8})}

// ---------- departamentos ----------
function depsCompute(gj){
 DEPS=gj.features.map(f=>({n:f.properties.n,f,pts:PTS.filter(p=>pipGeom(p.lo,p.la,f.geometry)).map(p=>p.j)}));
 for(const d of DEPS)if(!d.pts.length){const c=L.geoJSON(d.f).getBounds().getCenter();const p=nearest(c.lat,c.lng,2);if(p)d.pts=[p.j]}
}
function depsRender(){
 const rows=DEPS.map(d=>{let best={v:-1,f:0,j:d.pts[0]};FR.forEach((F,f)=>{for(const j of d.pts)if(F.idx[j]>best.v)best={v:F.idx[j],f,j}});return{...d,best}}).sort((a,b)=>b.best.v-a.best.v);
 const hi=rows.filter(r=>r.best.v>=50);
 $('kD').textContent=`${hi.length}/${rows.length}`;$('kDs').textContent=hi.length?'Mayor: '+rows[0].n:'Ninguno';
 $('depsT').textContent=hi.length?`${hi.length} departamento${hi.length>1?'s':''} con riesgo alto en 48 horas`:'Ningún departamento con riesgo alto en 48 horas';
 $('dg').innerHTML=rows.map(r=>{const L0=lvl(r.best.v);return`<button data-d="${esc(r.n)}" style="--c:${L0[3]}"><b>${esc(r.n)}</b><span class="lv">${L0[1]} · ${r.best.v}</span><small>Pico: ${esc(tl(r.best.f))}</small></button>`}).join('');
 const top=rows[0],lc=nearest(-12.046,-77.043),lpk=FR.reduce((b,F)=>Math.max(b,F.idx[lc.j]),0);
 $('headline').textContent=top.best.v>=50?`${top.n} encabeza el riesgo de tormentas en las próximas 48 horas`:`Sin riesgo alto de tormentas en las próximas 48 horas`;
 $('sub').textContent=`${hi.length?hi.map(r=>r.n).slice(0,5).join(', ')+(hi.length>5?' y otros':'')+' con riesgo alto. ':''}Lima ciudad: riesgo ${lvl(lpk)[1].toLowerCase()} como máximo (${lpk}). Toca el mapa o busca tu ciudad.`;
}
$('dg').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=DEPS.find(x=>x.n===b.dataset.d);if(!d)return;
 let best={v:-1,f:0,j:d.pts[0]};FR.forEach((F,f)=>{for(const j of d.pts)if(F.idx[j]>best.v)best={v:F.idx[j],f,j}});
 if(!ENMAPA)return irAlMapa(PTS[best.j].la,PTS[best.j].lo,best.f);
 setTime(best.f);select(PTS[best.j],false);map.flyToBounds(L.geoJSON(d.f).getBounds(),{padding:[30,30],duration:.8});$('map').scrollIntoView({behavior:'smooth',block:'center'})});

// ---------- tiempo ----------
let timer=null;
function setTime(i){TI=clamp(i,0,FR.length-1);$('time').value=TI;$('tlabel').textContent=tl(TI);drawField();place()}
$('time').addEventListener('input',e=>setTime(+e.target.value));
function stop(){clearInterval(timer);timer=null;$('playI').innerHTML='<path d="M4 2l12 7-12 7z" fill="currentColor"/>';$('play').setAttribute('aria-label','Reproducir las próximas 48 horas')}
$('play').addEventListener('click',()=>{if(timer)return stop();$('playI').innerHTML='<rect x="3" y="2" width="4" height="14" fill="currentColor"/><rect x="11" y="2" width="4" height="14" fill="currentColor"/>';$('play').setAttribute('aria-label','Pausar');timer=setInterval(()=>setTime((TI+1)%FR.length),380)});

// ---------- capas ----------
const PUB=LAYERS.slice(0,7);const NPUB=7;
function pills(){$('pills').innerHTML=PUB.filter(l=>(l.id!=='aprendida'||ML)&&(l.id!=='mar_anom'||MAR?.oisst)).map(l=>`<button data-l="${l.id}" aria-pressed="${l.id===LAY.id}">${l.n}</button>`).join('')}
pills();
$('lay').innerHTML='<option value="">— Elige un indicador —</option>'+LAYERS.slice(NPUB).map(l=>`<option value="${l.id}">${esc(l.n)}</option>`).join('');
function setLayer(id){LAY=LAYERS.find(l=>l.id===id&&(id!=='aprendida'||ML)&&(id!=='mar_anom'||MAR?.oisst))||LAYERS[0];for(const b of $('pills').children)b.setAttribute('aria-pressed',b.dataset.l===LAY.id);$('lay').value=LAY.ind?LAY.id:'';legend();drawField();try{localStorage.setItem('tp-lay',LAY.id)}catch(e){}}
$('pills').addEventListener('click',e=>{const b=e.target.closest('button');if(b)setLayer(b.dataset.l)});
$('lay').addEventListener('change',e=>{if(e.target.value){setLayer(e.target.value);$('map').scrollIntoView({behavior:'smooth',block:'center'})}});
$('thrT').innerHTML=`<thead><tr><th>Indicador</th><th>Costa: normal → alerta</th><th>Sierra</th><th>Selva</th><th>Fuente</th></tr></thead><tbody>${IND.map(d=>{const c=r=>{const t=d.T[r];if(!t)return'No aplica';if(t==='tsm')return'Normal por latitud → +2.5 °C';return`${fmt(t[0],d)} → ${fmt(t[1],d)}`};return`<tr><td>${esc(d.n)}</td><td class="n">${c('costa')}</td><td class="n">${c('sierra')}</td><td class="n">${c('selva')}</td><td>${esc(d.src)}</td></tr>`}).join('')}</tbody>`;

// ---------- búsqueda y ubicación ----------
function goCity(name){const c=CITIES.find(x=>x[0].toLowerCase()===String(name).trim().toLowerCase());if(c)select(nearest(c[1],c[2],1.5),true,c[0])}
$('q').addEventListener('change',e=>goCity(e.target.value));
$('q').addEventListener('keydown',e=>{if(e.key==='Enter')goCity(e.target.value)});
$('geo').addEventListener('click',()=>{
 const fail=()=>{$('geo').textContent='Ubicación no disponible';setTimeout(()=>$('geo').textContent='Cerca de mí',2500)};
 try{navigator.geolocation.getCurrentPosition(pos=>{const p=nearest(pos.coords.latitude,pos.coords.longitude,1.5);p?select(p,true):fail()},fail,{timeout:8000})}catch(e){fail()}
});
map.on('click',e=>{const p=nearest(e.latlng.lat,e.latlng.lng,0.6);if(!p)return;select(p,false);
 const F=FR[TI],v=F.idx[p.j],c=cityNear(p.la,p.lo);
 L.popup({maxWidth:240}).setLatLng(e.latlng).setContent(`<div class="pop"><b>${c?esc(c[0]):'Este punto'}: riesgo ${lvl(v)[1].toLowerCase()} (${v})</b>Lluvia en ${D.meta.paso_h||1} h: ${F.pr[p.j].toFixed(1)} mm · Tormenta: ${Math.round(F.storm[p.j]*100)}%<br><a href="#place">Ver las próximas 48 h</a></div>`).openOn(map)});

// ---------- El Niño y fuentes ----------
function nino(){
 const a=ANOM;if(a==null){$('nBig').textContent='Sin dato';$('nTxt').textContent='No se pudo leer el índice de NOAA en la última actualización.';return}
 const cat=a>=3?'Cálido extraordinario':a>=1.7?'Cálido fuerte':a>=1?'Cálido moderado':a>=0.4?'Cálido débil':a<=-1?'Frío':'Neutro';
 $('nBig').textContent=(a>=0?'+':'−')+Math.abs(a).toFixed(1)+' °C';
 $('nTxt').textContent=`${cat}. Semana del ${semana(D.meta.nino12.semana)}, según NOAA.`;
 $('nPin').style.left=clamp((a+2.4)/7.4,0,1)*100+'%';
}
const SRC=[
 ['GFS (NOAA) vía Open-Meteo','CAPE, Lifted Index, CIN, agua precipitable, temperatura, rocío, humedad y viento por niveles; lluvia y su probabilidad','Mapa','https://open-meteo.com/en/docs'],
 ['Open-Meteo Marine','Temperatura superficial del mar frente a la costa','Mapa','https://open-meteo.com/en/docs/marine-weather-api'],
 ['NOAA Climate Prediction Center','Anomalía semanal de TSM en la región Niño 1+2','Mapa','https://www.cpc.ncep.noaa.gov/data/indices/'],
 ['aviationweather.gov (NOAA)','METAR de 23 aeropuertos del Perú: lluvia y tormentas observadas, para verificar y entrenar','Aprendizaje','https://aviationweather.gov/data/api/'],
 ['IMARPE: Boletín Diario Oceanográfico','Temperatura y anomalía diarias del mar en 12 estaciones costeras (fuente oficial del Perú)','Mapa','https://repositorio.imarpe.gob.pe'],
 ['NOAA OISST v2.1 (ERDDAP)','Temperatura del mar y su anomalía cada 0.25°, para isotermas y puntos calientes','Mapa','https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21NrtAgg_LonPM180.html'],
 ['INEI (vía peru-geojson)','Límites de los 25 departamentos','Mapa','https://github.com/juaneladio/peru-geojson'],
 ['SENAMHI','Avisos meteorológicos oficiales del Perú','Oficial','https://www.senamhi.gob.pe'],
 ['ENFEN','Comunicados oficiales sobre El Niño costero e ICEN','Oficial','https://www.gob.pe/enfen'],
 ['GOES-East GLM (NOAA)','Rayos detectados por satélite, para comprobar aciertos','Validación','https://www.star.nesdis.noaa.gov/goes/'],
 ['NASA GPM IMERG','Lluvia observada por satélite cada 30 minutos','Validación','https://gpm.nasa.gov/data/imerg'],
 ['Copernicus ERA5','Reanálisis desde 1940 para calibrar umbrales con 1998, 2017 o 2023','Calibración','https://cds.climate.copernicus.eu']
];
$('srcT').innerHTML=SRC.map(([n,q,u,l])=>`<tr><td><strong>${n}</strong></td><td>${q}</td><td><span class="tag${u==='Mapa'||u==='Aprendizaje'?'':' v'}">${u}</span></td><td><a href="${l}">${l.replace('https://','').replace(/\/$/,'')}</a></td></tr>`).join('');

// ---------- aprendizaje ----------
const stG=L.layerGroup().addTo(map);
const dfmt=new Intl.DateTimeFormat('es-PE',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/Lima'});
const dl=s=>{try{return dfmt.format(new Date(s))}catch(e){return String(s)}};
function learn(){
 stG.clearLayers();
 const E=EST;
 if(!E){$('lT').textContent='El aprendizaje empieza con la próxima actualización';$('lS').innerHTML='';for(const id of['lB','lR','lW','lH','lC'])$(id).innerHTML='<div class="empty">Todavía no hay datos de aprendizaje.</div>';$('lN').innerHTML='';$('lE').innerHTML='';return}
 const m=E.modelos||{},ll=m.lluvia||{},ts=m.tormenta||{},n=E.n_muestras||0,need=Math.max(0,200-n);
 $('lT').textContent=ll.activo?`El modelo propio ya le gana a GFS en lluvia (error ${ll.eval.modelo.toFixed(2)} contra ${ll.eval.gfs.toFixed(2)})`:ll.eval?`El modelo propio todavía no le gana a GFS (error ${ll.eval.modelo.toFixed(2)} contra ${ll.eval.gfs.toFixed(2)}); sigue aprendiendo`:`Aprendiendo: ${n} casos verificados, faltan ${need} para el primer entrenamiento`;
 $('lS').innerHTML=[['Casos verificados',n],['Esperando verificación',E.pendientes??0],['Desde',E.desde?dl(E.desde):'—'],['Última revisión',E.actualizado?dl(E.actualizado):'—'],['Modelo de lluvia',ll.activo?'activo':'aprendiendo'],['Modelo de tormenta',ts.activo?'activo':'aprendiendo']].map(([k,v])=>`<span>${k}: <b>${esc(v)}</b></span>`).join('');
 // barras de error
 const bars=(ev,t,q)=>{if(!ev)return'';const it=[['Modelo propio',ev.modelo,'#173b6c'],['GFS (prob. lluvia)',ev.gfs,'#2f7fe0'],['Índice de reglas',ev.regla,'#f08a24'],['Climatología',ev.clima,'#9fb4b8']];const mx=Math.max(...it.map(x=>x[1]||0),0.01);return`<p style="margin:8px 0 4px;font-weight:600">${t} · ${ev.n_test} casos de prueba, ${q} en ${Math.round(ev.base*100)}%</p><div class="bars">${it.map(([k,v,c])=>`<div><span>${k}</span><span class="m"><i style="width:${(v/mx*100).toFixed(1)}%;background:${c}"></i></span><b>${v}</b></div>`).join('')}</div>`};
 $('lB').innerHTML=ll.eval?bars(ll.eval,'Lluvia','llovió')+bars(ts.eval,'Tormenta','hubo tormenta'):`<div class="empty">Se necesitan al menos 200 casos verificados con lluvias y días secos para comparar. Van ${n}. Con 23 aeropuertos y dos plazos por corrida, eso toma unos dos días.</div>`;
 // fiabilidad
 const fb=ll.fiabilidad||[];
 if(fb.length){const W=320,H=240,P=44,X=v=>P+v*(W-P-22),Y=v=>H-P-v*(H-P-10);let g=`<line x1="${X(0)}" y1="${Y(0)}" x2="${X(1)}" y2="${Y(1)}" stroke="currentColor" opacity=".35" stroke-dasharray="4 4"/>`;
  for(const t of[0,.5,1])g+=`<text x="${X(t)}" y="${H-12}" font-size="12" fill="currentColor" opacity=".7" text-anchor="middle">${t*100}%</text><text x="${P-6}" y="${Y(t)+4}" font-size="12" fill="currentColor" opacity=".7" text-anchor="end">${t*100}%</text>`;
  for(const[f,c]of[['gfs','#2f7fe0'],['modelo','#173b6c']]){const pts=fb.filter(b=>b.f===f).map(b=>[X((b.b+.5)/10),Y(b.obs),b.n]);if(!pts.length)continue;g+=`<polyline points="${pts.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ')}" fill="none" stroke="${c}" stroke-width="2.5"/>`+pts.map(p=>`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${Math.min(9,3+Math.sqrt(p[2])/2).toFixed(1)}" fill="${c}"><title>${p[2]} casos</title></circle>`).join('')}
  $('lR').innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Diagrama de fiabilidad">${g}</svg><div class="tl"><div class="cap"><span style="--c:#173b6c">Modelo propio</span><span style="--c:#2f7fe0">GFS</span><span>Horizontal: probabilidad dicha · vertical: frecuencia real</span></div></div>`}
 else $('lR').innerHTML='<div class="empty">Aparece con el primer entrenamiento.</div>';
 // pesos
 const pw=ll.peso,nm=E.rasgos||[];
 if(pw){const it=pw.map((v,i)=>[nm[i],v]).slice(1).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])).slice(0,10);const mx=Math.max(...it.map(x=>Math.abs(x[1])),0.01);
  $('lW').innerHTML=`<div class="bars wts">${it.map(([k,v])=>{const w=Math.abs(v)/mx*50;return`<div><span>${esc(k)}</span><span class="m"><i style="left:${v>=0?50:50-w}%;width:${w.toFixed(1)}%;height:100%;background:${v>=0?'#2f7fe0':'#f08a24'}"></i></span><b>${v>0?'+':''}${v}</b></div>`}).join('')}</div>`}
 else $('lW').innerHTML='<div class="empty">Aparece con el primer entrenamiento.</div>';
 // historial
 const hs=(E.historial||[]).filter(h=>h.n>0);
 if(hs.length){const W=340,H=200,P=30,mx=Math.max(...hs.flatMap(h=>[h.regla,h.gfs,h.modelo].filter(x=>x!=null)),0.05),bw=(W-P)/hs.length;let g='';
  hs.forEach((h,i)=>{[['gfs','#2f7fe0'],['regla','#f08a24'],['modelo','#173b6c']].forEach(([k,c],q)=>{const v=h[k];if(v==null)return;const hh=v/mx*(H-P-10);g+=`<rect x="${(P+i*bw+q*bw/3.4+1).toFixed(1)}" y="${(H-P-hh).toFixed(1)}" width="${(bw/3.6).toFixed(1)}" height="${hh.toFixed(1)}" fill="${c}"><title>${esc(h.dia)} · ${k}: ${v}</title></rect>`});if(i%Math.ceil(hs.length/6)===0)g+=`<text x="${(P+i*bw).toFixed(1)}" y="${H-10}" font-size="12" fill="currentColor" opacity=".7">${esc(h.dia.slice(5))}</text>`});
  $('lH').innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Error diario">${g}</svg><div class="tl"><div class="cap"><span style="--c:#173b6c">Modelo propio</span><span style="--c:#2f7fe0">GFS</span><span style="--c:#f08a24">Reglas</span></div></div>`}
 else $('lH').innerHTML='<div class="empty">Se llena a medida que se verifican pronósticos.</div>';
 // casos
 const cs=E.ultimos_casos||[],sn=c=>(E.estaciones||[]).find(e=>e.icao===c)?.n||c;
 $('lC').innerHTML=cs.length?`<table class="cases stack"><thead><tr><th>Lugar</th><th>Hora</th><th>Dijimos</th><th>GFS</th><th>Pasó</th></tr></thead><tbody>${cs.map(c=>`<tr><td>${esc(sn(c.st))}</td><td>${esc(dl(c.valid))} · a ${c.lead} h</td><td class="n">${Math.round(c.p_nuestra*100)}%</td><td class="n">${Math.round(c.p_gfs)}%</td><td>${c.tormenta?'Tormenta':c.llovio?'Llovió':'Seco'}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">Todavía no hay casos verificados.</div>';
 const bt=E.bitacora||[];
 $('lN').innerHTML=bt.length?bt.slice(0,8).map(b=>`<li><small>${esc(dl(b.t))}</small>${esc(b.texto)}</li>`).join(''):'<li>La primera nota llega cuando haya casos verificados para revisar.</li>';
 const es=E.estaciones||[];
 $('lE').innerHTML=`<thead><tr><th>Aeropuerto</th><th>Casos</th><th>Aciertos</th><th>Falsas alarmas</th><th>Fallos</th><th>Con lluvia</th><th>Con tormenta</th></tr></thead><tbody>${es.map(e=>`<tr><td>${esc(e.n)} <small style="color:var(--mut)">${esc(e.icao)}</small></td><td class="n">${e.casos}</td><td class="n">${e.aciertos}</td><td class="n">${e.falsas}</td><td class="n">${e.fallos}</td><td class="n">${e.llovio}</td><td class="n">${e.tormentas}</td></tr>`).join('')}</tbody>`;
 for(const e of es){const ok=e.casos?(e.aciertos+e.correctos)/e.casos:null;
  L.circleMarker([e.la,e.lo],{radius:6,color:'#061d24',weight:2,fillColor:ok==null?'#ffffff':ok>=.75?'#2fae7a':ok>=.5?'#e9c42a':'#e0412f',fillOpacity:1}).bindTooltip(`<b>${esc(e.n)}</b> (${esc(e.icao)})<br>${e.casos?`${Math.round(ok*100)}% de aciertos en 7 días`:'Esperando primeros casos'}`).addTo(stG)}
}

// ---------- pronóstico por zonas ----------
const ICO={sol:'<svg viewBox="0 0 52 52" width="52" height="52" aria-hidden="true"><circle cx="26" cy="26" r="10" fill="#f2b632"/><g stroke="#f2b632" stroke-width="3.5" stroke-linecap="round">'+[0,45,90,135,180,225,270,315].map(a=>{const r=a*Math.PI/180;return`<line x1="${26+15*Math.cos(r)}" y1="${26+15*Math.sin(r)}" x2="${26+21*Math.cos(r)}" y2="${26+21*Math.sin(r)}"/>`}).join('')+'</g></svg>',
 nube:'<svg viewBox="0 0 52 52" width="52" height="52" aria-hidden="true"><circle cx="19" cy="20" r="8" fill="#f2b632"/><path d="M14 38a8 8 0 0 1 1-16 11 11 0 0 1 21 3 7 7 0 0 1 1 13z" fill="#9fb4b8"/></svg>',
 lluvia:'<svg viewBox="0 0 52 52" width="52" height="52" aria-hidden="true"><path d="M12 30a8 8 0 0 1 1-16 11 11 0 0 1 21 3 7 7 0 0 1 1 13z" fill="#7d93a0"/><g stroke="#2f7fe0" stroke-width="3" stroke-linecap="round"><line x1="17" y1="35" x2="14" y2="43"/><line x1="26" y1="35" x2="23" y2="45"/><line x1="35" y1="35" x2="32" y2="43"/></g></svg>',
 tormenta:'<svg viewBox="0 0 52 52" width="52" height="52" aria-hidden="true"><path d="M12 30a8 8 0 0 1 1-16 11 11 0 0 1 21 3 7 7 0 0 1 1 13z" fill="#4a5a68"/><path d="M27 29l-7 11h6l-3 9 10-13h-6l3-7z" fill="#f2dc3d"/><g stroke="#2f7fe0" stroke-width="3" stroke-linecap="round"><line x1="15" y1="35" x2="13" y2="41"/><line x1="38" y1="35" x2="36" y2="41"/></g></svg>'};
const ZN=[['norte','Norte',la=>la>-8],['centro','Centro',la=>la<=-8&&la>-13],['sur','Sur',la=>la<=-13]],RG=[['costa','Costa'],['sierra','Sierra'],['selva','Selva']];
let ZDAY=0;
const momento=h=>h<6?'de madrugada':h<12?'por la mañana':h<18?'por la tarde':'por la noche';
const pct=(a,q)=>{if(!a.length)return 0;const b=[...a].sort((x,y)=>x-y);return b[Math.min(b.length-1,Math.floor(q*b.length))]};
function zonas(){
 const dias=[];FR.forEach((F,f)=>{const k=dkey(T(f));let d=dias.find(x=>x.k===k);if(!d){d={k,fs:[]};dias.push(d)}d.fs.push(f)});
 const ds=dias.filter(d=>d.fs.length>=6).slice(0,2);if(!ds.length)return;ZDAY=Math.min(ZDAY,ds.length-1);
 $('zDay').innerHTML=ds.map((d,i)=>`<button data-i="${i}" aria-pressed="${i===ZDAY}">${i===0&&d.k===dkey(new Date())?'Hoy':cap1(dayfmt.format(T(d.fs[0])))}</button>`).join('');
 const fs=ds[ZDAY].fs;
 $('zG').innerHTML=RG.map(([rg,rn])=>`<div class="zcol"><h3>${rn}</h3>${ZN.map(([zn,zl,inz])=>{
  const pts=PTS.filter(p=>p.reg===rg&&inz(p.la));if(!pts.length)return'';
  const storm=[],idx=[],rain=[];let best={v:-1,f:fs[0]};
  for(const p of pts){let r=0,sm=0;for(const f of fs){r+=FR[f].pr[p.j];sm=Math.max(sm,FR[f].storm[p.j]);if(FR[f].idx[p.j]>best.v)best={v:FR[f].idx[p.j],f,p}}rain.push(r);storm.push(sm);idx.push(Math.max(...fs.map(f=>FR[f].idx[p.j])))}
  const s9=pct(storm,.9),i9=pct(idx,.9),rm=rain.reduce((a,b)=>a+b,0)/rain.length,r9=pct(rain,.9);
  const ic=s9>=.5?'tormenta':r9>=1?'lluvia':i9>=25?'nube':'sol';
  const txt=ic==='tormenta'?`Tormentas probables ${momento(+hfmt.format(T(best.f)))}`:ic==='lluvia'?`Lluvias, hasta ${r9.toFixed(0)} mm en algunos puntos`:ic==='nube'?'Algunos ingredientes de tormenta presentes':'Sin tormentas a la vista';
  const L0=lvl(i9);
  return`<button class="zc" data-la="${best.p?.la??pts[0].la}" data-lo="${best.p?.lo??pts[0].lo}" data-f="${best.f}">${ICO[ic]}<span><b>${rn} ${zl.toLowerCase()}</b><span><i class="lv" style="--c:${L0[3]}"></i>Riesgo ${L0[1].toLowerCase()} (${i9}) · ${txt}</span><span>Lluvia media ${rm.toFixed(1)} mm en el día</span></span></button>`}).join('')}</div>`).join('');
}
$('zDay').addEventListener('click',e=>{const b=e.target.closest('button');if(b){ZDAY=+b.dataset.i;zonas()}});
const ENMAPA=document.body.dataset.page==='mapa';
function irAlMapa(la,lo,f){try{localStorage.setItem('tp-ir',JSON.stringify({la,lo,t:D.meta.horas[f]}))}catch(e){}location.href='mapa.html'}
$('zG').addEventListener('click',e=>{const b=e.target.closest('.zc');if(!b)return;if(!ENMAPA)return irAlMapa(+b.dataset.la,+b.dataset.lo,+b.dataset.f);const p=nearest(+b.dataset.la,+b.dataset.lo,1);setTime(+b.dataset.f);select(p,true);$('map').scrollIntoView({behavior:'smooth',block:'center'})});

// ---------- mapa: valor al pasar el mouse, teclado, "Ahora" ----------
const tip=L.tooltip({direction:'top',offset:[0,-8],className:'mtip',opacity:1});
let raf=0;
if(matchMedia('(pointer:fine)').matches)map.on('mousemove',e=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;if(LAY.sea||!FR.length){map.closeTooltip(tip);return}const p=nearest(e.latlng.lat,e.latlng.lng,0.4);if(!p){map.closeTooltip(tip);return}
 const F=FR[TI],j=p.j,c=cityNear(p.la,p.lo);let v;
 if(LAY.id==='riesgo')v=`Riesgo ${F.idx[j]} (${lvl(F.idx[j])[1].toLowerCase()})`;else if(LAY.id==='lluvia')v=`Lluvia ${F.pr[j].toFixed(1)} mm/h · prob. ${isNaN(F.pp[j])?'—':Math.round(F.pp[j])+'%'}`;else if(LAY.id==='tormenta')v=`Tormenta ${Math.round(F.storm[j]*100)}%`;else if(LAY.id==='rayos'){const c=D.vars.cape?.[TI]?.[j]??0,pr=D.vars.pr?.[TI]?.[j]??0;v=`CAPE ${Math.round(c)} J/kg × lluvia ${pr.toFixed(1)} mm/h = ${Math.round(c*pr)}`}else if(LAY.id==='aprendida')v=`Modelo propio: ${Math.round(F.ml[j]*100)}% de lluvia`;else if(LAY.id==='t2')v=`${fmt1(D.vars.t2?.[TI]?.[j],'°C')}`;else if(LAY.id==='hr2')v=`Humedad ${fmt0(D.vars.hr2?.[TI]?.[j],'%')}`;else if(LAY.ind){const d=LAY.ind,val=d.id==='tsm'?p.tsm:D.vars[d.id]?.[TI]?.[j];v=`${d.n}: ${fmt(val,d)}`}else v='';
 tip.setLatLng(e.latlng).setContent(`<b>${c?esc(c[0]):RN[p.reg]}</b><br>${esc(v)}`);if(!map.hasLayer(tip))tip.addTo(map)})});
map.on('mouseout',()=>map.closeTooltip(tip));
document.addEventListener('keydown',e=>{if(e.target.closest('input,textarea,select'))return;if(e.key==='ArrowRight'){setTime(TI+1);e.preventDefault()}else if(e.key==='ArrowLeft'){setTime(TI-1);e.preventDefault()}});
$('now').addEventListener('click',()=>{stop();setTime(startFrame())});

// ---------- lectura: para todos / experto ----------
function setReader(m,save){m=m==='experto'?'experto':'publico';document.body.dataset.mode=m;if(m==='experto')stG.addTo(map);else map.removeLayer(stG);for(const b of document.querySelectorAll('.mode button'))b.setAttribute('aria-pressed',b.dataset.m===m);
 if(save){try{localStorage.setItem('tp-modo',m)}catch(e){}}
 if(m==='publico'&&(LAY.ind||['t2','hr2'].includes(LAY.id)))setLayer('riesgo');setTimeout(()=>map.invalidateSize(),50)}
for(const b of document.querySelectorAll('.mode button'))b.addEventListener('click',()=>setReader(b.dataset.m,true));
document.body.dataset.mode='experto';if(document.body.dataset.page==='mapa')stG.addTo(map);else map.removeLayer(stG);

// ---------- cabecera del boletín ----------
const efmt=new Intl.DateTimeFormat('es-PE',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'America/Lima'});
const hm=new Intl.DateTimeFormat('es-PE',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/Lima'});
const MES={JAN:0,FEB:1,MAR:2,APR:3,MAY:4,JUN:5,JUL:6,AUG:7,SEP:8,OCT:9,NOV:10,DEC:11},MN=['ene','feb','mar','abr','may','jun','jul','ago','set','oct','nov','dic'];
const semana=s=>{const m=/^(\d{2})([A-Z]{3})(\d{4})$/.exec(s||'');return m?`${+m[1]} ${MN[MES[m[2]]]} ${m[3]}`:(s||'—')};
const fdia=s=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||'');return m?`${+m[3]} ${MN[+m[2]-1]}`:(s||'')};
function banner(){
 const g=new Date(D.meta.generado);$('edicion').textContent=`Edición del ${efmt.format(g)} · pronóstico GFS actualizado a las ${hm.format(g)}`;
 const a=ANOM;
 if(a!=null){const cat=a>=3?'Niño costero extraordinario':a>=1.7?'Niño costero fuerte':a>=1?'Niño costero moderado':a>=0.4?'Niño costero débil':a<=-1?'Condiciones frías (La Niña costera)':'Condiciones neutras';
  $('nState').textContent=cat;$('kN').textContent=(a>=0?'+':'−')+Math.abs(a).toFixed(1)+' °C';$('kNs').textContent=`Semana del ${semana(D.meta.nino12?.semana)}`;
  $('nNote').textContent='Categorías del índice costero de ENFEN, aplicadas a la anomalía semanal';}
 const es=(MAR?.imarpe?.estaciones||[]).filter(e=>e.dt!=null);
 if(es.length){const t=es.reduce((b,e)=>e.dt>b.dt?e:b);$('kM').textContent='+'+t.dt.toFixed(1)+' °C';$('kMs').textContent=`${t.n}, ${fdia(MAR.imarpe.fecha_datos)}`;
  const c=MAR.imarpe.estaciones.find(e=>e.n==='Callao');if(c&&c.t!=null){$('kC').textContent=c.t.toFixed(1)+' °C';$('kCs').textContent=c.dt==null?'':`${c.dt>=0?'+':''}${c.dt.toFixed(1)} °C sobre lo normal`}}
}

// ---------- mar por dentro (Copernicus) ----------
let PROF=null;
function deep(){
 const P=PROF,el=$('pBody');
 if(!P||!P.seccion){el.innerHTML=`<div class="setup"><strong>Esta sección se activa en la versión web publicada en GitHub.</strong> Usa tu cuenta gratuita de Copernicus Marine, guardada como secreto del repositorio para que nadie más la vea:<ol><li>En tu repositorio de GitHub: Settings → Secrets and variables → Actions → New repository secret.</li><li>Crea <code>COPERNICUSMARINE_SERVICE_USERNAME</code> con tu usuario y <code>COPERNICUSMARINE_SERVICE_PASSWORD</code> con tu contraseña.</li><li>En la siguiente actualización automática aparece aquí el corte del mar hasta 500 m y la profundidad de las isotermas.</li></ol></div>`;return}
 const lats=P.lats,pr=P.prof,nd=pr.length,nl=lats.length,W=720,H=330,L0=46,R0=10,T0=14,B0=34,zmax=pr[nd-1];
 const X=j=>L0+j/(nl-1)*(W-L0-R0),Yz=z=>T0+z/zmax*(H-T0-B0);
 const Yi=i=>{const k=Math.max(0,Math.min(nd-2,Math.floor(i))),t=i-k;return Yz(pr[k]+t*(pr[k+1]-pr[k]))};
 const vals=P.seccion.flat().map(v=>v==null?NaN:v);
 // ráster
 const cw=360,chh=160,c=document.createElement('canvas');c.width=cw;c.height=chh;const ctx=c.getContext('2d'),img=ctx.createImageData(cw,chh);
 for(let y=0;y<chh;y++){const z=y/(chh-1)*zmax;let k=0;while(k<nd-2&&pr[k+1]<z)k++;const tz=clamp((z-pr[k])/(pr[k+1]-pr[k]),0,1);
  for(let x=0;x<cw;x++){const fj=x/(cw-1)*(nl-1),j=Math.min(nl-2,Math.floor(fj)),tj=fj-j;const g=(i,jj)=>vals[i*nl+jj];
   const q=[[g(k,j),(1-tz)*(1-tj)],[g(k,j+1),(1-tz)*tj],[g(k+1,j),tz*(1-tj)],[g(k+1,j+1),tz*tj]].filter(v=>!isNaN(v[0]));if(!q.length)continue;
   const ws=q.reduce((s,v)=>s+v[1],0);if(!ws)continue;const v=q.reduce((s,v)=>s+v[0]*v[1],0)/ws,col=P_SST(v);if(!col)continue;const o=(y*cw+x)*4;img.data[o]=col[0];img.data[o+1]=col[1];img.data[o+2]=col[2];img.data[o+3]=255}}
 ctx.putImageData(img,0,0);
 let g=`<image href="${c.toDataURL()}" x="${L0}" y="${T0}" width="${W-L0-R0}" height="${H-T0-B0}" preserveAspectRatio="none"/>`;
 const fin=vals.filter(v=>!isNaN(v)),lv=[];for(let v=Math.ceil(Math.min(...fin));v<=Math.floor(Math.max(...fin));v++)lv.push(v);
 const cs=contours({nla:nd,nlo:nl,la0:0,lo0:0,d:1},vals,lv);
 for(const v of lv){const key=v===15||v===20,segs=cs[v];if(!segs.length)continue;
  g+=`<path d="${segs.map(([a,b])=>`M${X(a[1]).toFixed(1)},${Yi(a[0]).toFixed(1)}L${X(b[1]).toFixed(1)},${Yi(b[0]).toFixed(1)}`).join('')}" stroke="${key?'#061d24':'#ffffff'}" stroke-width="${key?2.4:.7}" opacity="${key?1:.6}" fill="none"/>`;
  if(key){const sg=segs.reduce((b,s)=>s[0][1]>b[0][1]?s:b,segs[0]);g+=`<text x="${(X(sg[0][1])-4).toFixed(1)}" y="${(Yi(sg[0][0])-5).toFixed(1)}" font-size="13" font-weight="800" text-anchor="end" fill="#061d24" paint-order="stroke" stroke="#ffffffcc" stroke-width="3">${v} °C</text>`}}
 for(const z of[0,50,100,200,300,400,500].filter(z=>z<=zmax))g+=`<text x="${L0-6}" y="${(Yz(z)+4).toFixed(1)}" font-size="12" text-anchor="end" fill="currentColor" opacity=".7">${z} m</text>`;
 for(const p of P.puertos){const j=lats.findIndex(l=>l<=p.la);if(j<0)continue;g+=`<line x1="${X(j)}" x2="${X(j)}" y1="${H-B0}" y2="${H-B0+6}" stroke="currentColor"/><text x="${X(j)}" y="${H-10}" font-size="12" text-anchor="middle" fill="currentColor">${esc(p.n)}</text>`}
 const z15=P.puertos.filter(p=>p.z15!=null),deepest=z15.length?z15.reduce((b,p)=>p.z15>b.z15?p:b):null;
 if(deepest)$('pT').textContent=`El agua de 15 °C está hasta ${Math.round(deepest.z15)} m de profundidad (${deepest.n})`;
 el.innerHTML=`<div class="dgrid"><div class="sec"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Corte de temperatura del mar a lo largo de la costa">${g}</svg><p style="font-size:13px;color:var(--mut);margin:6px 0 0">Corte frente a la costa, sobre el primer punto con agua de más de 400 m de fondo, de norte (izquierda) a sur (derecha). Líneas negras: isotermas de 15 y 20 °C. ${esc(P.fuente)}, ${esc(P.fecha)}.</p></div>
 <div><div class="ports"><div class="h"><span>Frente a</span><span>Isoterma 15 °C</span><span>Isoterma 20 °C</span><span>A 50 m</span></div>${P.puertos.map(p=>`<div><span>${esc(p.n)}</span><span>${p.z15==null?'—':Math.round(p.z15)+' m'}</span><span>${p.z20==null?'—':Math.round(p.z20)+' m'}</span><span>${p.t50==null?'—':p.t50.toFixed(1)+' °C'}</span></div>`).join('')}</div>
 <p style="font-size:14px;color:var(--mut)">En años normales, frente a la costa central la isoterma de 15 °C suele estar a menos de 50 m, por el afloramiento de agua fría. Si aparece mucho más honda, el calor de El Niño llegó a capas profundas y tarda más en irse.</p></div></div>`;
}

// ---------- sección del mar ----------
function seaSection(){
 const im=MAR?.imarpe,es=(im?.estaciones||[]);
 $('sMapA').hidden=!MAR?.oisst;
 if(!es.length){$('sB').innerHTML='<div class="empty" style="background:#0e4352;color:#c4e0dc">Todavía no hay datos de IMARPE. Llegan con la próxima actualización.</div>';$('sQ').innerHTML='';$('sF').textContent='';return}
 const top=es.filter(e=>e.dt!=null).sort((a,b)=>b.dt-a.dt)[0];
 if(top)$('sT').textContent=top.dt>=1?`El mar está hasta ${top.dt.toFixed(1)} °C más caliente de lo normal (${top.n})`:'El mar frente al Perú, según IMARPE';
 const mx=Math.max(4,...es.map(e=>Math.abs(e.dt||0)));
 $('sB').innerHTML=es.map(e=>{const c=e.dt==null?'#557':e.dt>=6?'#b3162a':e.dt>=3?'#e0412f':e.dt>=1?'#f08a24':e.dt>-1?'#9fb4b8':'#2f7fe0';return`<div><span>${esc(e.n)}</span><span>${e.t==null?'s/d':e.t.toFixed(1)+'°'}</span><span class="m"><i style="width:${e.dt==null?0:Math.max(2,Math.abs(e.dt)/mx*100)}%;background:${c}"></i></span><b>${e.dt==null?'—':(e.dt>=0?'+':'')+e.dt.toFixed(1)}</b></div>`}).join('');
 $('sF').innerHTML=`Datos del ${esc(fdia(im.fecha_datos||im.publicado||''))} · <a href="${esc(im.pagina||im.url)}">${esc(im.boletin||'Boletín Diario Oceanográfico')}</a>, IMARPE. Norte arriba, sur abajo; en grados sobre lo normal.`;
 $('sQ').innerHTML=im.diagnostico?`<blockquote class="quote">${esc(im.diagnostico)}<small>Diagnóstico del Boletín Diario Oceanográfico de IMARPE (reproducido citando la fuente, como indica el boletín).</small></blockquote>`:'';
}

// ---------- portada ----------
function hoy(){
 const el=document.getElementById('hoy');if(!el||!FR.length)return;
 const k0=dkey(T(startFrame())),fs=FR.map((F,f)=>f).filter(f=>dkey(T(f))===k0&&f>=startFrame());if(!fs.length)return;
 el.innerHTML=RG.map(([rg,rn])=>{
  let worst=null;
  for(const[zn,zl,inz]of ZN){const pts=PTS.filter(p=>p.reg===rg&&inz(p.la));if(!pts.length)continue;
   const idx=[],st=[],rain=[];let pk={v:-1,f:fs[0]};
   for(const p of pts){let r=0,sm=0,mx=0;for(const f of fs){r+=FR[f].pr[p.j];sm=Math.max(sm,FR[f].storm[p.j]);mx=Math.max(mx,FR[f].idx[p.j]);if(FR[f].idx[p.j]>pk.v)pk={v:FR[f].idx[p.j],f}}idx.push(mx);st.push(sm);rain.push(r)}
   const z={zl,i9:pct(idx,.9),s9:pct(st,.9),r9:pct(rain,.9),f:pk.f};if(!worst||z.i9>worst.i9)worst=z}
  if(!worst)return'';
  const ic=worst.s9>=.5?'tormenta':worst.r9>=1?'lluvia':worst.i9>=25?'nube':'sol',L0=lvl(worst.i9);
  const txt=ic==='tormenta'?`Tormentas probables ${momento(+hfmt.format(T(worst.f)))}, sobre todo en el ${worst.zl.toLowerCase()}.`:ic==='lluvia'?`Lluvias en el ${worst.zl.toLowerCase()}, hasta ${worst.r9.toFixed(0)} mm en algunos puntos.`:ic==='nube'?`Algunos ingredientes de tormenta en el ${worst.zl.toLowerCase()}.`:'Sin tormentas a la vista.';
  return`<a class="hc" href="pronostico.html" style="--c:${L0[3]}">${ICO[ic]}<div><small>${rn}</small><b>${L0[1]} · ${worst.i9}</b><p>${txt}</p></div></a>`}).join('');
}
function portada(){
 if(document.body.dataset.page!=='inicio')return;
 const es=(MAR?.imarpe?.estaciones||[]).filter(e=>e.dt!=null),top=es.length?es.reduce((b,e)=>e.dt>b.dt?e:b):null;
 if(top&&top.dt>=1){$('cTitle').textContent=`El mar peruano está hasta ${top.dt.toFixed(1)} °C más caliente de lo normal`;
  $('cSub').textContent=`El máximo se registra en ${top.n}, según las estaciones costeras de IMARPE (${fdia(MAR.imarpe.fecha_datos||'')}). Sigue aquí cómo ese calor alimenta las lluvias y tormentas en todo el país, hora por hora.`}
 else if(ANOM!=null)$('cTitle').textContent=`El mar en la región Niño 1+2 está ${ANOM>=0?'+':'−'}${Math.abs(ANOM).toFixed(1)} °C respecto a lo normal`;
 $('cNote').textContent='Fondo: temperatura del mar frente al Perú y estaciones costeras de IMARPE, con los datos de esta edición.';
 hoy();heroAnim();
}
function heroAnim(){
 const cv=document.getElementById('heroCv');if(!cv||!window.__PERU||cv.dataset.on)return;cv.dataset.on='1';
 SG=SG||seaGrid();
 const ctx=cv.getContext('2d'),ring=window.__PERU,dpr=Math.min(2,window.devicePixelRatio||1);
 let W,H,sx,ox,oy,parts=[],t0=performance.now();
 const lo0=-86,lo1=-68,la0=1,la1=-19;
 const P=(lo,la)=>[ox+(lo-lo0)*sx,oy+(la0-la)*sx];
 function size(){const r=cv.getBoundingClientRect();W=r.width;H=r.height;cv.width=W*dpr;cv.height=H*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);
  sx=Math.min(H*0.92/(la0-la1),(W*(W>800?0.55:1))/(lo1-lo0));ox=W>800?W-(lo1-lo0)*sx-20:(W-(lo1-lo0)*sx)/2;oy=(H-(la0-la1)*sx)/2;
  parts=[];if(SG){for(let k=0;k<(W>800?320:160);k++)parts.push(spawn())}}
 const seaCells=[];if(SG)for(let i=0;i<SG.nla;i++)for(let j=0;j<SG.nlo;j++){const v=(SG.anom||SG.sst)[i*SG.nlo+j];if(!isNaN(v))seaCells.push([SG.la0+i*SG.d,SG.lo0+j*SG.d,v])}
 const vmax=Math.max(...seaCells.map(c=>c[2]),1);
 function spawn(){const c=seaCells[Math.floor(Math.random()*seaCells.length)]||[-10,-80,0];return{la:c[0]+(Math.random()-.5)*SG.d,lo:c[1]+(Math.random()-.5)*SG.d,v:c[2],age:Math.random()*200,life:180+Math.random()*160}}
 const colOf=v=>{const c=(SG?.anom?P_ANOM:P_SST)(v)||[200,80,40,200];return`rgba(${c[0]|0},${c[1]|0},${c[2]|0},`};
 const stations=(MAR?.imarpe?.estaciones||[]).filter(e=>e.dt!=null);
 function frame(now){
  const t=(now-t0)/1000;ctx.clearRect(0,0,W,H);
  // campo del mar
  for(const[la,lo,v]of seaCells){const[x,y]=P(lo,la),r=SG.d*sx*1.6;const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,colOf(v)+'0.35)');g.addColorStop(1,colOf(v)+'0)');ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r)}
  // Perú
  ctx.beginPath();ring.forEach(([lo,la],i)=>{const[x,y]=P(lo,la);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.closePath();ctx.fillStyle='rgba(234,247,244,.07)';ctx.fill();ctx.strokeStyle='rgba(234,247,244,.75)';ctx.lineWidth=1.4;ctx.stroke();
  // partículas: el agua cálida avanza hacia el sur pegada a la costa
  for(const p of parts){p.age++;p.la-=0.006+0.004*Math.sin(t+p.lo);p.lo+=0.002*Math.cos(t*.7+p.la);if(p.age>p.life||p.la<-19){Object.assign(p,spawn(),{age:0})}
   const[x,y]=P(p.lo,p.la),a=Math.sin(Math.PI*p.age/p.life)*.9;ctx.fillStyle=colOf(p.v)+a.toFixed(2)+')';ctx.beginPath();ctx.arc(x,y,1.2+1.6*Math.min(1,Math.abs(p.v)/vmax),0,6.283);ctx.fill()}
  // estaciones IMARPE
  for(const e of stations){const[x,y]=P(e.lo,e.la),ph=(((t*0.8+e.la*0.3)%1)+1)%1,r=Math.max(3,4+e.dt*1.2);
   ctx.strokeStyle=`rgba(242,162,92,${(1-ph).toFixed(2)})`;ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,r+ph*18,0,6.283);ctx.stroke();
   ctx.fillStyle='#f2dc3d';ctx.beginPath();ctx.arc(x,y,3.2,0,6.283);ctx.fill();
   if(W>800){ctx.font='600 12px "Public Sans",sans-serif';ctx.fillStyle='rgba(255,255,255,.9)';ctx.fillText(`${e.n} +${e.dt.toFixed(1)}°`,x+8,y+4)}}
  if(!reduce)requestAnimationFrame(frame)}
 const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
 size();addEventListener('resize',size);requestAnimationFrame(frame);
}

// ---------- carga y actualización ----------
function freshness(){
 if(!D)return;const g=new Date(D.meta.generado);const mins=Math.round((Date.now()-g)/60000);
 const old=mins>480;const hh=g.toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit',timeZone:'America/Lima'});
 const ot=window.__OBS_T,om=ot?Math.round((Date.now()-ot)/60000):null;
 const obs=om==null?'':om<60?`Observado hace ${om} min · `:`Observado hace ${Math.round(om/60)} h · `;
 $('live').classList.toggle('old',old&&(om==null||om>180));
 $('upd').textContent=isNaN(mins)?'Datos cargados':old?`${obs}Pronóstico atrasado (${Math.round(mins/60)} h)`:`${obs}Pronóstico ${hh}`;
 $('upd').title=`Observaciones (aeropuertos, ríos): cada hora. Pronóstico GFS: corrida de las ${hh}, se renueva cada 6 h.`;
}
window.__fresh=()=>{try{freshness()}catch(e){}};
function startFrame(){const now=Date.now();let i=0;D.meta.horas.forEach((h,k)=>{if(new Date(h)<=now)i=k});return i}
async function getJSON(u){const r=await fetch(u,{cache:'no-store'});if(!r.ok)throw new Error(r.status);return r.json()}
async function load(first){
 try{
  const [d,es,mr,pf]=await Promise.all([getJSON('data/latest.json?t='+Date.now()),getJSON('data/aprendizaje/estado.json?t='+Date.now()).catch(()=>null),getJSON('data/mar.json?t='+Date.now()).catch(()=>null),getJSON('data/profundidad.json?t='+Date.now()).catch(()=>null)]);
  if(!d||d.v!==2||!d.vars)throw new Error('formato');
  if(!first&&D&&d.meta.generado===D.meta.generado&&es?.actualizado===EST?.actualizado&&mr?.generado===MAR?.generado){freshness();return}
  D=d;EST=es;MAR=mr;PROF=pf;window.__D=d;SG=null;setML();compute();pills();
  for(const fn of[learn,seaSection,deep]){try{fn()}catch(err){console.error('Monitor:',fn.name,err)}}
  if(first){
   const [gj,pa]=await Promise.all([getJSON('data/departamentos.geojson'),getJSON('data/paises.json').catch(()=>null)]);
   if(pa){window.__PERU=pa['Perú'][0];window.__PAISES={type:'FeatureCollection',features:Object.entries(pa).filter(([k])=>k!=='Perú').map(([k,r])=>({type:'Feature',properties:{n:k},geometry:{type:'Polygon',coordinates:r}}))}}
   depsCompute(gj);
   depL=L.geoJSON(gj,{pane:'lines',interactive:false,style:{color:dark()?'#e4f3f1':'#0c2a33',weight:1,opacity:.55,fill:false}}).addTo(map);
   L.geoJSON({type:'Feature',geometry:{type:'Polygon',coordinates:[window.__PERU]}},{pane:'lines',interactive:false,style:{color:dark()?'#ffffff':'#0c2a33',weight:2.2,fill:false}}).addTo(map);
   if(!tilesOk&&tileErr>2&&!fallback){fallback=L.geoJSON(window.__PAISES,{pane:'tilePane',style:{color:'#9fb4b8',weight:1,fillColor:dark()?'#16323a':'#eef2f1',fillOpacity:1},interactive:false}).addTo(map)}
   $('time').max=FR.length-1;
   let l0='riesgo';try{l0=localStorage.getItem('tp-lay')||'riesgo'}catch(e){}
   LAY=LAYERS.find(l=>l.id===l0)||LAYERS[0];
   const lima=CITIES.find(c=>c[0]==='Lima');SEL={...nearest(lima[1],lima[2]),name:'Lima'};
   setLayer(LAY.id);
   {const m=/^#capa-([a-z0-9_]+)$/.exec(location.hash);if(m)setLayer(m[1])}
  }else{SEL=SEL&&PTS[SEL.j]?{...PTS[SEL.j],name:SEL.name}:PTS[0];depsCompute({features:DEPS.map(d=>d.f)})}
  depsRender();nino();banner();zonas();setTime(startFrame());freshness();try{window.__extra&&window.__extra(first)}catch(err){console.error('Monitor: extra',err)}try{portada()}catch(err){console.error('Monitor: portada',err)}
  if(first&&ENMAPA){try{const ir=JSON.parse(localStorage.getItem('tp-ir')||'null');if(ir){localStorage.removeItem('tp-ir');const f=D.meta.horas.indexOf(ir.t);if(f>=0)setTime(f);select(nearest(ir.la,ir.lo,1.5),true)}}catch(e){}}
 }catch(e){
  console.error('Monitor: error al cargar datos',e);if(first){$('maperr').style.display='grid';$('maperr').textContent='No se pudieron cargar los datos ('+e.message+'). Si abriste el archivo directamente, publícalo con GitHub Pages o un servidor local.';$('upd').textContent='Sin datos'}
 }
}
load(true);
setInterval(()=>load(false),10*60*1000);
setInterval(freshness,60*1000);
}
