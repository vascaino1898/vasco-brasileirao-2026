import base64, csv, datetime as dt, io, json, os, re, time, unicodedata, urllib.request
from pathlib import Path
from urllib.parse import urljoin, urlparse
from zoneinfo import ZoneInfo
from bs4 import BeautifulSoup

path = Path("data.json")
data = json.loads(path.read_text())
base = data["source"].rstrip("/")
teams = {t["team"] for t in data["rounds"]["36"]["table"]}
now = dt.datetime.now(dt.timezone.utc).isoformat()
def normalize(s):
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD",s).encode("ascii","ignore").decode().lower())
names = {normalize(t):t for t in teams}
names.update({"vascodagama":"Vasco","vascodagamasaf":"Vasco","redbullbragantino":"Bragantino","rbbragantino":"Bragantino","atleticomineiro":"Atlético-MG","atleticomg":"Atlético-MG","clubatleticomineiro":"Atlético-MG","atleticopr":"Athletico-PR","athleticoparanaense":"Athletico-PR","botafogorj":"Botafogo","botafogofr":"Botafogo","gremioportoalegrense":"Grêmio","gremiofbpa":"Grêmio","santosfc":"Santos","esporteclubebahia":"Bahia","ecbahia":"Bahia","ecvitoria":"Vitória","clubedoremo":"Remo","mirassolfc":"Mirassol","associacaochapecoensedefutebol":"Chapecoense","fluminensefc":"Fluminense","cruzeiroec":"Cruzeiro","cruzeiroesporteclube":"Cruzeiro","crflamengo":"Flamengo","clubederegatasflamengo":"Flamengo","sepalmeiras":"Palmeiras","saopaulofc":"São Paulo","saopaulofutebolclube":"São Paulo","coritibasaf":"Coritiba","coritibafc":"Coritiba","sccorinthianspaulista":"Corinthians","corinthianspaulista":"Corinthians"})
def team(s):
    return names.get(normalize(s))
def get(url, limit=8_000_000, headers=None):
    req_headers={"User-Agent":"Mozilla/5.0 (Vascaino1898; public results checker)","Accept":"*/*"}
    req_headers.update(headers or {})
    req=urllib.request.Request(url,headers=req_headers)
    with urllib.request.urlopen(req,timeout=25) as response:
        body=response.read(limit+1)
        if len(body)>limit: raise ValueError("Resposta excede limite")
        return body
def final(m):
    return m.get("status") not in ("live","in","in_progress","paused","suspended","interrupted","conflict","stale","awaiting_confirmation") and isinstance(m.get("h"),int) and isinstance(m.get("a"),int)
def live(m):
    return m.get("status") in ("live","in","in_progress","paused","suspended","interrupted")
def same(a,b):
    return a["h"]==b["h"] and a["a"]==b["a"]
def fixtures_valid(ms):
    return len(ms)==10 and {t for m in ms for t in (m["home"],m["away"])}==teams and len({t for m in ms for t in (m["home"],m["away"])})==20
def read_archive(r):
    url=f"{base}/rodadas/rodada-{r}.html"
    soup=BeautifulSoup(get(url),"html.parser")
    table=[]; crests={}
    for tr in soup.select("tr"):
        cells=[c.get_text(" ",strip=True) for c in tr.select("td")]
        if len(cells)!=8: continue
        try: p,pts,j,w,d,l,gd=map(int,[cells[0],*cells[2:]])
        except ValueError: continue
        t=team(cells[1])
        if not t: continue
        table.append(dict(team=t,position=p,points=pts,j=j,w=w,d=d,l=l,gd=gd))
        image=tr.find("img")
        if image:
            src=urljoin(url,image.get("src") or image.get("data-src") or "")
            if urlparse(src).scheme=="https" and urlparse(src).hostname=="images.fotmob.com": crests[t]=src
    games={}
    for li in soup.select("li"):
        links=[team(a.get_text(" ",strip=True)) for a in li.select("a")]
        links=[x for x in links if x]
        label=li.get_text(" ",strip=True)
        score=re.search(r"(\d+)\s*[x×]\s*(\d+)",label)
        if len(links)==2 and score and "encerrad" in normalize(label):
            h,a=map(int,score.groups())
            games[tuple(links)]=dict(home=links[0],away=links[1],h=h,a=a,date=None,source=url)
    if len(table)!=20 or {t["team"] for t in table}!=teams or {t["position"] for t in table}!=set(range(1,21)):
        raise ValueError("Tabela incompleta ou formato alterado")
    return sorted(table,key=lambda t:t["position"]),games,crests,url

