
import csv,collections,sys,json,datetime as dt,numpy as np,pickle
D=sys.argv[1]; DR=sys.argv[2]
S={r['series_id']:r for r in csv.DictReader(open(D+'/lol/series.csv'))}
G={r['game_id']:r for r in csv.DictReader(open(D+'/meta/games.csv')) if r['title']=='lol'}
R=[r for r in csv.DictReader(open(D+'/meta/rosters.csv')) if r['title']=='lol' and r['participation_status']=='active']
def ts(s): return dt.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp()/86400
acts=collections.defaultdict(list)
for ln in open(DR):
    a=json.loads(ln); acts[a['g']].append(a)
games=collections.defaultdict(list)
for r in R: games[r['game_id']].append(r)
champs=sorted({r['character_name'] for r in R}|{a['champ'] for v in acts.values() for a in v if a['champ']}); CI={c:i for i,c in enumerate(champs)}; C=len(champs)
gl=[]
for gid,v in games.items():
    g=G.get(gid); s=S.get(v[0]['series_id'])
    if not g or not s or len(v)!=10: continue
    t=ts(g['started_at']) if g['started_at'] else ts(s['scheduled_start'])+int(g['game_number'])/24
    gl.append((t,int(g['game_number']),gid,s['series_id'],s['event'],g['patch'],v))
gl.sort(key=lambda x:x[0])
TRAIN0=ts('2025-04-01T00:00:00Z')
hist=collections.defaultdict(list); tbans=collections.defaultdict(list); tpicks=collections.defaultdict(list); bagainst=collections.defaultdict(list)
patchpres=collections.defaultdict(lambda: np.zeros(C)); patchpick=collections.defaultdict(lambda: np.zeros(C)); patchban=collections.defaultdict(lambda: np.zeros(C)); patchgames=collections.Counter()
burn=collections.defaultdict(set)
def decay(lst,t,hl):
    v=np.zeros(C)
    for tt,c in lst: v[c]+=0.5**((t-tt)/hl)
    return v
def pstate(p,t):
    a=np.zeros(C); last=np.full(C,999.)
    for tt,c in hist[p]: a[c]+=1; last[c]=min(last[c],t-tt)
    return dict(a=a,rw=decay(hist[p],t,45),last=last,n=len(hist[p]))
ex=[]
for (t,gn,gid,sid,ev,patch,v) in gl:
    seq=[a for a in acts.get(gid,[]) if a['type'] in ('team-banned-character','team-picked-character') and a['champ'] in CI]
    teams=sorted({r['team_id'] for r in v})
    ok = len(seq)>=18 and all(a['team'] in teams for a in seq)
    if t>=TRAIN0 and ok:
        roster={tm:[r for r in v if r['team_id']==tm] for tm in teams}
        champ2player={CI[r['character_name']]:r['player_id'] for r in v}
        PS={r['player_id']:pstate(r['player_id'],t) for r in v}
        ng=max(patchgames[patch],1)
        meta=dict(pp=patchpick[patch]/ng,pres=patchpres[patch]/ng,pb=patchban[patch]/ng)
        teamst={tm:dict(bby=decay(tbans[tm],t,30),tp=decay(tpicks[tm],t,30),bag=decay(bagainst[tm],t,30)) for tm in teams}
        used=set(CI[c] for c in burn[sid]); assigned=set()
        for k,a in enumerate(seq):
            c=CI[a['champ']]; tm=a['team']; op=[x for x in teams if x!=tm][0]
            if c not in used:
                own=[PS[r['player_id']] for r in roster[tm] if r['player_id'] not in assigned]
                opp=[PS[r['player_id']] for r in roster[op] if r['player_id'] not in assigned]
                ex.append(dict(t=t,gn=gn,sid=sid,gid=gid,ev=ev,k=k,kind=a['type'][5],team=tm,y=c,unavail=np.array(sorted(used),int),
                    own=[(o['a'],o['rw'],o['last'],o['n']) for o in own], opp=[(o['a'],o['rw'],o['last'],o['n']) for o in opp],
                    meta=meta, ts_own=teamst[tm], ts_opp=teamst[op], nburn=len(burn[sid])))
            used.add(c)
            if a['type']=='team-picked-character' and c in champ2player: assigned.add(champ2player[c])
    # update
    for r in v:
        c=CI[r['character_name']]; hist[r['player_id']].append((t,c)); patchpick[patch][c]+=1
    for a in acts.get(gid,[]):
        if a['champ'] not in CI or a['type'] not in ('team-banned-character','team-picked-character'): continue
        c=CI[a['champ']]; patchpres[patch][c]+=1
        if a['type']=='team-banned-character':
            patchban[patch][c]+=1; tbans[a['team']].append((t,c))
            for o in {r['team_id'] for r in v}-{a['team']}: bagainst[o].append((t,c))
        else: tpicks[a['team']].append((t,c))
    for r in v: burn[sid].add(r['character_name'])
    patchgames[patch]+=1
pickle.dump((champs,ex),open('/tmp/c9dex.pkl','wb'))
print('ex',len(ex),collections.Counter(e['kind'] for e in ex))
