(() => {
const normalize = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const fmt = n => n.toLocaleString('ro-RO');
const box = document.createElement('section'); box.className='model-search';
box.innerHTML='<label for="model-query">Caută o marcă sau un model</label><input id="model-query" type="search" placeholder="Tesla, Spring, ID.3…" autocomplete="off"><div id="model-suggestions"></div>';
(document.querySelector('nav,.nav-header,.site-navigation') || document.querySelector('header')).after(box);
let data;
const input=box.querySelector('input'), suggestions=box.querySelector('#model-suggestions');
const params=new URLSearchParams(location.search);
const selectedPeriod=()=>{if(document.querySelector('#model-detail'))return params.get('period')||data.months.at(-1);const y=document.querySelector('#public-year-select')?.value,m=document.querySelector('#public-month-select')?.value?.split('|')[0];return y&&m?`${y}-${m}`:data.months.at(-1)};
function link(label,id,period){const a=document.createElement('a');a.textContent=label;a.href=`modele.html?id=${encodeURIComponent(id)}&period=${period}`;return a}
fetch('rapoarte/model_search.json?t='+Date.now(), {cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(d=>{data=d; input.addEventListener('input',()=>{suggestions.replaceChildren();const q=normalize(input.value);if(!q)return;const brands=[...new Set(data.models.map(m=>m.brand))].filter(b=>normalize(b).includes(q));brands.slice(0,4).forEach(b=>suggestions.append(link(b+' — toate modelele','brand:'+b,selectedPeriod())));data.models.filter(m=>normalize(m.brand+' '+m.model).includes(q)).slice(0,12).forEach(m=>suggestions.append(link(m.brand+' '+m.model,m.id,selectedPeriod())));if(!suggestions.children.length)suggestions.textContent='Niciun rezultat în datele BEV disponibile.'});if(document.querySelector('#model-detail'))render();
const attachLinks=()=>{for(const selector of ['#top-models-tbody','#top-brands-tbody','#top-50-ytd-tbody','#top-50-parc-tbody']){const body=document.querySelector(selector);if(!body)continue;for(const row of body.rows){if(row.querySelector('a'))continue;const cells=row.cells;if(cells.length<3)continue;const brandOnly=selector==='#top-brands-tbody';let match;if(brandOnly){const brand=[...new Set(data.models.map(m=>m.brand))].find(b=>normalize(b)===normalize(cells[1].textContent));if(brand)match={id:'brand:'+brand};}else{match=data.models.find(m=>normalize(m.brand+' '+m.model)===normalize(selector==='#top-models-tbody'?cells[1].textContent+' '+cells[2].textContent:cells[1].textContent));}if(match){const cell=cells[1],label=cell.textContent;cell.replaceChildren(link(label,match.id,selectedPeriod()));}}}};
attachLinks();const target=document.querySelector('#top-models-tbody')?.parentElement?.parentElement; if(target){const observer=new MutationObserver(attachLinks);observer.observe(document.body,{childList:true,subtree:true});}
}).catch(()=>{suggestions.textContent='Datele nu pot fi încărcate. Reîncearcă prin reîncărcarea paginii.'});
function render(){
const root=document.querySelector('#model-detail'),id=params.get('id');
const rows=data.models.filter(m=>id?.startsWith('brand:')?m.brand===id.slice(6):m.id===id);
if(!rows.length){root.textContent='Alege o marcă sau un model folosind căutarea de mai sus.';return}
let period=data.months.includes(params.get('period'))?params.get('period'):data.months.at(-1);
root.replaceChildren();const title=document.createElement('h1');title.textContent=id.startsWith('brand:')?rows[0].brand:rows[0].brand+' '+rows[0].model;root.append(title);
const note=document.createElement('p');note.textContent='România · BEV · autoturisme și autoutilitare ușoare · noi + importuri rulate';root.append(note);
const select=document.createElement('select');select.className='month-select';select.id='model-period';select.setAttribute('aria-label','Perioada');data.months.slice().reverse().forEach(p=>{const date=new Date(p+'-01T12:00:00Z');const o=new Option(date.toLocaleDateString('ro-RO',{month:'long',year:'numeric'}),p);o.selected=p===period;select.add(o)});select.onchange=()=>{params.set('period',select.value);history.replaceState(null,'','?'+params);render()};const controls=document.createElement('div');controls.className='period-controls model-period-controls';const periodLabel=document.createElement('label');periodLabel.htmlFor='model-period';periodLabel.textContent='PERIOADĂ:';controls.append(periodLabel,select);root.append(controls);
const sum=(rs,p,metric='registrations')=>data.months.includes(p)?rs.reduce((s,m)=>s+(m[metric][p]||0),0):null;
const shift=(p,n)=>{const d=new Date(p+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7)};
const change=(v,b)=>b===null?'Date indisponibile':b===0?(v===0?'0%':'Bază de comparație zero'):`${v>=b?'+':''}${((v/b-1)*100).toLocaleString('ro-RO',{maximumFractionDigits:1})}%`;
const yearMonths=data.months.filter(p=>p.slice(0,4)===period.slice(0,4)&&p<=period),complete=yearMonths.length===Number(period.slice(5));
const ytd=rs=>yearMonths.reduce((s,p)=>s+sum(rs,p),0),v=sum(rows,period);
const groups=id.startsWith('brand:')?[...new Set(data.models.map(m=>m.brand))].map(b=>data.models.filter(m=>m.brand===b)):data.models.map(m=>[m]);
const cards=document.createElement('div');cards.className='model-cards';
const previousYearMonths=yearMonths.map(p=>shift(p,-12));const priorComplete=complete&&previousYearMonths.every(p=>data.months.includes(p));
const monthLabel=p=>new Date(p+'-01T12:00:00Z').toLocaleDateString('ro-RO',{month:'short',year:'numeric'});
const cumulativeLabel=p=>{const [year,month]=p.split('-');const end=new Date(p+'-01T12:00:00Z').toLocaleDateString('ro-RO',{month:'short'});return (month==='01'?'ian.':'ian.–'+end)+' '+year;};
const metrics=[['Înmatriculări lunare',fmt(v)],[`Variație lunară: ${monthLabel(period)} vs. ${monthLabel(shift(period,-1))}`,change(v,sum(rows,shift(period,-1)))],[`Variație anuală a lunii: ${monthLabel(period)} vs. ${monthLabel(shift(period,-12))}`, change(v,sum(rows,shift(period,-12)))],[`Total ${cumulativeLabel(period)}`, complete?fmt(ytd(rows)):'Istoric parțial: '+fmt(ytd(rows))],[`Variație cumulată: ${cumulativeLabel(period)} vs. ${cumulativeLabel(shift(period,-12))}`, priorComplete?change(ytd(rows),previousYearMonths.reduce((s,p)=>s+sum(rows,p),0)):'Date incomplete'],['Clasament lunar',v?'#'+(1+groups.filter(g=>sum(g,period)>v).length):'Fără înmatriculări'],['Clasament anual',complete&&ytd(rows)?'#'+(1+groups.filter(g=>ytd(g)>ytd(rows)).length):'Indisponibil'],['Cotă BEV',data.totals[period]? (100*v/data.totals[period]).toLocaleString('ro-RO',{maximumFractionDigits:1})+'%':'Indisponibil']];
metrics.forEach(([name,value])=>{const card=document.createElement('article'),label=document.createElement('span'),strong=document.createElement('strong');label.textContent=name;strong.textContent=value;card.append(label,strong);card.className='card stat-card';label.className='stat-label';strong.className='stat-value';cards.append(card)});root.append(cards);
const table=document.createElement('table');table.innerHTML='<caption>Înmatriculări lunare</caption><thead><tr><th>Lună</th><th>Volum</th></tr></thead>';const tbody=document.createElement('tbody');data.months.filter(p=>p<=period).slice(-12).reverse().forEach(p=>{const tr=document.createElement('tr');[p,fmt(sum(rows,p))].forEach(t=>{const td=document.createElement('td');td.textContent=t;tr.append(td)});tbody.append(tr)});table.append(tbody);root.append(table);
const heading=document.createElement('h2');heading.textContent='Evoluția înmatriculărilor';root.append(heading);
const range=document.createElement('select');range.className='month-select';range.setAttribute('aria-label','Interval grafic');[['12','Ultimele 12 luni'],['24','Ultimele 24 de luni'],['999','Tot istoricul']].forEach(([v,t])=>range.add(new Option(t,v)));root.append(range);const chart=document.createElement('div');root.append(chart);
function draw(){chart.replaceChildren();const months=data.months.filter(p=>p<=period).slice(-Number(range.value)),max=Math.max(1,...months.map(p=>sum(rows,p)));months.forEach(p=>{const line=document.createElement('div');line.className='model-bar';const label=document.createElement('span');label.textContent=p;const bar=document.createElement('i');bar.style.width=(sum(rows,p)/max*65)+'%';const value=document.createElement('span');value.textContent=fmt(sum(rows,p));line.append(label,bar,value);chart.append(line)})}range.onchange=draw;draw();
const rad=document.createElement('p');rad.textContent='Radieri în luna selectată: '+fmt(sum(rows,period,'deregistrations'))+'. Radierile nu sunt scăzute din înmatriculări.';root.append(rad);
if(id.startsWith('brand:')){const h=document.createElement('h2');h.textContent='Modelele mărcii';root.append(h);rows.slice().sort((a,b)=>sum([b],period)-sum([a],period)).forEach(m=>{const p=document.createElement('p');p.append(link(`${m.model} · ${fmt(sum([m],period))} înmatriculări`,m.id,period));root.append(p)})}
const fleetCard=document.createElement('article');fleetCard.className='card stat-card';
const fleetLabel=document.createElement('span');fleetLabel.textContent='Total în parc';fleetLabel.className='stat-label';
const fleetValue=document.createElement('strong');fleetValue.textContent='Se încarcă…';fleetValue.className='stat-value';
const fleetNote=document.createElement('p');fleetNote.textContent='Estimare la '+period;
fleetCard.append(fleetLabel,fleetValue,fleetNote);cards.prepend(fleetCard);
const fleet=document.createElement('p');fleet.textContent='Parcul estimat folosește baza oficială din decembrie 2025, plus înmatriculările și minus radierile ulterioare.';root.append(fleet);
fetch('rapoarte/historical_models.json?t='+Date.now(), {cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('Date parc indisponibile');return r.json()}).then(h=>{
    if(!root.contains(fleetCard))return;
    const entry=h[period];
    if(!entry?.fleetAvailable){fleetValue.textContent='Indisponibil';fleetNote.textContent='Fără estimare pentru '+period;return;}
    const total=entry.parc.filter(m=>rows.some(r=>r.brand===m.brand&&r.model===m.model)).reduce((s,m)=>s+m.parc,0);
    fleetValue.textContent=fmt(total);
    fleetNote.textContent='Vehicule · estimare la '+period;
}).catch(()=>{if(!root.contains(fleetCard))return;fleetValue.textContent='Indisponibil';fleetNote.textContent='Datele despre parc nu pot fi încărcate.';});
const foot=document.createElement('p');foot.textContent='Sursa: rapoarte DGPCI/DRPCIV procesate de EV Radar. Istoric lunar disponibil din iulie 2020; anul 2020 este incomplet. Clasamentele acordă același loc volumelor egale. Copiază adresa paginii pentru a distribui selecția.';root.append(foot);
}
})();