def read_schedule():
    url="https://brasileiraoemrodadas.com.br/docs/serie_a_2026/"
    soup=BeautifulSoup(get(url),"html.parser")
    rows={}
    for tr in soup.select("tr"):
        c=[td.get_text(" ",strip=True) for td in tr.select("td")]
        if len(c)<6: continue
        rm=re.search(r"(\d+)",c[0]); h=team(c[3]);a=team(c[5])
        if not rm or not h or not a: continue
        r=int(rm.group(1))
        if not 1<=r<=38:continue
        s=re.fullmatch(r"(\d+)\s*[x×]\s*(\d+)",c[4])
        rows.setdefault(r,{})[(h,a)]=dict(home=h,away=a,h=int(s[1]) if s else None,a=int(s[2]) if s else None,status="complete" if s else "scheduled",date=c[1]+" "+c[2],source=url)
    if not rows: raise ValueError("Calendário não reconhecido")
    return rows

def read_espn():
    today=dt.datetime.now(dt.timezone.utc).date()
    found={};issues=[]
    for offset in range(-1,6):
        day=today+dt.timedelta(days=offset)
        url=f"https://site.api.espn.com/apis/site/v2/sports/soccer/bra.1/scoreboard?dates={day:%Y%m%d}"
        try:
            feed=json.loads(get(url))
        except Exception as e:
            issues.append(f"{day:%Y%m%d} {str(e)[:90]}")
            continue
        for event in feed.get("events",[]):
            for comp in event.get("competitions",[]):
                status=comp.get("status") or event.get("status") or {}
                typ=status.get("type",{})
                state=typ.get("state")
                completed=typ.get("completed") is True or state=="post"
                in_progress=state=="in" and not completed
                if not completed and not in_progress:continue
                detail=str(typ.get("shortDetail") or typ.get("detail") or status.get("displayClock") or "")
                paused=in_progress and any(x in detail.lower() for x in ("half","interval","intervalo","halftime"))
                sides={}
                for c in comp.get("competitors",[]):
                    obj=c.get("team",{})
                    n=next((team(obj.get(k,"")) for k in ("displayName","shortDisplayName","name","location") if team(obj.get(k,""))),None)
                    if n is not None and str(c.get("score","")).isdigit():
                        sides[c.get("homeAway")]=(n,int(c["score"]))
                if "home" in sides and "away" in sides:
                    h,hg=sides["home"];a,ag=sides["away"]
                    clock="INTERVALO" if paused else (status.get("displayClock") or typ.get("shortDetail") or typ.get("detail") or "")
                    found[(h,a)]=dict(home=h,away=a,h=hg,a=ag,status="complete" if completed else "paused" if paused else "live",minute=str(clock)[:40],source="ESPN")
    return found,issues

