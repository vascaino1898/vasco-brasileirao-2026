/* Vascaíno 1898 — módulos de análise. Não altera resultados oficiais. */
let simGames=[], simBase=[], simInputs={}, crestImages={};
const code=n=>({"Vasco":"VAS","Atlético-MG":"CAM","Athletico-PR":"CAP","Bragantino":"RBB","Corinthians":"COR","Coritiba":"CFC","Fluminense":"FLU","Flamengo":"FLA","Cruzeiro":"CRU","Chapecoense":"CHA","Botafogo":"BOT","Bahia":"BAH","Grêmio":"GRE","Internacional":"INT","Mirassol":"MIR","Palmeiras":"PAL","Remo":"REM","Santos":"SAN","São Paulo":"SAO","Vitória":"VIT"}[n]||n.slice(0,3).toUpperCase());
function initExtras(){
 const nav=$('quicknav');nav.hidden=false;
 $('simGoal').onchange=renderSimulation;
 $('simReset').onclick=()=>{simInputs={};renderSimulation()};
 $('simDraw').onclick=()=>{simGames.filter(m=>!m.final).forEach(m=>simInputs[m.key]=[0,0]);renderSimulation()};
 $('simWin').onclick=()=>{simGames.filter(m=>!m.final&&(m.home==='Vasco'||m.away==='Vasco')).forEach(m=>simInputs[m.key]=m.home==='Vasco'?[1,0]:[0,1]);renderSimulation()};
 $('splitMode').onchange=renderSplits;
 $('histYear').onchange=renderHistorical;
 $('histRound').onchange=renderHistorical;
 $('histMetric').onchange=renderHistorical;
 $('histView').onchange=renderHistorical;
 $('seasonFilter').onchange=()=>{const r=seasonRecords();renderSeasonSummary(r,historicalSeries(r));};
 $('histPng').onclick=()=>dl($('historicalChart').toDataURL('image/png'),'vascaino1898-historico.png');
 $('crestToggle').onchange=()=>draw($('chart'),1920,1080);
 for(const [name,src] of Object.entries(data.crests||{})){if(!/^data:image\/(png|webp|jpeg);base64,/.test(src))continue; const img=new Image(); img.onload=()=>{crestImages[name]=img;if($('crestToggle').checked)draw($('chart'),1920,1080)};img.src=src;}
 initSimulation();renderSplits();renderHistorical();initNewFeatures();
 const cv=data.crossValidation||{};
 const cvRound=cv.round||latest;
 const cvCount=Number.isFinite(cv.verifiedMatches)?cv.verifiedMatches:(rnd(cvRound)?.crossVerified||0);
 const cvTotal=cv.totalMatches||10;
 const cvText='R'+cvRound+' · '+cvCount+'/'+cvTotal;
 const cvDetail=cv.detail||(cvCount===cvTotal?'10 placares conferidos por 2+ fontes.':'Aguardando confirmação independente dos placares.');
 const keyCount=['football_data','api_football'].filter(k=>data.providers?.[k]?.configured===true).length;
 const cvClass=cv.status==='verified'?'up':(cv.conflicts?'down':'warning');
 $('health').innerHTML=stat('Última atualização com dados novos',localDate(data.checked),'Consulta automática a cada 5 min')+stat('Último dado validado',localDate(data.lastVerified),'Fonte e consistência')+stat('Rodada encerrada',latest+'/38','Histórico preservado')+stat('Fontes ativas',(data.providers?.activeCount||0)+'/4','Feeds consultados com sucesso')+stat('Chaves cadastradas',keyCount+'/2','football-data.org e API-Football')+stat('Validação cruzada',cvText,cvDetail,cvClass);
 renderProviders();
 $('healthDetail').textContent=data.sync||'Sem tentativa registrada.';
 $('install').onclick=()=>{if(installPrompt){installPrompt.prompt();}else $('installHint').hidden=false;};
}

function renderProviders(){
 const labels=[['archive','Rodada a Rodada'],['espn','ESPN Scoreboard'],['football_data','football-data.org'],['api_football','API-Football'],['cbf','CBF · referência oficial']];
 $('providers').innerHTML=labels.map(([key,label])=>{
  const p=data.providers?.[key]||{};
  const state=key==='cbf'?'REFERÊNCIA MANUAL':p.configured===false?'CHAVE PENDENTE':p.ok===true?'ATIVA':p.ok===null?'AGUARDANDO JOGOS':'INDISPONÍVEL';
  const cls=p.ok===true?'up':p.ok===null||key==='cbf'?'warning':'down';
  const detail=p.message||'Sem informação desta fonte.';
  return '<div class="stat"><span>'+esc(label)+'</span><strong class="'+cls+'">'+state+'</strong><small>'+esc(detail)+'</small></div>';
 }).join('');
}

