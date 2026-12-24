'use strict';
/* Einnahmeplan einlesen: Texterkennung läuft nur auf dem Gerät (Tesseract.js 7, Apache-2.0, im Ordner ocr/), das Foto wird nirgends hochgeladen.
   Ergebnis: {meds:[{name,str,unit,note,dose:{m,i,a,n},q:[unsichere Felder]}],other:[nicht zugeordnete Zeilen]} */
window.PlanScan=(()=>{
const KEYS=['m','i','a','n'],clean=t=>(t||'').replace(/ı/g,'i').replace(/μ/g,'µ').replace(/(^|[\s\d])[Ll1|]\.?\s?E\.(?=$|[\s\/])/g,'$1I.E.').replace(/[|_[\]{}~]+/g,' ').replace(/-\s*\n\s*(?=[a-zäöü])/g,'').replace(/\s+/g,' ').trim();
const doseOk=v=>/^(\d{1,3}([.,]\d{1,2})?|\d{0,2} ?[½¼¾]|\d ?\d?\/\d)$/.test(v);
const STR=/\b\d+(?:[.,]\d+)?(?:\s?\/\s?\d+(?:[.,]\d+)?)*\s?(?:mg|µg|μg|mcg|ug|g|ml|I\.?\s?E\.?|IE|%)(?:\s?\/\s?(?:\d+\s?)?(?:ml|h|Std|Hub|g))?(?![a-zäöü])/i;
const D='(\\d{1,3}(?:[.,]\\d{1,2})?|\\d?[½¼¾]|\\d\\/\\d)',SCH=new RegExp('(?:^|[\\s|;,])'+D+'\\s*[-–—]\\s*'+D+'\\s*[-–—]\\s*'+D+'(?:\\s*[-–—]\\s*'+D+')?(?=$|[\\s|;,])');
/* Stärke vereinheitlichen; '' = unklar */
function strNorm(t){t=t.replace(/[‚'`]/g,' ').replace(/(\d)[.](\d{1,2})(?!\d)/g,'$1,$2').replace(/(\d)\s*(?=[a-zµI])/gi,'$1 ').replace(/\bMg\b/g,'mg').replace(/\/\s?m[i1I]\b/g,'/ml').replace(/\s*\/\s*/g,'/').replace(/\s+/g,' ').trim();
 return/^\d+([.,]\d+)*( (mg|µg|g|ml|E|I\.E\.|%))?(\/\d*([.,]\d+)?( ?(mg|µg|g|ml|E|I\.E\.|h|Hub))?)*$/.test(t)&&/[a-z%µE]/i.test(t)?t:''}
/* Text wie „Name 5 mg 1-0-1-0 nach dem Essen“ oder „Name | 5 mg | 1-0-1-0 | Stück | Hinweis“ */
function parseText(txt){const meds=[],other=[];
 for(let l of txt.split(/\n/)){l=l.replace(/\t/g,' | ').replace(/^[\s•*·-]+/,'').trim();if(!l)continue;const s=SCH.exec(l);
  if(!s){if(/[a-zäöü]{3}/i.test(l))other.push(clean(l));continue}
  const pre=l.slice(0,s.index),post=l.slice(s.index+s[0].length),st=STR.exec(pre),cells=post.split(/[|;]/).map(clean).filter(Boolean);
  const m={name:clean(st?pre.slice(0,st.index):pre).replace(/[,;:]$/,''),str:st?st[0].trim():'',unit:'',note:'',dose:{},q:[]};
  const rest=st?clean(pre.slice(st.index+st[0].length)):'';if(cells.length>1)m.unit=cells.shift();m.note=[rest,...cells].filter(Boolean).join(', ');
  KEYS.forEach((k,i)=>{const v=s[i+1];if(v&&!/^0+([.,]0+)?$/.test(v))m.dose[k]=v});if(!m.name)m.q.push('name');if(!st)m.q.push('str');meds.push(m)}
 return{meds,other}}

let worker=null,prog=()=>{};
async function getWorker(){if(worker)return worker;
 if(!window.Tesseract)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='ocr/tesseract.min.js';s.onload=ok;s.onerror=()=>no(Error('load'));document.head.append(s)});
 const b=new URL('ocr/',location.href).href;
 return worker=await Tesseract.createWorker('deu',1,{workerPath:b+'worker.min.js',workerBlobURL:false,corePath:b+'tesseract-core-simd-lstm.wasm.js',langPath:b.replace(/\/$/,''),cacheMethod:'none'})}
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
/* Graustufen, Schatten entfernen: jeder Punkt im Verhältnis zur Umgebung */
function norm(c){const w=c.width,h=c.height,x=c.getContext('2d',{willReadFrequently:true}),im=x.getImageData(0,0,w,h),d=im.data,g=new Float32Array(w*h),I=new Float64Array((w+1)*(h+1));
 for(let i=0;i<g.length;i++)g[i]=d[4*i]*.3+d[4*i+1]*.59+d[4*i+2]*.11;
 for(let y=0;y<h;y++){let r=0;for(let i=0;i<w;i++){r+=g[y*w+i];I[(y+1)*(w+1)+i+1]=I[y*(w+1)+i+1]+r}}
 const R=Math.round(w/60),b=new Uint8Array(w*h);
 for(let y=0;y<h;y++){const y0=Math.max(0,y-R),y1=Math.min(h,y+R+1);for(let i=0;i<w;i++){const x0=Math.max(0,i-R),x1=Math.min(w,i+R+1);
  const m=(I[y1*(w+1)+x1]-I[y0*(w+1)+x1]-I[y1*(w+1)+x0]+I[y0*(w+1)+x0])/((y1-y0)*(x1-x0)),q=g[y*w+i]/(m||1);
  b[y*w+i]=q<.82?1:0;const v=Math.max(0,Math.min(255,(q-.35)/.7*255));const k=4*(y*w+i);d[k]=d[k+1]=d[k+2]=v;d[k+3]=255}}
 x.putImageData(im,0,0);return{c,b,w,h}}
function skew(n){const s=Math.max(1,Math.round(n.w/800)),P=[];for(let y=0;y<n.h;y+=s)for(let x=0;x<n.w;x+=s)if(n.b[y*n.w+x])P.push(x/s,y/s);
 const H=Math.ceil(n.h/s),W=n.w/s,sc=a=>{const t=Math.tan(a*Math.PI/180),B=new Float64Array(H+400);for(let i=0;i<P.length;i+=2)B[Math.max(0,Math.min(H+399,Math.round(P[i+1]-(P[i]-W/2)*t+200)))]++;let v=0;for(const q of B)v+=q*q;return v};
 let best=0,bv=-1;for(let a=-8;a<=8;a+=.5){const v=sc(a);if(v>bv){bv=v;best=a}}const c0=best;for(let a=c0-.5;a<=c0+.5;a+=.1){const v=sc(a);if(v>bv){bv=v;best=a}}return best}
function rot(c,a){const o=canvas(c.width,c.height),x=o.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,o.width,o.height);x.translate(o.width/2,o.height/2);x.rotate(-a*Math.PI/180);x.drawImage(c,-c.width/2,-c.height/2);return o}
/* Schräg fotografiert: obere und untere Hälfte getrennt gerade ziehen */
function level(n){const h2=n.h>>1,part=o=>skew({w:n.w,h:h2,b:n.b.subarray(o*n.w,(o+h2)*n.w)}),a=part(0),b=part(n.h-h2);if(Math.max(Math.abs(a),Math.abs(b))<.1)return n.c;
 const x=n.c.getContext('2d'),src=x.getImageData(0,0,n.w,n.h).data,o=canvas(n.w,n.h),ox=o.getContext('2d'),im=ox.createImageData(n.w,n.h),d=im.data;
 for(let y=0;y<n.h;y++){const g=Math.max(-.2,Math.min(1.2,(y/n.h-.25)/.5)),t=Math.tan((a+(b-a)*g)*Math.PI/180);for(let i=0;i<n.w;i++){const Y=y+t*(i-n.w/2),Y0=Math.floor(Y),f=Y-Y0,k=4*(y*n.w+i),v=Y0<0||Y0+1>=n.h?255:src[4*(Y0*n.w+i)]*(1-f)+src[4*((Y0+1)*n.w+i)]*f;d[k]=d[k+1]=d[k+2]=v;d[k+3]=255}}
 ox.putImageData(im,0,0);return o}
const groups=(ok,n,gap)=>{const r=[];let s=-1,l=-1;for(let i=0;i<=n;i++){if(i<n&&ok(i)){if(s<0)s=i;l=i}else if(s>=0&&(i===n||i-l>gap)){r.push([s,l]);s=-1}}return r};
/* feine Linien: entlang der Linie mitteln, dann dunkler als beide Nachbarn */
function ridges(n){const{w,h}=n,d=n.c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data,hb=new Uint8Array(w*h),vb=new Uint8Array(w*h),A=new Float32Array(w*h),K=7,D=6,T=9;
 for(let y=0;y<h;y++){let q=0;for(let x=0;x<w;x++){q+=d[4*(y*w+x)];if(x>=2*K+1)q-=d[4*(y*w+x-2*K-1)];if(x>=2*K)A[y*w+x-K]=q/(2*K+1)}}
 for(let y=D;y<h-D;y++)for(let x=K;x<w-K;x++){const v=A[y*w+x]+T;if(A[(y-D)*w+x]>v&&A[(y+D)*w+x]>v)hb[y*w+x]=1}
 A.fill(0);for(let x=0;x<w;x++){let q=0;for(let y=0;y<h;y++){q+=d[4*(y*w+x)];if(y>=2*K+1)q-=d[4*((y-2*K-1)*w+x)];if(y>=2*K)A[(y-K)*w+x]=q/(2*K+1)}}
 for(let y=K;y<h-K;y++)for(let x=D;x<w-D;x++){const v=A[y*w+x]+T;if(A[y*w+x-D]>v&&A[y*w+x+D]>v)vb[y*w+x]=1}
 return{hb,vb}}
/* Waagerechte Linien verfolgen (dürfen leicht schräg oder gebogen sein) → Funktionen y(x) */
function hlines(n,b){const{w,h}=n,S=2,C=Math.ceil(w/S),back=new Int8Array(C*h).fill(9),used=new Uint8Array(C*h),bl=(x,y)=>b[y*w+x]||(y&&b[(y-1)*w+x])||(y<h-1&&b[(y+1)*w+x]);
 let L=new Int32Array(h),G=new Uint8Array(h);const min=w*.3/S,ends=[];
 for(let c=0;c<C;c++){const x=c*S,N=new Int32Array(h),K=new Uint8Array(h);
  for(let y=1;y<h-1;y++){let q=0,m=L[y];if(L[y-1]>m){m=L[y-1];q=-1}if(L[y+1]>m){m=L[y+1];q=1}const g=G[y+q];
   if(bl(x,y)){N[y]=m+1;if(m){back[c*h+y]=q;used[(c-1)*h+y+q]=1}}else if(m&&g<3){N[y]=m;K[y]=g+1;back[c*h+y]=q;used[(c-1)*h+y+q]=1}}
  if(c)for(let y=0;y<h;y++)if(L[y]>min&&!used[(c-1)*h+y])ends.push([L[y],c-1,y]);L=N;G=K}
 for(let y=0;y<h;y++)if(L[y]>min)ends.push([L[y],C-1,y]);
 ends.sort((p,q)=>q[0]-p[0]);const R=[];
 for(const[,c0,y0]of ends){let c=c0,y=y0,k=0;const P=new Map();for(;;){P.set(c,y);k++;const q=back[c*h+y];if(q===9||!c)break;y+=q;c--}
  let sx=0,sy=0,xx=0,xy=0;for(const[u,v]of P){sx+=u;sy+=v;xx+=u*u;xy+=u*v}const t=(k*xy-sx*sy)/(k*xx-sx*sx||1),o=(sy-t*sx)/k;
  if(Math.abs(t*S)>.2*S)continue;const f=x=>{const u=Math.round(x/S),v=P.get(u);return v===undefined?o+t*u:v};
  const mid=(c+c0)/2*S;if(R.some(r=>Math.abs(r.f(mid)-f(mid))<w*.004||Math.abs(r.f(w/2)-f(w/2))<w*.004))continue;R.push({f,x0:c*S,x1:c0*S})}
 return R.sort((p,q)=>p.f(w/2)-q.f(w/2))}
/* Tabellenlinien suchen → Zeilen mit Zellen */
function grid(n){const{w,h}=n,rd=ridges(n),b=rd.vb,near=(x,y)=>{if(y<0||y>=h)return 0;for(let k=-2;k<=2;k++)if(x+k>=0&&x+k<w&&b[y*w+x+k])return 1;return 0},H=hlines(n,rd.hb),rows=[];
 for(let i=0;i+1<H.length;i++){const f=H[i].f,g=H[i+1].f,hh=g(w/2)-f(w/2);if(hh<w*.012)continue;
  /* Seitenlinien dürfen durch schräges Fotografieren leicht geneigt sein */
  let V=[],sl=0;for(const e of[0,.02,-.02,.04,-.04,.06,-.06,.08,-.08]){const v=groups(x=>{const y0=f(x)+6,y1=g(x)-6;let c=0,t=0;for(let y=y0;y<=y1;y+=2){t++;c+=near(Math.round(x+e*(y-(y0+y1)/2)),Math.round(y))}return t>3&&c/t>.86},w,3).filter(v=>v[1]-v[0]<w*.02);if(v.length>V.length){V=v;sl=Math.abs(e)*hh/2}}
  const cells=[],k=Math.ceil(sl);for(let j=0;j+1<V.length;j++)if(V[j+1][0]-V[j][1]>w*.012){const x0=Math.min(V[j][1],V[j][0]+9)+1+k,x1=Math.max(V[j+1][0],V[j+1][1]-9)-1-k,t=[x0,(x0+x1)/2,x1];cells.push({x0,x1,y0:Math.ceil(Math.max(...t.map(f)))+2,y1:Math.floor(Math.min(...t.map(g)))-2})}
  rows.push(cells)}
 return rows}
/* wie viele Textzeilen stehen in der Zelle? */
function bands(n,c){const p=Math.round(n.w*.0022)+2;return groups(y=>{let k=0;for(let x=c.x0+p;x<c.x1-p;x++)k+=n.b[y*n.w+x];return y>c.y0+p&&y<c.y1-p&&k>1},c.y1+1,4).filter(g=>g[1]-g[0]>n.w*.004).length}
function ink(n,c){const px=Math.round(n.w*.0022)+2;let k=0;for(let y=c.y0+px;y<c.y1-px;y++)for(let x=c.x0+px;x<c.x1-px;x++)k+=n.b[y*n.w+x];return k}
/* Menge: zweimal in verschiedener Größe lesen; nur gleiche Ergebnisse gelten als sicher */
async function readDose(n,c){const a=await read(n,c,true,1.6),b=await read(n,c,true,1.05);if(doseOk(a.t)&&a.t===b.t)return{t:a.t,cf:Math.max(a.cf,b.cf)};return{t:doseOk(a.t)?a.t:doseOk(b.t)?b.t:'',cf:0}}
async function read(n,c,dose,zz){const W=await getWorker(),px=dose?Math.round(n.w*.0022)+1:3,sw=c.x1-c.x0-2*px,sh=c.y1-c.y0-2*px,P=24,z=zz||1.4,o=canvas(sw*z+2*P,sh*z+2*P),x=o.getContext('2d');
 x.fillStyle='#fff';x.fillRect(0,0,o.width,o.height);x.drawImage(n.c,c.x0+px,c.y0+px,sw,sh,P,P,sw*z,sh*z);
 await W.setParameters(dose?{tessedit_pageseg_mode:'7',tessedit_char_whitelist:'0123456789,./½¼¾'}:{tessedit_pageseg_mode:'6',tessedit_char_whitelist:''});
 const r=await W.recognize(o);let t=dose?r.data.text.replace(/\s/g,''):clean(r.data.text),cf=r.data.confidence;
 if(!dose&&!t){for(const[m,q]of[['6',2.2],['7',1]]){const o2=canvas(sw*q+2*P,sh*q+2*P),y=o2.getContext('2d');y.fillStyle='#fff';y.fillRect(0,0,o2.width,o2.height);y.drawImage(n.c,c.x0+px,c.y0+px,sw,sh,P,P,sw*q,sh*q);await W.setParameters({tessedit_pageseg_mode:m,tessedit_char_whitelist:''});const u=await W.recognize(o2);t=clean(u.data.text);cf=Math.min(u.data.confidence,60);if(t)break}}
 if(dose&&!doseOk(t)){await W.setParameters({tessedit_pageseg_mode:'10'});const q=await W.recognize(o);t=q.data.text.replace(/\s/g,'');cf=Math.min(q.data.confidence,60)}
 return{t,cf}}
const HEAD=[['n',/nacht/i],['m',/mor|gens|früh/i],['i',/mit|tags/i],['a',/abend/i],['sub',/wirkst/i],['name',/hande|medikament|präparat|arznei|^mittel|^name/i],['str',/^s.{1,4}rke|dosis/i],['form',/^form/i],['unit',/einheit/i],['note',/hinweis|bemerk/i],['why',/grund/i]];
async function fromGrid(n){const rows=grid(n);if(rows.filter(r=>r.length>=4).length<2)return null;
 let cols=null,hi=-1,unsure='';
 for(let z=0;z<2*rows.length&&!cols;z++){const i=z>>1;if(rows[i].length<4)continue;if(z&1){const q=rows[i+1];if(!q||q.length<4)continue;rows[i]=q.map(c=>({...c,y0:rows[i][0].y0,y1:rows[i][0].y1}))}hi=i;prog(.12);const f={};for(const c of rows[i]){if(!ink(n,c))continue;const t=(await read(n,c)).t,h=HEAD.find(x=>!f[x[0]]&&x[1].test(t));if(h)f[h[0]]=c}
  const R=rows[i],ix=k=>f[k]?R.indexOf(f[k]):-1,found=KEYS.filter(k=>f[k]);if(!(f.name||f.sub)||!found.length)continue;
  const p=found.map(k=>ix(k)-KEYS.indexOf(k)),same=p.every(v=>v===p[0]),a=p[0],full=f.unit&&ix('unit')===a+4;
  if(!same||a<1||(found.length<2&&!full))continue;KEYS.forEach((k,j)=>{if(!f[k]&&R[a+j]&&!Object.values(f).includes(R[a+j])){f[k]=R[a+j];if(j===3&&!full)unsure=k}});cols=f}
 if(!cols)return null;
 const last={...cols},meds=[],other=[],todo=rows.slice(hi+1);let k=0;
 for(const R of todo){prog(.15+.85*k++/todo.length);if(!R.length)continue;
  /* Spalten über beide Ränder zuordnen, von Zeile zu Zeile mitgeführt; fehlt ein Rand, Lage übernehmen und als unsicher markieren */
  const Z={},miss={};let hit=0;for(const f in last){const L=last[f],t=(L.x1-L.x0)*.3,z=R.find(z=>Math.abs(z.x0-L.x0)<t&&Math.abs(z.x1-L.x1)<t);if(z){Z[f]=last[f]=z;hit++}else{Z[f]={x0:L.x0,x1:L.x1,y0:R[0].y0,y1:R[0].y1};miss[f]=1}}
  const at=c=>Z[c];
  const m={name:'',str:'',unit:'',note:'',dose:{},q:[]},min=n.w*.012;
  const txt=async f=>{const c=at(f);if(!c||ink(n,c)<min)return'';const r=await read(n,c);if(r.t&&(r.cf<70||miss[f]))m.q.push(f==='sub'?'name':f);return r.t};
  if(hit<Object.keys(last).length*.5){for(const c of R)if(ink(n,c)>=min){const t=(await read(n,c)).t;if(t.length>2)other.push(t)}continue}
  m.name=await txt('name');if(!m.name)m.name=await txt('sub');m.str=await txt('str');const st=strNorm(m.str);if(m.str&&!st)m.q.push('str');m.str=st||m.str;m.unit=await txt('unit');m.note=await txt('note');
  for(const d of KEYS){const c=at(d);if(!c)continue;if(miss[d]||d===unsure)m.q.push(d);if(ink(n,c)<8)continue;if(bands(n,c)>1){m.q.push(d);continue}const r=await readDose(n,c);
   if(!doseOk(r.t)){m.q.push(d);continue}if(!/^0+$/.test(r.t))m.dose[d]=r.t;if(r.cf<(/^0+$/.test(r.t)?85:70))m.q.push(d)}
  m.q=[...new Set(m.q)];if(!m.name&&!m.str&&!Object.keys(m.dose).length&&!m.q.length)continue;
  if(!m.name)m.q.push('name');if(!m.str)m.q.push('str');meds.push(m)}
 return{meds,other}}
async function scan(file,onP){prog=onP||(()=>{});prog(.02);
 const url=URL.createObjectURL(file),img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(Error('bild'));img.src=url});
 const z=Math.min(2,2600/Math.max(img.naturalWidth,img.naturalHeight)),c=canvas(Math.round(img.naturalWidth*z),Math.round(img.naturalHeight*z)),x=c.getContext('2d');x.imageSmoothingQuality='high';x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);
 let n=norm(c);const a=skew(n);if(Math.abs(a)>.15){const r=rot(n.c,a);n=norm(r)}
 const lv=level(n);if(lv!==n.c)n=norm(lv);
 await getWorker();prog(.1);let r=await fromGrid(n);
 if(!r||!r.meds.length){const W=await getWorker();await W.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:''});const p=parseText((await W.recognize(n.c)).data.text);p.meds.forEach(m=>m.q=['name','str',...KEYS]);r=p.meds.length?p:{meds:[],other:[]}}
 prog(1);await worker.terminate();worker=null;return r}
return{scan,parseText,strNorm}})();