def read_football_data():
    token=os.getenv("FOOTBALL_DATA_TOKEN","").strip()
    if not token:
        return {},dict(configured=False,ok=False,matches=0,message="Aguardando a chave gratuita FOOTBALL_DATA_TOKEN")
    today=dt.datetime.now(dt.timezone.utc).date()
    start=today-dt.timedelta(days=7);end=today+dt.timedelta(days=7)
    url=f"https://api.football-data.org/v4/competitions/BSA/matches?season=2026&dateFrom={start:%Y-%m-%d}&dateTo={end:%Y-%m-%d}&limit=500"
    payload=json.loads(get(url,headers={"X-Auth-Token":token,"X-Unfold-Goals":"true"}))
    if payload.get("message"):raise ValueError(str(payload["message"])[:160])
    found={}
    for item in payload.get("matches",[]):
        home_obj=item.get("homeTeam") or {};away_obj=item.get("awayTeam") or {}
        home=team(home_obj.get("name") or home_obj.get("shortName") or "")
        away=team(away_obj.get("name") or away_obj.get("shortName") or "")
        if not home or not away:continue
        raw_status=item.get("status","")
        status={"FINISHED":"complete","IN_PLAY":"live","LIVE":"live","PAUSED":"paused","SUSPENDED":"suspended","POSTPONED":"postponed","CANCELLED":"cancelled"}.get(raw_status,"scheduled")
        score=item.get("score") or {}
        if status=="complete":
            ft=score.get("fullTime") or score.get("regularTime") or {}
            hg=ft.get("homeTeam");ag=ft.get("awayTeam")
        elif status in ("live","paused"):
            goals=item.get("goals")
            if isinstance(goals,list):
                hg=sum(1 for g in goals if team((g.get("team") or {}).get("name",""))==home)
                ag=sum(1 for g in goals if team((g.get("team") or {}).get("name",""))==away)
            else:
                ft=score.get("fullTime") or {}
                hg=ft.get("homeTeam");ag=ft.get("awayTeam")
        else:
            hg=ag=None
        minute=item.get("minute");injury=item.get("injuryTime")
        clock="INTERVALO" if status=="paused" else (f"{minute}+{injury}'" if minute is not None and injury else f"{minute}'" if minute is not None else "")
        found[(home,away)]=dict(home=home,away=away,h=hg,a=ag,status=status,minute=clock,source="football-data.org",matchday=item.get("matchday"))
    return found,dict(configured=True,ok=bool(found),matches=len(found),message="Consulta documentada concluída" if found else "Nenhuma partida retornada no intervalo de datas")

def read_api_football(schedule):
    token=os.getenv("API_FOOTBALL_KEY","").strip()
    if not token:
        return {},dict(configured=False,ok=False,matches=0,message="Aguardando a chave gratuita API_FOOTBALL_KEY")
    tz=ZoneInfo("America/Sao_Paulo");now_local=dt.datetime.now(tz);today=now_local.date();kickoffs=[]
    for fixtures in (schedule or {}).values():
        for m in fixtures.values():
            match=re.search(r"(\d{1,2})/(\d{1,2})/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?",str(m.get("date") or ""))
            if not match:continue
            day=dt.date(int(match[3]),int(match[2]),int(match[1]))
            if day==today:
                kickoffs.append(dt.datetime(day.year,day.month,day.day,int(match[4] or 20),int(match[5] or 0),tzinfo=tz))
    if not kickoffs:
        return {},dict(configured=True,ok=None,matches=0,message="Sem jogos programados hoje; cota preservada")
    start=min(kickoffs)-dt.timedelta(minutes=60);end=max(kickoffs)+dt.timedelta(minutes=90)
    if now_local<start or now_local>end:
        return {},dict(configured=True,ok=None,matches=0,message="Fora da janela dos jogos de hoje; aguardando próxima consulta")
    url=f"https://v3.football.api-sports.io/fixtures?league=71&season=2026&date={today:%Y-%m-%d}&timezone=America%2FSao_Paulo"
    payload=json.loads(get(url,headers={"x-apisports-key":token}))
    api_errors=payload.get("errors")
    if api_errors:raise ValueError(str(api_errors)[:180])
    found={}
    for item in payload.get("response",[]):
        sides=item.get("teams") or {}
        home=team((sides.get("home") or {}).get("name",""));away=team((sides.get("away") or {}).get("name",""))
        if not home or not away:continue
        fixture=item.get("fixture") or {};st=fixture.get("status") or {};short=st.get("short","")
        status={"1H":"live","2H":"live","ET":"live","P":"live","LIVE":"live","HT":"paused","BT":"paused","SUSP":"suspended","INT":"interrupted","FT":"complete","AET":"complete","PEN":"complete","PST":"postponed","CANC":"cancelled","NS":"scheduled","TBD":"scheduled"}.get(short,"scheduled")
        goals=item.get("goals") or {};hg=goals.get("home");ag=goals.get("away")
        if status in ("scheduled","postponed","cancelled"):hg=ag=None
        elapsed=st.get("elapsed");extra=st.get("extra")
        clock="INTERVALO" if status=="paused" else (f"{elapsed}+{extra}'" if elapsed is not None and extra else f"{elapsed}'" if elapsed is not None else "")
        found[(home,away)]=dict(home=home,away=away,h=hg,a=ag,status=status,minute=clock,source="API-Football",fixtureId=fixture.get("id"))
    return found,dict(configured=True,ok=bool(found),matches=len(found),message="Consulta de placares e status concluída" if found else "API não retornou partidas para esta data; cobertura da temporada precisa ser conferida")

