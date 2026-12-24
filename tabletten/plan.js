'use strict';
/* Einnahmeplan: person.meds = [{id,name,str,unit,note,dose:{<Zeit-ID>:'1'}}]. Nutzt $, el, uid, meP, sorted, col, toast, fail … aus index.html */
const DOSE=/^(\d{1,3}([.,]\d{1,2})?|\d{0,2} ?[½¼¾]|\d{1,2}( \d)?\/\d)$/,STD={m:['Morgens','08:00',/morg|früh/i],i:['Mittags','13:00',/mittag/i],a:['Abends','20:00',/abend/i],n:['Zur Nacht','22:00',/nacht/i]};
const amount=(m,d)=>!m.unit||/^st(ü|u)ck$/i.test(m.unit)?d+' ×':d+' '+m.unit;
const medLines=(p,s)=>(p.meds||[]).filter(m=>m.dose&&m.dose[s.id]).map(m=>[amount(m,m.dose[s.id]),m.name,m.str].filter(Boolean).join(' ')+(m.note?' – '+m.note:'')).join('\n');
function planCard(p){const c=$('plan');c.hidden=!p;if(!p)return;const h=el('div','hd'),b=el('button','sec',(p.meds||[]).length?'Bearbeiten':'Anlegen');b.type='button';b.onclick=planOpen;h.append(el('h2','','Einnahmeplan'),b);c.replaceChildren(h);
 if(!(p.meds||[]).length){c.append(el('p','h','Mittel von Hand eintragen oder den Plan fotografieren.'));return}
 const S=sorted(p),t=el('table','tb'),r=el('tr');r.append(el('th','','Mittel'),...S.map(s=>el('th','',s.label)));t.append(r);
 for(const m of p.meds){const r=el('tr'),n=el('td','',m.name),D=m.dose||{};const sub=[m.str,m.unit&&!/^stück$/i.test(m.unit)?'Menge in '+m.unit:'',m.note,Object.values(D).some(Boolean)?'':'ohne feste Zeit'].filter(Boolean).join(' · ');if(sub)n.append(el('small','',sub));r.append(n,...S.map(s=>el('td','',D[s.id]||'–')));t.append(r)}
 c.append(t)}

let pd=[],ps=[],pScan=false,pDirty=false,pWarn='',pRun=0;
function planOpen(){const p=meP();pRun++;pd=(p.meds||[]).map(m=>({...m,dose:{...m.dose}}));ps=sorted(p).map(s=>({...s}));pScan=pDirty=false;pWarn='';
 $('pT').textContent='Einnahmeplan für '+p.name;$('pImg').hidden=$('pTxtBox').hidden=$('pBar').hidden=true;$('pErr').textContent=$('pMsg').textContent='';$('pTxtIn').value='';$('pNote').replaceChildren();$('pX').textContent='Schließen';busy(false);meds();open('dPlan')}
const busy=b=>['pSave','pAdd','pTxt','pTxtGo','pFile'].forEach(i=>$(i).disabled=b);
const edited=()=>{pDirty=true;pWarn='';$('pX').textContent='Schließen';$('pMsg').textContent=''};
function meds(){$('pChk').hidden=!pScan;$('pOk').checked=false;$('pMeds').replaceChildren(...pd.map(medBox));if(!pd.length)$('pMeds').append(el('p','h','Noch keine Mittel eingetragen.'))}
function field(m,label,get,set,key,o){const w=el('div'),l=el('label','',label),i=el('input');i.id='f'+uid();l.htmlFor=i.id;i.value=get()||'';i.autocomplete='off';Object.assign(i,o||{});if(m.q&&m.q.includes(key)){i.classList.add('un');if(!i.value)i.placeholder='?'}
 i.oninput=()=>{set(i.value);i.classList.remove('un');if(m.q)m.q=m.q.filter(k=>k!==key);edited()};
 w.append(l,i);return w}
