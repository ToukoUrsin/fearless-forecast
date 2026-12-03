
import json,sys,zstandard as z,io,os,glob
D=sys.argv[1]; out=open(sys.argv[2],'w')
for f in sorted(glob.glob(D+'/lol/events_*_grid.jsonl.zst')):
    sid=f.split('_')[1]
    lines=io.TextIOWrapper(z.ZstdDecompressor().stream_reader(open(f,'rb')),encoding='utf-8')
    gid=None; seq=[]
    for ln in lines:
        if 'character' not in ln and 'started-game' not in ln: continue
        e=json.loads(ln)
        for ev in e['events']:
            t=ev['type']
            if t in ('team-banned-character','team-picked-character','team-!banned-character','team-!picked-character'):
                ss=ev.get('seriesState') or {}
                gs=[g for g in ss.get('games',[]) if g.get('started') or True]
                # current game = last game in state with id
                g=gs[-1]['id'] if gs else None
                out.write(json.dumps({'s':sid,'g':g,'t':e['occurredAt'],'type':t,'team':ev['actor']['id'],'champ':ev['target']['stateDelta'].get('name') if ev['target'].get('stateDelta') else None,'cid':ev['target']['id']})+'\n')
out.close()