def reconcile_match(base_match, observations):
    result=base_match.copy()
    finals=[(source,m) for source,m in observations if final(m)]
    active=[(source,m) for source,m in observations if live(m)]
    if finals:
        groups={}
        for source,m in finals:groups.setdefault((m["h"],m["a"]),[]).append((source,m))
        if len(groups)==1:
            score,items=next(iter(groups.items()));chosen=items[0][1]
            prior_sources=result.get("sources",[]) if (result.get("h"),result.get("a"))==score else []
            if final(result) and (result.get("h"),result.get("a"))!=score and len(items)<2:
                result["conflict"]=True;result["conflictingSources"]=sorted(set(x[0] for x in items));return result
            merged_sources=sorted(set(prior_sources+[x[0] for x in items]))
            return {**result,**chosen,"h":score[0],"a":score[1],"status":"complete","sources":merged_sources,"consensus":len(merged_sources),"conflict":False}
        score,items=max(groups.items(),key=lambda pair:len(pair[1]))
        if len(items)>=2:
            other=[source for other_score,rows in groups.items() if other_score!=score for source,_ in rows]
            return {**result,**items[0][1],"h":score[0],"a":score[1],"status":"complete","sources":sorted(set(x[0] for x in items)),"consensus":len(set(x[0] for x in items)),"conflict":True,"conflictingSources":other}
        if final(result):
            result["conflict"]=True;result["conflictingSources"]=sorted(set(source for source,_ in finals));return result
        result.update(status="conflict",h=None,a=None,conflict=True,conflictingSources=sorted(set(source for source,_ in finals)),sources=sorted(set(source for source,_ in finals)))
        return result
    if active:
        groups={}
        for source,m in active:
            if isinstance(m.get("h"),int) and isinstance(m.get("a"),int):groups.setdefault((m["h"],m["a"]),[]).append((source,m))
        statuses=[m.get("status") for _,m in active]
        state="live" if "live" in statuses or "in_progress" in statuses else "paused" if "paused" in statuses else "suspended" if "suspended" in statuses else "interrupted"
        if groups:
            score,items=max(groups.items(),key=lambda pair:len(pair[1]))
            if len(groups)>1 and len(items)<2:
                result.update(status=state,h=None,a=None,conflict=True,conflictingSources=sorted(set(source for source,_ in active)),sources=sorted(set(source for source,_ in active)))
            else:
                chosen=items[0][1]
                result={**result,**chosen,"h":score[0],"a":score[1],"status":state,"sources":sorted(set(x[0] for x in items)),"consensus":len(set(x[0] for x in items)),"conflict":len(groups)>1}
                if len(groups)>1:result["conflictingSources"]=sorted(set(source for other,rows in groups.items() if other!=score for source,_ in rows))
        else:
            result={**result,**active[0][1],"status":state,"h":None,"a":None,"sources":sorted(set(source for source,_ in active))}
        if state=="paused":result["minute"]="INTERVALO"
        return result
    return result