function localDate(v){if(!v)return 'Pendente';if(/^\d{4}-\d{2}-\d{2}$/.test(v))return v.split('-').reverse().join('/');const d=new Date(v);return isNaN(d)?v:d.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});}
function initSimulation(){
 simBase=rnd(latest).table.map(t=>({...t}));
 simGames=Object.keys(data.rounds).map(Number).filter(r=>r>latest).sort((a,b)=>a-b).flatMap(r=>rnd(r).matches.map(m=>({...m,r,key:r+'-'+m.home,final:Number.isInteger(m.h)&&Number.isInteger(m.a)&&!m.conflict&&!['live','in_progress','paused','suspended','interrupted','conflict','stale'].includes(m.status)})));
 renderSimulation();
}
function outcome(t,h,a){t.j++;t.w+=+(h>a);t.d+=+(h===a);t.l+=+(h<a);t.points+=h>a?3:h===a?1:0;if(t.gd!=null)t.gd+=h-a;if(t.gf!=null)t.gf+=h;if(t.ga!=null)t.ga+=a;}
function simulate(overrides={},assume=false,until=38){
 const table=simBase.map(t=>({...t})), lookup=Object.fromEntries(table.map(t=>[t.team,t]));let missing=0,done=0;
 for(const m of simGames.filter(m=>m.r<=until)){const s=m.final?[m.h,m.a]:overrides[m.key]||simInputs[m.key]||(assume?[0,0]:null);if(!s||!s.every(Number.isInteger)){missing++;continue;}if(!lookup[m.home]||!lookup[m.away])continue;outcome(lookup[m.home],s[0],s[1]);outcome(lookup[m.away],s[1],s[0]);done++;}
 table.sort((a,b)=>b.points-a.points||b.w-a.w||(b.gd??0)-(a.gd??0)||a.team.localeCompare(b.team,'pt-BR'));
 const tie=(a,b)=>a.points===b.points&&a.w===b.w&&(a.gd==null||b.gd==null||a.gd===b.gd);
 table.forEach((t,i)=>{let lo=i,hi=i;while(lo>0&&tie(t,table[lo-1]))lo--;while(hi<table.length-1&&tie(t,table[hi+1]))hi++;t.low=lo+1;t.high=hi+1;t.display=lo===hi?String(lo+1):String(lo+1)+'–'+String(hi+1);});
 return {table,v:lookup.Vasco,missing,done,eight:table[7],z:table[16]};
}
function renderSimulation(){
 const remain=simGames.filter(m=>!m.final), expected=(38-latest)*10, full=simGames.length===expected&&Array.from(new Set(simGames.map(m=>m.r))).every(r=>{const g=simGames.filter(m=>m.r===r);return g.length===10&&new Set(g.flatMap(m=>[m.home,m.away])).size===20;});
 $('simStatus').textContent=latest===38?'Campeonato encerrado.':full?'Agenda completa: '+remain.length+' partidas ainda sem resultado confirmado.':'Agenda incompleta: não é possível garantir classificação final.';
 $('simMatches').innerHTML=simGames.map(m=>{const s=m.final?[m.h,m.a]:simInputs[m.key]||['',''];return '<div class="simMatch"><span class="sub">R'+m.r+'</span><b>'+esc(m.home)+'</b><div class="scoreInputs"><input type="number" min="0" max="99" step="1" inputmode="numeric" aria-label="Gols '+esc(m.home)+'" data-key="'+esc(m.key)+'" data-side="0" value="'+s[0]+'" '+(m.final?'disabled':'')+'><span>×</span><input type="number" min="0" max="99" step="1" inputmode="numeric" aria-label="Gols '+esc(m.away)+'" data-key="'+esc(m.key)+'" data-side="1" value="'+s[1]+'" '+(m.final?'disabled':'')+'></div><b>'+esc(m.away)+'</b><span class="sub">'+(m.final?'Confirmado':esc(m.date||'Simular'))+'</span></div>'}).join('')||'<p>Não há partidas pendentes.</p>';
 $('simMatches').querySelectorAll('input:not(:disabled)').forEach(el=>el.addEventListener('input',()=>{const pair=[...$('simMatches').querySelectorAll('input')].filter(e=>e.dataset.key===el.dataset.key);const vals=pair.map(e=>e.value===''?null:Number(e.value));if(vals.every(v=>Number.isInteger(v)&&v>=0&&v<=99))simInputs[el.dataset.key]=vals;else delete simInputs[el.dataset.key];renderSimResults(full);}));
 renderSimResults(full);
}
function renderSimResults(full){
 const x=simulate(),v=x.v,finished=full&&x.missing===0;
 $('simKpi').innerHTML=stat('Pontos do Vasco',v.points,'Com placares preenchidos')+stat('Posição projetada',finished?v.display+'º':'—',finished?'Faixa se desempate desconhecido':'Preencha todos os jogos')+stat('Aproveitamento',pct(v),v.j+' jogos considerados')+stat('Distância G-8 / Z-4',finished?delta(v.points-x.eight.points)+' / '+delta(v.points-x.z.points):'—','Pontos sobre 8º / 17º');
 $('simTable').innerHTML=finished?x.table.map(t=>'<tr class="'+(t.team==='Vasco'?'vasco ':'')+(t.high<=8?'top8':t.low>=17?'z4':'')+'"><td>'+t.display+'º</td><td class="team">'+esc(t.team)+'</td><td>'+t.points+'</td><td>'+t.w+'</td><td>'+fmt(t.gf)+'</td><td>'+fmt(t.ga)+'</td><td>'+delta(t.gd)+'</td><td>'+t.j+'</td></tr>').join(''):'<tr><td colspan="8">Faltam '+x.missing+' placares da agenda disponível. Use os atalhos ou preencha cada jogo.</td></tr>';
 const vascoRemaining=simGames.filter(m=>!m.final&&!simInputs[m.key]&&(m.home==='Vasco'||m.away==='Vasco')).length;
 $('simRange').textContent='Pontuação final possível nos jogos do Vasco ainda sem escolha: '+v.points+' a '+(v.points+3*vascoRemaining)+' pontos. '+(finished?'Projeção hipotética, não classificação oficial.':'');
 renderSupport(full);
}
function renderSupport(full){
 if(!full){$('supportList').innerHTML='<p>Agenda incompleta; recomendações suspensas.</p>';return;}
 const goal=$('simGoal').value, target=({g4:4,g6:6,g8:8,z4:17})[goal]||8, cutoff=goal==='z4'?16:target, label=goal==='z4'?'Z-4':'G-'+target;
 const margin=x=>x.v.points-x.table[target-1].points;
 const metric=x=>[x.v.high<=cutoff?1:0,margin(x),-x.v.high];
 const cmp=(a,b)=>{for(let i=0;i<a.length;i++)if(a[i]!==b[i])return b[i]-a[i];return 0;};
 const pending=simGames.filter(m=>!m.final);
 $('supportList').innerHTML=pending.map(m=>{const scenarios=[[1,0],[0,0],[0,1]].map((s,i)=>{const x=simulate({[m.key]:s},true);return {s,x,label:i===0?'Vitória de '+m.home:i===1?'Empate':'Vitória de '+m.away,k:metric(x)}}).sort((a,b)=>cmp(a.k,b.k));const best=scenarios[0],same=scenarios.filter(s=>cmp(best.k,s.k)===0);
 const tone=same.length===3?'neutral':same.length===2?'multiple':same[0].s[0]===same[0].s[1]?'draw':'win';
 return '<div class="supportItem support-'+tone+'"><div><span class="sub">R'+m.r+' · '+esc(m.home)+' × '+esc(m.away)+'</span><strong class="supportRecommendation support-'+tone+'"><span class="supportSymbol" aria-hidden="true">'+({win:'✓',draw:'=',multiple:'↔',neutral:'–'})[tone]+'</span> '+esc(same.length===3?'Indiferente neste cenário':same.map(s=>s.label).join(' ou '))+'</strong></div><span class="sub">Vasco: '+best.x.v.display+'º, '+best.x.v.points+' pts · '+esc('dif. '+label)+' '+delta(margin(best.x))+'</span></div>'}).join('')||'<p>Não há mais jogos pendentes.</p>';
}
function renderSplits(){
 const mode=$('splitMode').value;
 let a=1,b=latest;if(mode==='last5')a=Math.max(1,b-4);if(mode==='last10')a=Math.max(1,b-9);if(mode==='first')b=Math.min(19,latest);if(mode==='second')a=20;
 let rows=[];const matchMode=mode==='home'||mode==='away';
 if(matchMode){
  rows=teams.map(n=>{const t={team:n,j:0,points:0,w:0,d:0,l:0,gf:0,ga:0,gd:0};for(const r of complete){for(const m of rnd(r).matches){if(!Number.isInteger(m.h)||!Number.isInteger(m.a))continue;if(mode==='home'&&m.home===n)outcome(t,m.h,m.a);if(mode==='away'&&m.away===n)outcome(t,m.a,m.h);}}return t});
 }else if(a<=b){rows=rnd(b).table.map(t=>{const prev=rnd(a-1)?.table.find(u=>u.team===t.team)||{points:0,j:0,w:0,d:0,l:0,gf:0,ga:0,gd:0};return {team:t.team,points:t.points-prev.points,j:t.j-prev.j,w:t.w-prev.w,d:t.d-prev.d,l:t.l-prev.l,gf:t.gf!=null&&prev.gf!=null?t.gf-prev.gf:null,ga:t.ga!=null&&prev.ga!=null?t.ga-prev.ga:null,gd:t.gd!=null&&prev.gd!=null?t.gd-prev.gd:null}});}
 const allScores=complete.every(r=>rnd(r).matches.filter(m=>Number.isInteger(m.h)&&Number.isInteger(m.a)).length===10);
 rows.sort((a,b)=>b.points-a.points||b.w-a.w||(b.gd??0)-(a.gd??0)||a.team.localeCompare(b.team,'pt-BR'));
 $('splitNote').textContent=matchMode?(allScores?'Todos os placares da base disponíveis.':'Vasco: campanha disponível. Outros clubes: cobertura parcial; ordem não representa ranking oficial por mando.'):a<=b?'R'+a+' a R'+b+' — pontos e V/E/D pela diferença de snapshots. Desempates podem estar incompletos.':'Recorte ainda não disputado.';
 $('splitTable').innerHTML=rows.map((t,i)=>'<tr class="'+(t.team==='Vasco'?'vasco':'')+'"><td>'+(matchMode&&!allScores?'—':i+1)+'</td><td class="team">'+esc(t.team)+'</td><td>'+t.j+'</td><td>'+t.points+'</td><td>'+t.w+'</td><td>'+t.d+'</td><td>'+t.l+'</td><td>'+fmt(t.gf)+'</td><td>'+fmt(t.ga)+'</td><td>'+delta(t.gd)+'</td><td>'+pct(t)+'</td></tr>').join('');
}
function seasonRecords(){
 const v=vas(latest),ms=seasonGames(2026),goals=ms.length===v.j?{gf:ms.reduce((s,m)=>s+m.gf,0),ga:ms.reduce((s,m)=>s+m.ga,0)}:{};
 return {...(data.seasonRecords||{}),2026:{...v,...goals,clubs:20,relegated:4,total:38,status:latest===38?(v.position>=17?'relegated':'complete'):'partial'}};
}
function historicalSeries(records){
 const hist=Object.fromEntries(Object.entries(data.historical||{}).map(([y,rows])=>[y,{...rows}]));
 hist[2026]=Object.fromEntries(complete.map(r=>[r,[vas(r).position,vas(r).points]]));
 for(const [year,t] of Object.entries(records)){(hist[year]??={})[t.j]=[t.position,t.points];}
 return hist;
}
function historicalYears(records){
 const value=$('histYear').value;
 const all=Object.keys(records).map(Number).sort((a,b)=>a-b);
 if(value==='all')return all;
 if(value==='recent')return all.filter(y=>y>=2023);
 if(value==='relegations')return all.filter(y=>records[y].status==='relegated'||y===2026);
 return [Number(value),2026].filter((y,i,a)=>a.indexOf(y)===i&&records[y]);
}
function historyPercent(pts,j){return pts==null||!j?'—':(100*pts/(3*j)).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';}
function renderSeasonSummary(records,hist){
 const seasons=Object.entries(records).sort((a,b)=>Number(b[0])-Number(a[0]));
 const closed=seasons.filter(([y,t])=>t.status!=='partial');
 const totalJ=seasons.reduce((s,[y,t])=>s+t.j,0),totalP=seasons.reduce((s,[y,t])=>s+t.points,0);
 const best=[...closed].sort((a,b)=>b[1].points/b[1].j-a[1].points/a[1].j)[0],worst=[...closed].sort((a,b)=>a[1].points/a[1].j-b[1].points/b[1].j)[0];
 $('historyOverview').innerHTML=stat('Participações',seasons.length,'Série A desde 2003')+stat('Jogos disputados',totalJ,totalP+' pontos somados')+stat('Aproveitamento geral',historyPercent(totalP,totalJ),'Ponderado pelo número de jogos')+stat('Rebaixamentos',closed.filter(([y,t])=>t.status==='relegated').length,'Temporadas encerradas')+stat('Melhor campanha',best[0]+' · '+best[1].position+'º',historyPercent(best[1].points,best[1].j),'up')+stat('Pior campanha',worst[0]+' · '+worst[1].position+'º',historyPercent(worst[1].points,worst[1].j),'down');
 const filter=$('seasonFilter').value;
 const items=filter==='relegated'?seasons.filter(([y,t])=>t.status==='relegated'):filter==='top10'?seasons.filter(([y,t])=>t.position<=10&&t.status!=='partial'):seasons;
 $('seasonTable').innerHTML=items.map(([y,t])=>'<tr class="'+(y==='2026'?'vasco':t.status==='relegated'?'historicalRelegated':'')+'"><td><b>'+y+'</b></td><td>'+t.clubs+'</td><td>'+t.j+'/'+t.total+'</td><td>'+t.relegated+' (Z-'+t.relegated+')</td><td>'+t.position+'º</td><td><b>'+t.points+'</b></td><td>'+t.w+'</td><td>'+t.d+'</td><td>'+t.l+'</td><td>'+fmt(t.gf)+'</td><td>'+fmt(t.ga)+'</td><td>'+delta(t.gd)+'</td><td>'+historyPercent(t.points,t.j)+'</td><td class="'+(t.status==='relegated'?'down':t.status==='partial'?'warning':'up')+'">'+(t.status==='relegated'?'Rebaixado':t.status==='partial'?'Em andamento':t.position===2?'Vice-campeão':t.position===1?'Campeão':'Permaneceu')+'</td><td>'+Object.keys(hist[y]||{}).filter(r=>hist[y][r]?.[1]!=null).length+'/'+t.j+'</td></tr>').join('');
}
function drawHistoricalAnnual(records,years,metric){
 const c=$('historicalChart'),ctx=c.getContext('2d');c.width=1600;c.height=850;ctx.fillStyle='#111317';ctx.fillRect(0,0,1600,850);
 const values=years.map(yr=>{const t=records[yr];return metric==='position'?t.position:metric==='aprov'?100*t.points/(3*t.j):t.points;});
 const limit=metric==='position'?Math.max(...years.map(y=>records[y].clubs)):metric==='aprov'?100:Math.max(80,Math.ceil(Math.max(...values)/10)*10);
 const step=1440/years.length,x=i=>90+step*(i+.5),y=v=>metric==='position'?135+(v-1)/(limit-1)*525:660-v/limit*525;
 const txt=(s,a,b,size=20,color='#b9c0ca',align='left')=>{ctx.fillStyle=color;ctx.font=size+'px system-ui';ctx.textAlign=align;ctx.fillText(s,a,b);};
 txt('VASCAÍNO 1898 / HISTÓRICO',90,45,22,'#f05a68');txt(metric==='position'?'Classificação de cada temporada':metric==='aprov'?'Aproveitamento por temporada':'Pontuação por temporada',90,95,37,'#fff');
 const ticks=metric==='position'?Array.from({length:limit},(_,i)=>i+1):[0,1,2,3,4,5].map(i=>i*limit/5);
 for(const t of ticks){ctx.strokeStyle='#343740';ctx.beginPath();ctx.moveTo(85,y(t));ctx.lineTo(1530,y(t));ctx.stroke();txt(String(Math.round(t))+(metric==='aprov'?'%':''),30,y(t)+6,18);}
 years.forEach((yr,i)=>{const t=records[yr],v=values[i],xx=x(i),yy=y(v),color=t.status==='partial'?'#ffc876':t.status==='relegated'?'#f07887':yr===2026?'#fff':'#77c6a4';
 ctx.fillStyle=color;if(metric==='position'){ctx.beginPath();ctx.arc(xx,yy,10,0,Math.PI*2);ctx.fill();}else{const w=Math.min(95,step*.66);ctx.fillRect(xx-w/2,yy,w,660-yy);}
 txt(metric==='position'?v+'º':metric==='aprov'?v.toFixed(1).replace('.',',')+'%':String(v),xx,yy-13,years.length>12?15:21,color,'center');txt(String(yr),xx,702,years.length>12?17:21,'#ddd','center');txt(t.j+'/'+t.total,xx,729,15,'#aeb7c5','center');});
 txt('Verde: permaneceu · Vermelho: rebaixado · Amarelo: em andamento',90,778,21,'#d2d7e0');
 txt('J / total abaixo de cada ano. Pontos e posição finais; 2026 conforme a última rodada encerrada.',90,820,18);
}
function renderHistorical(){
 const records=seasonRecords(),hist=historicalSeries(records),years=historicalYears(records);
 if(!years.length)return;
 const maxRound=Math.max(...years.map(y=>records[y].total)),maxClubs=Math.max(...years.map(y=>records[y].clubs));
 const roundSelect=$('histRound'),old=roundSelect.value||'30';
 roundSelect.innerHTML='<option value="final">Última disponível</option>'+Array.from({length:maxRound},(_,i)=>'<option value="'+(i+1)+'">R'+(i+1)+'</option>').join('');
 roundSelect.value=old==='final'?'final':String(Math.min(maxRound,Number(old)||30));const annualMode=$('histView').value==='annual',finalMode=annualMode||roundSelect.value==='final',rs=Number(roundSelect.value);roundSelect.disabled=annualMode;
 const metric=$('histMetric').value;
 $('histTable').innerHTML=years.map(y=>{const a=records[y],r=finalMode?a.j:rs,t=hist[y]?.[r];return '<tr class="'+(y===2026?'vasco':a.status==='relegated'?'historicalRelegated':'')+'"><td>'+y+'</td><td>'+a.clubs+'</td><td>'+r+'/'+a.total+'</td><td>'+a.relegated+'</td><td>'+(t?.[0]==null?'—':t[0]+'º')+'</td><td>'+fmt(t?.[1])+'</td><td>'+historyPercent(t?.[1],r)+'</td><td>'+(!t||t[1]==null?'Sem registro':t[0]==null?'Pontos disponíveis':'Pontos e posição')+'</td></tr>'}).join('');
 if(annualMode){drawHistoricalAnnual(records,years,metric);$('histCoverage').textContent='Resumo de todas as campanhas selecionadas, sem depender da cobertura por rodada.';renderSeasonSummary(records,hist);return;}
 const value=(t,r)=>metric==='position'?t?.[0]:metric==='aprov'?(t?.[1]==null?null:t[1]*100/(3*r)):t?.[1];
 const series=years.map((yr,i)=>({yr,rows:Object.entries(hist[yr]||{}).map(([r,t])=>[+r,value(t,+r)]).filter(([r,v])=>v!=null&&Number.isFinite(v)).sort((a,b)=>a[0]-b[0]),color:yr===2026?'#ffffff':({2023:'#e2ae5e',2024:'#69bde5',2025:'#70dca4'}[yr]||'hsl('+((i*137.508+25)%360)+' 72% 70%)')}));
 const maxValue=metric==='position'?maxClubs:metric==='aprov'?100:Math.max(75,Math.ceil(Math.max(0,...series.flatMap(s=>s.rows.map(t=>t[1])))/10)*10);
 const c=$('historicalChart'),ctx=c.getContext('2d'),legendRows=Math.ceil(years.length/8),H=810+legendRows*33;c.width=1600;c.height=H;ctx.fillStyle='#111317';ctx.fillRect(0,0,1600,H);
 const x=r=>90+(r-1)/(maxRound-1)*1440,y=v=>metric==='position'?130+(v-1)/(maxClubs-1)*550:680-v/maxValue*550;
 const txt=(s,a,b,size=20,color='#aaa')=>{ctx.fillStyle=color;ctx.font=size+'px system-ui';ctx.fillText(s,a,b)};
 txt('VASCAÍNO 1898 / HISTÓRICO',90,45,22,'#f05a68');txt(metric==='position'?'Comparação por posição':metric==='aprov'?'Comparação por aproveitamento (%)':'Comparação por pontos',90,93,38,'#fff');
 const ticks=metric==='position'?Array.from({length:maxClubs},(_,i)=>i+1):metric==='aprov'?[0,20,40,60,80,100]:Array.from({length:6},(_,i)=>maxValue*i/5);
 for(const v of ticks){ctx.strokeStyle='#343740';ctx.beginPath();ctx.moveTo(85,y(v));ctx.lineTo(1530,y(v));ctx.stroke();txt(String(Math.round(v))+(metric==='aprov'?'%':''),20,y(v)+6,18);}
 for(const r of new Set([1,5,10,15,20,25,30,35,...(maxRound>38?[40]:[]),maxRound]))txt('R'+r,x(r)-15,715,18);
 if(!finalMode){ctx.strokeStyle='#e13245';ctx.setLineDash([8,8]);ctx.beginPath();ctx.moveTo(x(rs),130);ctx.lineTo(x(rs),680);ctx.stroke();ctx.setLineDash([]);}
 for(const s of series){ctx.strokeStyle=s.color;ctx.lineWidth=s.yr===2026?5:2.5;ctx.beginPath();let prev=null;for(const [r,v] of s.rows){if(prev===r-1)ctx.lineTo(x(r),y(v));else ctx.moveTo(x(r),y(v));prev=r;}ctx.stroke();for(const [r,v] of s.rows){ctx.fillStyle=s.color;ctx.beginPath();ctx.arc(x(r),y(v),years.length>8?3.5:5,0,Math.PI*2);ctx.fill();}}
 series.forEach((s,i)=>txt(String(s.yr),90+(i%8)*182,765+Math.floor(i/8)*33,23,s.color));
 txt('Rodada nominal. Pontos isolados = registros disponíveis; sem interpolação. Temporadas encerradas: posição final com decisões oficiais.',90,H-22,17);
 $('histCoverage').textContent=years.map(yr=>{const t=records[yr],h=hist[yr]||{},n=Object.values(h).filter(v=>v?.[1]!=null).length,p=Object.values(h).filter(v=>v?.[0]!=null).length;return yr+': '+n+'/'+t.j+' pontos · '+p+'/'+t.j+' posições';}).join(' | ');
 renderSeasonSummary(records,hist);
}
let installPrompt=null;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;});
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));