function medBox(m){const b=el('div','med'),g=el('div','g2'),x=el('button','','×');x.type='button';x.setAttribute('aria-label',(m.name||'Mittel')+' löschen');x.onclick=()=>{const i=pd.indexOf(m);pd.splice(i,1);edited();b.remove();toast((m.name||'Mittel')+' entfernt.','Rückgängig',()=>{pd.splice(i,0,m);meds()})};
 g.append(field(m,'Name',()=>m.name,v=>m.name=v,'name',{maxLength:80}),x);
 const u=el('div','gd');u.style.gridTemplateColumns='1fr 1fr';u.append(field(m,'Stärke',()=>m.str,v=>m.str=v,'str',{maxLength:40,placeholder:'z. B. 5 mg'}),field(m,'Einheit',()=>m.unit,v=>m.unit=v,'unit',{maxLength:20,placeholder:'Stück'}));u.querySelectorAll('input').forEach(i=>i.style.textAlign='left');
 const d=el('div','gd');if(ps.length<4)d.style.gridTemplateColumns='repeat('+ps.length+',1fr)';for(const s of ps)d.append(field(m,s.label,()=>m.dose[s.id],v=>m.dose[s.id]=v,s.id,{maxLength:7,inputMode:'text'}));
 b.append(g,u,d,field(m,'Hinweis',()=>m.note,v=>m.note=v,'note',{maxLength:200,placeholder:'z. B. nach dem Essen'}));
 if(m.q&&m.q.length){const o=el('button','sec','Rote Felder stimmen so');o.type='button';o.style.marginTop='10px';o.onclick=()=>{m.q=[];b.replaceWith(medBox(m));$('pMsg').textContent=''};b.append(o)}
 return b}
$('pAdd').onclick=()=>{const m={id:uid(),name:'',str:'',unit:'Stück',note:'',dose:{}};pd.push(m);edited();const ok=$('pOk').checked;meds();$('pOk').checked=ok;$('pMeds').lastChild.querySelector('input').focus()};
/* gelesene Mittel übernehmen: Spalten den vorhandenen Zeiten zuordnen, fehlende Zeiten anlegen */
function takeOver(r){const map={},neu=[],note=$('pNote'),old=pd.filter(m=>!m.scan);
 for(const k of['m','i','a','n']){if(!r.meds.some(m=>m.dose[k]||m.q.includes(k)))continue;let s=ps.find(s=>STD[k][2].test(s.label));if(!s){s={id:uid(),label:STD[k][0],time:STD[k][1],plan:''};ps.push(s);neu.push(s)}map[k]=s.id}
 ps.sort((a,b)=>a.time.localeCompare(b.time));
 const got=r.meds.map(m=>({id:uid(),scan:true,name:m.name,str:m.str,unit:m.unit||'Stück',note:m.note,dose:Object.fromEntries(Object.entries(m.dose).map(([k,v])=>[map[k],v])),q:m.q.map(k=>map[k]||k)}));
 pd=[...got,...old];pScan=true;pDirty=true;
 note.replaceChildren(el('p','h',got.length+' Mittel'+' gelesen. Stimmt die Anzahl mit dem Original? Rot = unsicher gelesen, bitte prüfen. Auch die übrigen Felder können Fehler enthalten.'));
 if(neu.length)note.append(el('p','h','Neue Einnahmezeiten: '+neu.map(s=>s.label+' '+s.time+' Uhr').join(', ')+'. Die Uhrzeiten kannst du danach in den Einstellungen ändern.'));
 const o=r.other.filter(t=>t.length>3);if(o.length)note.append(el('p','h','Nicht übernommen: '+o.join(' / ').slice(0,500)));
 if(old.length){const b=el('button','del','Bisherige Mittel entfernen ('+old.length+')');b.type='button';b.onclick=()=>{pd=pd.filter(m=>m.scan);b.remove();meds()};note.append(b)}
 meds()}