def validate_complete(r,table,ms,prev):
    if not fixtures_valid(ms) or not all(final(m) for m in ms):raise ValueError("10 placares finais exigidos")
    if any(t["j"]!=r or t["w"]+t["d"]+t["l"]!=r or t["points"]!=3*t["w"]+t["d"] for t in table):raise ValueError("Contagem de jogos divergente")
    if sum(t["gd"] for t in table)!=0 or sum(t["w"] for t in table)!=sum(t["l"] for t in table):raise ValueError("Classificação inconsistente")
    if prev:
        p={t["team"]:t for t in prev}
        for m in ms:
            for n,gf,ga in [(m["home"],m["h"],m["a"]),(m["away"],m["a"],m["h"])]:
                t=next(t for t in table if t["team"]==n);q=p[n]
                if t["points"]-q["points"]!=(3 if gf>ga else 1 if gf==ga else 0):raise ValueError("Placar diverge dos pontos: "+n)
                if q.get("gd") is not None and t["gd"]-q["gd"]!=gf-ga:raise ValueError("Placar diverge do saldo: "+n)

errors=[]; changed=False; successes=0; cross=data.get("crossVerifiedThrough",0); last=data["latestComplete"]
try:schedule=read_schedule()
except Exception as e:schedule={};errors.append("Agenda: "+str(e)[:140])
try:
    espn,espn_issues=read_espn()
    espn_health=dict(configured=True,ok=len(espn_issues)<7,matches=len(espn),message=("; ".join(espn_issues[:2]) if espn_issues else "Consulta pública concluída"))
except Exception as e:
    espn={};espn_health=dict(configured=True,ok=False,matches=0,message=str(e)[:140]);errors.append("ESPN: "+str(e)[:140])
try:
    football_data,football_health=read_football_data()
except Exception as e:
    football_data={};football_health=dict(configured=True,ok=False,matches=0,message=str(e)[:140]);errors.append("football-data.org: "+str(e)[:140])
try:
    api_football,api_health=read_api_football(schedule)
except Exception as e:
    api_football={};api_health=dict(configured=True,ok=False,matches=0,message=str(e)[:140]);errors.append("API-Football: "+str(e)[:140])
if not schedule:errors.append("Agenda: nenhuma partida retornada pela fonte pública")
if not espn:errors.append("ESPN: nenhum jogo ao vivo/final reconhecido na janela consultada")

for r in range(1,last+1):
    existing=data["rounds"][str(r)]
    if len(existing["matches"])==10:continue
    candidate=list(schedule.get(r,{}).values())
    if not fixtures_valid(candidate):continue
    for m in candidate:
        key=(m["home"],m["away"])
        for _,feed in (("ESPN",espn),("football-data.org",football_data),("API-Football",api_football)):
            if key in feed and final(feed[key]) and not final(m):m.update(feed[key])
    if not all(final(m) for m in candidate):continue
    try:
        prev={t["team"]:t for t in data["rounds"].get(str(r-1),{}).get("table",[])}
        cur={t["team"]:t for t in existing["table"]}
        for m in candidate:
            for n,gf,ga in [(m["home"],m["h"],m["a"]),(m["away"],m["a"],m["h"])]:
                p=prev.get(n,{"points":0})["points"]
                if cur[n]["points"]-p!=(3 if gf>ga else 1 if gf==ga else 0):raise ValueError("pontos")
        refs={(m["home"],m["away"]):m for m in candidate}
        if any(final(m) and ((m["home"],m["away"]) not in refs or not same(m,refs[(m["home"],m["away"])])) for m in existing["matches"]):raise ValueError("placar preservado")
        existing["matches"]=candidate;changed=True;successes+=1
    except Exception as e:errors.append(f"R{r}: histórico divergente ({e})")