/* Projeções independentes do simulador manual. */
const projectionTargets=[['G4',4],['G6',6],['G8',8],['Z4',17]];
function pendingModel(){
 const base=rnd(latest).table, remaining=simGames.filter(m=>!m.final), names=new Set(base.map(t=>t.team));
 const valid=names.size===20&&base.every(t=>t.j===latest&&Number.isFinite(t.points)&&Number.isFinite(t.w)&&Number.isFinite(t.gd))&&simGames.length===(38-latest)*10&&Array.from({length:38-latest},(_,i)=>latest+i+1).every(r=>{const g=simGames.filter(m=>m.r===r);return g.length===10&&new Set(g.flatMap(m=>[m.home,m.away])).size===20&&g.every(m=>names.has(m.home)&&names.has(m.away)&&m.home!==m.away);});
 if(!valid)return null;
 const table=base.map(t=>({...t})), lookup=Object.fromEntries(table.map((t,i)=>[t.team,i]));
 for(const m of simGames.filter(m=>m.final)){outcome(table[lookup[m.home]],m.h,m.a);outcome(table[lookup[m.away]],m.a,m.h);}
 const fixtures=remaining.map(m=>{const h=lookup[m.home],a=lookup[m.away],diff=base[h].points/base[h].j-base[a].points/base[a].j;return {...m,hi:h,ai:a,lh:1.35*Math.exp(.30*diff),la:1.05*Math.exp(-.30*diff)}});
 return {table,fixtures,vi:lookup.Vasco};
}
function seededRandom(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function poisson(lambda,random){const lim=Math.exp(-lambda);let p=1,k=0;do{k++;p*=random();}while(p>lim);return k-1;}
function rankBounds(table,vi){const v=table[vi];let better=0,tied=0;for(let i=0;i<table.length;i++){if(i===vi)continue;const t=table[i],c=t.points-v.points||t.w-v.w||t.gd-v.gd;if(c>0)better++;else if(c===0)tied++;}return [better+1,better+tied+1];}
function pointBounds(model,ownChoices){
 const {table,fixtures,vi}=model,lo=table.map(t=>t.points),hi=[...lo];let ix=0;
 for(const m of fixtures){const own=m.hi===vi||m.ai===vi;if(own&&ownChoices){const n=ownChoices[ix++],hr=m.hi===vi?n:n===3?0:n===0?3:1;const ar=hr===3?0:hr===0?3:1;lo[m.hi]+=hr;hi[m.hi]+=hr;lo[m.ai]+=ar;hi[m.ai]+=ar;}else{hi[m.hi]+=3;hi[m.ai]+=3;}}
 let best=1,worst=1;for(let i=0;i<lo.length;i++)if(i!==vi){if(lo[i]>hi[vi])best++;if(hi[i]>=lo[vi])worst++;}
 return {best,worst,min:lo[vi],max:hi[vi]};
}
function ownPointCases(model){
 const n=model.fixtures.filter(m=>m.hi===model.vi||m.ai===model.vi).length;
 if(n>6)return [];const all={};
 function rec(a){if(a.length<n){for(const v of [0,1,3])rec([...a,v]);return}const p=a.reduce((x,y)=>x+y,0),b=pointBounds(model,a);if(!all[p])all[p]={gain:p,final:b.min,best:b.best,worst:b.worst};else{all[p].best=Math.min(all[p].best,b.best);all[p].worst=Math.max(all[p].worst,b.worst);}}
 rec([]);return Object.values(all).sort((a,b)=>a.gain-b.gain);
}
function calculateProjection(model,n=20000,seed=1898){
 const rng=seededRandom(seed),{table,fixtures,vi}=model,counts=projectionTargets.map(()=>[0,0]),groups={},rankCounts=Array(20).fill(0);let avg=0;
 for(let i=0;i<n;i++){
 const rows=table.map(t=>({points:t.points,w:t.w,gd:t.gd}));
 for(const m of fixtures){const h=poisson(m.lh,rng),a=poisson(m.la,rng),x=rows[m.hi],y=rows[m.ai];x.points+=h>a?3:h===a?1:0;y.points+=a>h?3:a===h?1:0;x.w+=+(h>a);y.w+=+(a>h);x.gd+=h-a;y.gd+=a-h;}
 const [lo,hi]=fixtures.length===0?[table[vi].position,table[vi].position]:rankBounds(rows,vi),pts=rows[vi].points,gain=pts-table[vi].points;avg+=pts;rankCounts[lo-1]++;const g=groups[gain]??={n:0,counts:projectionTargets.map(()=>[0,0])};g.n++;
 projectionTargets.forEach(([label,k],j)=>{const certain=label==='Z4'?lo>=k:hi<=k,possible=label==='Z4'?hi>=k:lo<=k;counts[j][0]+=+certain;counts[j][1]+=+possible;g.counts[j][0]+=+certain;g.counts[j][1]+=+possible;});
 }
 return {n,counts,groups,avg:avg/n,rankCounts};
}
function estimateText(c,n){if(!n)return '—';const p=x=>x===0?'0% (na amostra)':x===n?'100% (na amostra)':x/n<.001?'<0,1%':(100*x/n).toFixed(1).replace('.',',')+'%';return c[0]===c[1]?p(c[0]):p(c[0])+' – '+p(c[1]);}
function renderProjection(){
 const model=pendingModel();
 if(!model){$('probStatus').textContent='Agenda ou classificação incompleta. Estimativas suspensas até a validação.';$('probCards').innerHTML='';$('probMinimum').innerHTML='';$('probCases').innerHTML='<tr><td colspan="7">Dados insuficientes.</td></tr>';return;}
 const b=pointBounds(model),cases=ownPointCases(model),r=calculateProjection(model);
 if(latest===38){b.best=b.worst=vas(latest).position;for(const c of cases)c.best=c.worst=b.best;}
 $('probStatus').textContent=latest===38?'Temporada encerrada: resultado observado.':'Base R'+latest+' · '+model.fixtures.length+' jogos a simular · '+r.n.toLocaleString('pt-BR')+' cenários independentes. Placares confirmados preservados.';
 $('probCards').innerHTML=projectionTargets.map(([label,k],i)=>{const impossible=label==='Z4'?b.worst<k:b.best>k,guaranteed=label==='Z4'?b.best>=k:b.worst<=k;return stat(label==='Z4'?'Risco de Z4':'Chance de '+label,impossible?'0%':guaranteed?'100%':estimateText(r.counts[i],r.n),impossible?'Impossível pelos pontos':guaranteed?'Garantido pelos pontos':latest===38?'Resultado observado':'Estimativa do modelo',label==='Z4'?(impossible?'up':'warning'):impossible?'':'up')}).join('')+stat('Pontos finais possíveis',b.min+'–'+b.max,'Mínimo e máximo pelos jogos restantes')+stat('Pontos finais médios',fmt(r.avg),'Média dos cenários simulados');
 $('probMinimum').innerHTML=projectionTargets.map(([label,k],i)=>{const possible=cases.find(c=>label==='Z4'?c.best<k:c.best<=k),guaranteed=cases.find(c=>label==='Z4'?c.worst<k:c.worst<=k),sample=cases.find(c=>r.groups[c.gain]&&(label==='Z4'?r.groups[c.gain].counts[i][0]<r.groups[c.gain].n:r.groups[c.gain].counts[i][1]>0));return '<div class="stat"><span>'+esc(label==='Z4'?'Evitar Z4':'Buscar '+label)+'</span><strong>'+(!cases.length?'—':!possible?'Impossível':sample?sample.gain+' pts':'Sem cenário na amostra')+'</strong><small>'+(!cases.length?'Detalhamento indisponível':!possible?'Nem o limite otimista permite':('Menor ganho observado na amostra. '+(guaranteed?'Garantia por pontos: '+guaranteed.gain+' pts.':'Sem garantia demonstrada pelos limites de pontos.')) )+'</small></div>'}).join('');
 $('probCases').innerHTML=cases.map(c=>{const sample=r.groups[c.gain];return '<tr><td>'+c.gain+'</td><td><b>'+c.final+'</b></td><td>'+c.best+'º–'+c.worst+'º</td>'+projectionTargets.map(([label,k],j)=>{const impossible=label==='Z4'?c.worst<k:c.best>k,guaranteed=label==='Z4'?c.best>=k:c.worst<=k;return '<td class="'+(impossible?'':'up')+'">'+(impossible?'0%':guaranteed?'100%':sample?estimateText(sample.counts[j],sample.n):'—')+'</td>'}).join('')+'</tr>';}).join('')||'<tr><td colspan="7">Detalhamento por pontos disponível quando faltarem até seis jogos do Vasco.</td></tr>';
}
function seasonGames(year){
 if(+year!==2026)return data.historicalMatches?.[year]||[];
 return complete.flatMap(r=>{const m=rnd(r).matches.find(m=>m.home==='Vasco'||m.away==='Vasco');if(!m||!Number.isInteger(m.h)||!Number.isInteger(m.a))return [];const home=m.home==='Vasco';return [{r,opponent:home?m.away:m.home,home,gf:home?m.h:m.a,ga:home?m.a:m.h,date:m.date}];});
}
function matchPoints(m){return m.gf>m.ga?3:m.gf===m.ga?1:0;}
function calculateRecords(records){
 const valid=Object.entries(records).filter(([y,t])=>t.status!=='partial'), best=(score,min=false)=>valid.filter(([y,t])=>Number.isFinite(score(t))).sort((a,b)=>(min?1:-1)*(score(a[1])-score(b[1])))[0];
 const metrics=[['Melhor aproveitamento',best(t=>t.points/t.j),t=>historyPercent(t.points,t.j)],['Mais pontos',best(t=>t.points),t=>t.points+' pts'],['Melhor ataque (média)',best(t=>t.gf/t.j),t=>fmt(t.gf/t.j)+' gols/jogo'],['Melhor defesa (média)',best(t=>t.ga/t.j,true),t=>fmt(t.ga/t.j)+' gols sofridos/jogo'],['Mais vitórias',best(t=>t.w),t=>t.w+' vitórias']];
 const streaks={invicta:{n:0},vitórias:{n:0},semVencer:{n:0}},turns={first:{rate:-1},second:{rate:-1}};
 for(const [y,t] of Object.entries(records)){
 const ms=seasonGames(y);if(ms.length!==t.j)continue;let cur={invicta:0,vitórias:0,semVencer:0};
 for(const m of ms){const p=matchPoints(m);for(const [k,cond] of Object.entries({invicta:p>0,vitórias:p===3,semVencer:p<3})){cur[k]=cond?cur[k]+1:0;if(cur[k]>streaks[k].n)streaks[k]={n:cur[k],year:y,from:m.r-cur[k]+1,to:m.r};}}
 const half=t.total/2;
 for(const [key,a,b] of [['first',1,half],['second',half+1,t.total]]){const games=ms.filter(m=>m.r>=a&&m.r<=b);if(games.length!==half)continue;const pts=games.reduce((s,m)=>s+matchPoints(m),0),rate=pts/(3*half);if(rate>turns[key].rate)turns[key]={year:y,pts,j:half,rate};}
 }
 return {metrics,streaks,turns};
}
function renderRecords(){
 const r=calculateRecords(seasonRecords());
 $('recordCards').innerHTML=r.metrics.map(([label,[y,t],format])=>stat(label,format(t),'Temporada '+y)).join('')+Object.entries(r.streaks).map(([k,t])=>stat(({invicta:'Maior invencibilidade',vitórias:'Maior série de vitórias',semVencer:'Maior série sem vencer'})[k],t.n+' jogos',t.year+' · R'+t.from+' a R'+t.to,k==='semVencer'?'down':'up')).join('')+Object.entries(r.turns).filter(([k,t])=>t.year).map(([k,t])=>stat(k==='first'?'Melhor primeiro turno':'Melhor segundo turno',historyPercent(t.pts,t.j),t.year+' · '+t.pts+' pontos')).join('');
}
function renderSeasonCenter(){
 const y=+$('archiveYear').value,records=seasonRecords(),t=records[y],games=seasonGames(y);
 if(!t){$('archiveCards').innerHTML=stat('Temporada '+y,'Aguardando','Calendário e resultados oficiais');$('archiveMatches').innerHTML='<tr><td colspan="7">Temporada ainda não iniciada nesta base. Nenhum resultado fictício.</td></tr>';$('archiveStatus').textContent='2027 reservado. A atualização automática desta edição será configurada quando houver fonte e calendário confirmados.';return;}
 $('archiveCards').innerHTML=stat('Posição',t.position+'º',t.status==='partial'?'Parcial':'Classificação final')+stat('Pontos',t.points,t.j+'/'+t.total+' jogos')+stat('Aproveitamento',historyPercent(t.points,t.j),t.clubs+' clubes · '+t.relegated+' rebaixados')+stat('V / E / D',t.w+' / '+t.d+' / '+t.l,'Campanha')+stat('Gols',fmt(t.gf)+' / '+fmt(t.ga),'Marcados / sofridos');
 let pts=0;$('archiveMatches').innerHTML=games.map(m=>{const p=matchPoints(m);pts+=p;return '<tr><td>'+m.r+'</td><td class="team">'+esc(m.opponent)+'</td><td>'+esc(m.date||'—')+'</td><td>'+(m.home?'Casa':'Fora')+'</td><td>'+m.gf+' × '+m.ga+'</td><td class="'+(p===3?'up':p===0?'down':'')+'">'+(p===3?'V':p===1?'E':'D')+'</td><td>'+pts+'</td></tr>';}).join('')||'<tr><td colspan="7">Placares não disponíveis.</td></tr>';
 $('archiveStatus').textContent=games.length+'/'+t.j+' placares carregados. '+(y===2026?'Base de rodadas encerradas.':y===2025?'Fonte: NETVASCO; rodadas nominais.':'Fonte: Brasileirão Dataset; rodadas nominais, não ordem cronológica.')+(games.length!==t.j?' Pontos acumulados da tabela podem estar incompletos.':'');
}
function drawSocial(){
 const c=$('socialCanvas'),ctx=c.getContext('2d'),wide=$('socialFormat').value==='wide',type=$('socialType').value,v=vas(latest);const W=wide?1920:1080,H=wide?1080:1350;c.width=W;c.height=H;
 const img=socialPhoto;ctx.fillStyle='#111317';ctx.fillRect(0,0,W,H);if(img?.complete&&img.naturalWidth){const scale=Math.max(W/img.naturalWidth,H*.46/img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;ctx.save();ctx.beginPath();ctx.rect(0,0,W,H*.46);ctx.clip();ctx.filter="none";ctx.drawImage(img,(W-w)/2,(H*.46-h)*.78,w,h);ctx.filter="none";ctx.restore();}
 const gradient=ctx.createLinearGradient(0,0,0,H*.55);gradient.addColorStop(0,'rgba(8,9,11,.12)');gradient.addColorStop(.7,'rgba(8,9,11,.64)');gradient.addColorStop(1,'#111317');ctx.fillStyle=gradient;ctx.fillRect(0,0,W,H*.55);
 const pad=wide?110:65;const txt=(s,x,y,size,color='#fff',weight=700)=>{ctx.font=weight+' '+size+'px system-ui';ctx.fillStyle=color;ctx.fillText(String(s),x,y);};
 txt('✠  VASCAÍNO 1898',pad,92,wide?44:37,'#fff',800);ctx.fillStyle='#e13245';ctx.fillRect(pad,118,130,7);
 txt('BRASILEIRÃO 2026  /  R'+latest,pad,185,wide?42:29,'#ff929e');
 if(type==='summary'){txt(v.position+'º LUGAR',pad,H*.36,wide?112:90);txt(v.points+' PONTOS',pad,H*.47,wide?100:82);const vals=[['VITÓRIAS',v.w],['EMPATES',v.d],['DERROTAS',v.l],['APROVEITAMENTO',pct(v)]];vals.forEach(([a,b],i)=>{const x=pad+(i%2)*(W-2*pad)/2,y=H*.59+Math.floor(i/2)*H*.125;txt(a,x,y,wide?30:24,'#b9c0ca',600);txt(b,x,y+H*.06,wide?62:55);});}
 else if(type==='distance'){txt('A DISTÂNCIA DOS GRUPOS',pad,H*.32,wide?82:45);[[4,'G4'],[6,'G6'],[8,'G8'],[17,'Z4']].forEach(([p,label],i)=>{const x=pos(latest,p),d=v.points-x.points,px=pad+(i%2)*(W-pad*2)/2,py=H*.48+Math.floor(i/2)*H*.20;txt(label,px,py,wide?42:36,'#b9c0ca');txt(delta(d)+' pts',px,py+H*.075,wide?75:62,d>=0?'#70dca4':'#ffc876');txt(x.team+' · '+x.points+' pts',px,py+H*.11,wide?27:22,'#b9c0ca',500);});}
 else{txt('ÚLTIMOS 5 RESULTADOS',pad,H*.32,wide?80:54);seasonGames(2026).slice(-5).forEach((m,i)=>{const y=H*.43+i*H*.09;txt('R'+m.r+' · '+m.opponent,pad,y,wide?38:27,'#e2e5ea',600);txt(m.gf+' × '+m.ga,wide?W*.68:W*.70,y,wide?50:38,m.gf>m.ga?'#70dca4':m.gf<m.ga?'#ff7888':'#ffc876');});}
 txt('Rodadas encerradas · Base '+(data.updated||'—'),pad,H-72,wide?29:22,'#afb6c2',500);txt('vascaino1898.github.io/vasco-brasileirao-2026',pad,H-32,wide?24:19,'#afb6c2',500);
}
let socialPhoto=null;
function initNewFeatures(){
 $('projectionRun').onclick=renderProjection;renderProjection();renderRecords();
 $('archiveYear').innerHTML=Object.keys(seasonRecords()).concat('2027').sort((a,b)=>+b-+a).map(y=>'<option value="'+y+'">'+y+(y==='2027'?' (aguardando)':'')+'</option>').join('');$('archiveYear').value='2026';$('archiveYear').onchange=renderSeasonCenter;renderSeasonCenter();
 socialPhoto=new Image();socialPhoto.onload=drawSocial;socialPhoto.src="./sao-januario-aerea.jpg";
 $('socialType').onchange=drawSocial;$('socialFormat').onchange=drawSocial;$('socialDownload').onclick=()=>{drawSocial();dl($('socialCanvas').toDataURL('image/png'),'vascaino1898-r'+latest+'-'+$('socialType').value+'.png');};drawSocial();
}