const lib=()=>window.PlanScan?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src='scan.js';s.onload=ok;s.onerror=()=>no(Error('load'));document.head.append(s)});
$('pFile').onchange=async()=>{const f=$('pFile').files[0];$('pFile').value='';if(!f)return;const run=++pRun;busy(true);$('pErr').textContent='';$('pTxtBox').hidden=true;const b=$('pBar');b.hidden=false;b.value=0;
 const im=$('pImg').querySelector('img');if(im.src)URL.revokeObjectURL(im.src);im.src=URL.createObjectURL(f);$('pImg').hidden=false;$('pInfo').textContent='Plan wird gelesen, das dauert einen Moment …';
 try{await lib();const r=await PlanScan.scan(f,v=>{if(run===pRun)b.value=v});if(run!==pRun)return;
  if(!r.meds.length)$('pErr').textContent='Ich konnte keine Tabelle erkennen. Bitte gerade von oben und nur den Plan fotografieren, oder von Hand eintragen.';else takeOver(r)}
 catch(e){console.warn(e);if(run===pRun)$('pErr').textContent=e.message==='load'||!navigator.onLine?'Die Texterkennung konnte nicht geladen werden. Beim ersten Mal braucht sie Internet.':'Das Foto konnte nicht gelesen werden. Bitte neu versuchen.'}
 finally{if(run===pRun){busy(false);b.hidden=true;$('pInfo').textContent='Das Foto wird nur auf diesem Gerät gelesen und nicht gespeichert.'}}};
$('pTxt').onclick=()=>{$('pTxtBox').hidden=!$('pTxtBox').hidden;if(!$('pTxtBox').hidden)$('pTxtIn').focus()};
$('pTxtGo').onclick=async()=>{const run=pRun;try{await lib()}catch(e){$('pErr').textContent='Bitte Internet prüfen und neu versuchen.';return}if(run!==pRun)return;const r=PlanScan.parseText($('pTxtIn').value);if(!r.meds.length){$('pErr').textContent='Keine Zeile mit einer Einnahme wie 1-0-1-0 gefunden.';return}$('pErr').textContent='';$('pTxtBox').hidden=true;takeOver(r)};
$('pX').onclick=()=>{if(pDirty&&$('pX').textContent==='Schließen'){$('pX').textContent='Änderungen verwerfen';return}pRun++;shut('dPlan')};
$('pSave').onclick=()=>{const p=meP(),say=t=>{$('pMsg').textContent=t};if(!p||!col)return;
 if(pd.some(m=>!m.name.trim()))return say('Bitte bei jedem Mittel einen Namen eintragen.');
 for(const m of pd)for(const s of ps){const v=(m.dose[s.id]||'').trim();if(v&&!DOSE.test(v))return say(m.name+', '+s.label+': Menge bitte als Zahl, z. B. 1 oder 0,5.')}
 const u=pd.find(m=>m.q&&m.q.length);if(u)return say('Bei '+u.name+' sind noch rote Felder offen. Bitte prüfen und bestätigen.');
 if(pScan&&!$('pOk').checked)return say('Bitte erst mit dem Original vergleichen und den Haken setzen.');
 const k=m=>(m.name+'|'+m.str).toLowerCase().replace(/\s/g,''),dup=pd.find((m,i)=>pd.findIndex(x=>k(x)===k(m))!==i);if(dup&&pWarn!==k(dup)){pWarn=k(dup);return say(dup.name+' steht doppelt im Plan. Stimmt das, tippe noch einmal auf „Plan speichern“.')}
 const M=pd.map(m=>({id:m.id,name:m.name.trim(),str:(m.str||'').trim(),unit:(m.unit||'').trim(),note:(m.note||'').trim(),dose:Object.fromEntries(ps.map(s=>[s.id,(m.dose[s.id]||'').trim()]).filter(([,v])=>v&&!/^0+([.,]0+)?$/.test(v)))}));
 const slots=ps.map(s=>({id:s.id,label:s.label,time:s.time,plan:s.plan||''}));Object.assign(p,{meds:M,slots});col.doc('p_'+p.id).set({meds:M,slots},{merge:true}).catch(fail);pRun++;shut('dPlan');render();toast('Einnahmeplan gespeichert.')};