archive_health=dict(configured=True,ok=bool(schedule),matches=sum(len(v) for v in schedule.values()),message="Agenda e arquivo de rodadas disponíveis" if schedule else "Fonte de agenda indisponível")
for r in range(max(1,last+1),39):
    existing=data["rounds"].get(str(r),{"status":"future","table":[],"matches":[]})
    try:
        archive_ok=True
        try:
            table,games,crests,url=read_archive(r)
            archive_health["roundsAvailable"]=archive_health.get("roundsAvailable",0)+1
        except Exception as e:
            archive_ok=False;table=existing.get("table",[]);games={};crests={};url=existing.get("source") or base
            archive_health["roundErrors"]=archive_health.get("roundErrors",0)+1
            errors.append(f"R{r}: arquivo de rodada indisponível ({str(e)[:90]})")
        if crests:
            icons=data.setdefault("crests",{})
            for n,src in crests.items():
                if n in icons:continue
                try:
                    raw=get(src,150_000)
                    typ="png" if raw.startswith(b"\x89PNG\r\n\x1a\n") else "webp" if raw.startswith(b"RIFF") and raw[8:12]==b"WEBP" else "jpeg" if raw.startswith(b"\xff\xd8") else None
                    if typ:icons[n]="data:image/"+typ+";base64,"+base64.b64encode(raw).decode();changed=True
                except Exception:pass
        schedule_r=schedule.get(r,{})
        merged={(m["home"],m["away"]):m.copy() for m in existing.get("matches",[])}
        for key,m in schedule_r.items():
            if key not in merged:merged[key]=m.copy()
            elif not merged[key].get("date"):merged[key]["date"]=m.get("date")
        keys=set(merged)|set(games)|set(schedule_r)
        ms=[]
        for key in keys:
            base_match=merged.get(key) or games.get(key) or schedule_r.get(key)
            if not base_match:continue
            archive_observation=games.get(key)
            if not archive_observation and final(schedule_r.get(key,{})):archive_observation=schedule_r[key]
            observations=[]
            if archive_observation:observations.append(("Rodada a Rodada",archive_observation))
            for source,feed in (("API-Football",api_football),("ESPN",espn),("football-data.org",football_data)):
                if key in feed:observations.append((source,feed[key]))
            result_match=reconcile_match(base_match,observations)
            result_match["home"],result_match["away"]=key
            result_match["date"]=base_match.get("date") or result_match.get("date")
            result_match["source"]=url
            if live(result_match) and observations:result_match["lastSeenAt"]=now
            elif live(result_match) and result_match.get("lastSeenAt"):
                try:
                    seen=dt.datetime.fromisoformat(result_match["lastSeenAt"])
                    if dt.datetime.now(dt.timezone.utc)-seen>dt.timedelta(minutes=35):
                        result_match["status"]="stale";result_match["minute"]="Sem atualização há mais de 35 min";result_match["stale"]=True
                except Exception:pass
            ms.append(result_match)
        ms.sort(key=lambda m:(m.get("date") or "",m["home"]))
        if not fixtures_valid(ms):raise ValueError("Agenda incompleta")
        prev_round=data["rounds"].get(str(r-1),{})
        prev=prev_round.get("table",[])
        table_valid=False
        if archive_ok and len(table)==20 and len(prev)==20 and prev_round.get("status")=="complete":
            old={t["team"]:t for t in prev};new={t["team"]:t for t in table}
            for m in ms:
                if not final(m):continue
                for n,gf,ga in [(m["home"],m["h"],m["a"]),(m["away"],m["a"],m["h"])]:
                    p=old[n];t=new[n];gain=(3 if gf>ga else 1 if gf==ga else 0)
                    if t["j"]!=p["j"]+1 or t["points"]!=p["points"]+gain:raise ValueError("Tabela parcial diverge dos placares: "+n)
            all_final=all(final(m) for m in ms)
            if all_final:validate_complete(r,table,ms,prev)
            table_valid=True
        else:table=existing.get("table",[])
        final_count=sum(final(m) for m in ms)
        live_count=sum(live(m) for m in ms)
        all_final=final_count==10 and not any(m.get("conflict") for m in ms)
        dual=sum(1 for m in ms if final(m) and len(set(m.get("sources",[])))>=2 and not m.get("conflict"))
        conflicts=sum(1 for m in ms if m.get("conflict"))
        state="complete" if all_final and table_valid else "partial" if final_count or live_count else "future"
        if dual==10 and all_final and table_valid:cross=max(cross,r)
        detail=f"Jogos: {final_count}/10 encerrados; {live_count} ao vivo/intervalo; {conflicts} divergências. Placar confirmado por 2+ fontes: {dual}/10. "+("Tabela conferida." if table_valid else "Classificação oficial ainda não validada.")
        result=dict(status=state,table=table,matches=ms,source=url,detail=detail,crossVerified=dual)
        successes+=1
        if result!=existing:data["rounds"][str(r)]=result;changed=True
    except Exception as e:errors.append(f"R{r}: {str(e)[:140]}")
    time.sleep(.4)
last=0
for r in range(1,39):
    if data["rounds"].get(str(r),{}).get("status")!="complete":break
    last=r
data["latestComplete"]=last

# Revalidar a última rodada completa com as fontes independentes disponíveis.
cross_report=None
if last>0:
    existing=data["rounds"].get(str(last),{})
    if existing.get("status")=="complete" and len(existing.get("matches",[]))==10:
        cross_table=existing.get("table",[])
        archive_games={}
        archive_url=existing.get("source") or base
        try:
            fresh_table,archive_games,_,archive_url=read_archive(last)
            if len(fresh_table)==20:cross_table=fresh_table
        except Exception as e:
            errors.append(f"R{last}: arquivo indisponível na verificação cruzada ({str(e)[:80]})")
        reconciled=[]
        for old in existing.get("matches",[]):
            key=(old.get("home"),old.get("away"))
            if not all(key):continue
            observations=[]
            archive_observation=archive_games.get(key)
            if archive_observation:
                observations.append(("Rodada a Rodada",archive_observation))
            else:
                scheduled=(schedule.get(last,{}) or {}).get(key)
                if scheduled and final(scheduled):observations.append(("Rodada a Rodada",scheduled))
            for source,feed in (("API-Football",api_football),("ESPN",espn),("football-data.org",football_data)):
                observation=feed.get(key)
                if observation:observations.append((source,observation))
            result_match=reconcile_match(old,observations)
            result_match["home"],result_match["away"]=key
            result_match["date"]=old.get("date") or result_match.get("date")
            result_match["source"]=archive_url
            reconciled.append(result_match)
        if len(reconciled)==10:
            dual=sum(1 for m in reconciled if final(m) and len(set(m.get("sources",[])))>=2 and not m.get("conflict"))
            conflicts=sum(1 for m in reconciled if m.get("conflict"))
            table_valid=False
            try:
                previous=data["rounds"].get(str(last-1),{}).get("table",[])
                if len(cross_table)==20 and len(previous)==20 and fixtures_valid(reconciled) and all(final(m) and not m.get("conflict") for m in reconciled):
                    validate_complete(last,cross_table,reconciled,previous)
                    table_valid=True
            except Exception as e:
                errors.append(f"R{last}: classificação não validada na conferência cruzada ({str(e)[:90]})")
            verified=dual==10 and conflicts==0 and table_valid
            detail=f"R{last}: {dual}/10 placares confirmados por 2+ fontes; {conflicts} divergências; "+("classificação consistente." if table_valid else "classificação ainda não validada.")
            report=dict(round=last,verifiedMatches=dual,totalMatches=10,conflicts=conflicts,tableValidated=table_valid,status="verified" if verified else "partial",detail=detail,checkedAt=now)
            old_check=existing.get("crossCheck") or {}
            if reconciled!=existing.get("matches",[]):
                existing["matches"]=reconciled
                changed=True
            if existing.get("crossVerified")!=dual:
                existing["crossVerified"]=dual
                changed=True
            fields=("round","verifiedMatches","totalMatches","conflicts","tableValidated","status","detail")
            if any(old_check.get(k)!=report.get(k) for k in fields):
                existing["crossCheck"]=report
                existing["crossCheckDetail"]=detail
                changed=True
            else:
                report["checkedAt"]=old_check.get("checkedAt",now)
                existing["crossCheck"]=report
            if verified:cross=max(cross,last)
            old_global=data.get("crossValidation") or {}
            if any(old_global.get(k)!=report.get(k) for k in fields):
                data["crossValidation"]=report
                changed=True
            else:
                report["checkedAt"]=old_global.get("checkedAt",report["checkedAt"])
                data["crossValidation"]=report
            cross_report=report
        else:
            errors.append(f"R{last}: não foi possível reconciliar os 10 jogos da rodada para validação cruzada")

# Reconstruir gols pró, gols contra e saldo em cada fotografia da classificação.
goal_totals={n:dict(j=0,w=0,d=0,l=0,points=0,gf=0,ga=0,gd=0) for n in teams}
goal_stats_through=0
for r in range(1,last+1):
    round_data=data["rounds"].get(str(r),{})
    ms=round_data.get("matches",[])
    if not fixtures_valid(ms) or not all(final(m) and not m.get("conflict") for m in ms):break
    appearances={}
    for m in ms:
        for name,gf,ga in ((m["home"],m["h"],m["a"]),(m["away"],m["a"],m["h"])):
            appearances[name]=appearances.get(name,0)+1
            t=goal_totals[name]
            t["j"]+=1
            t["gf"]+=gf
            t["ga"]+=ga
            t["gd"]+=gf-ga
            t["w"]+=int(gf>ga)
            t["d"]+=int(gf==ga)
            t["l"]+=int(gf<ga)
            t["points"]+=3 if gf>ga else 1 if gf==ga else 0
    if set(appearances)!=teams or any(appearances.get(n)!=1 for n in teams):break
    table=round_data.get("table",[])
    if len(table)!=20:break
    valid=True
    for row in table:
        t=goal_totals[row["team"]]
        if any(t[k]!=row[k] for k in ("j","w","d","l","points")):
            errors.append(f"R{r}: placares não conferem com pontos/V-E-D de {row['team']}")
            valid=False
            break
        if row.get("gd") is not None and row["gd"]!=t["gd"]:
            errors.append(f"R{r}: saldo publicado diverge dos placares de {row['team']}")
            valid=False
            break
    if not valid:break
    for row in table:
        t=goal_totals[row["team"]]
        for key in ("gf","ga","gd"):
            if row.get(key)!=t[key]:
                row[key]=t[key]
                changed=True
    goal_stats_through=r
if goal_stats_through and data.get("goalStatsValidatedThrough")!=goal_stats_through:
    data["goalStatsValidatedThrough"]=goal_stats_through
    changed=True

provider_status={
    "archive":archive_health,
    "espn":espn_health,
    "football_data":football_health,
    "api_football":api_health,
    "cbf":dict(configured=True,ok=None,matches=0,message="Referência oficial para conferência; sem coleta automatizada")
}
provider_status["activeCount"]=sum(1 for key in ("archive","espn","football_data","api_football") if provider_status[key].get("ok") is True)
if provider_status!=data.get("providers"):data["providers"]=provider_status;changed=True
sync_message="Fontes automáticas: ESPN + football-data.org + API-Football + agenda/arquivo Rodada a Rodada. Consulta normal agendada a cada 5 minutos. API-Football respeita a janela de partidas e o limite do plano gratuito. Divergências são sinalizadas; placares conflitantes não são tratados como confirmados. CBF: referência oficial para conferência."
sync_message+=" "+("; ".join(errors) if errors else "Sem falhas relevantes nesta consulta.")
if data.get("sync")!=sync_message:data["sync"]=sync_message;changed=True
if changed:
    data["lastVerified"]=now
    data["checked"]=now
    data["updated"]=now
if data.get("crossVerifiedThrough")!=cross:
    data["crossVerifiedThrough"]=cross
    changed=True
path.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":")))
print(data["sync"])
