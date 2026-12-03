
import pickle,numpy as np,sys,datetime as dt,json,lightgbm as lgb
from collections import defaultdict
champs,ex=pickle.load(open('/tmp/c9dex.pkl','rb')); C=len(champs)
TEST0=dt.datetime(2026,1,1,tzinfo=dt.timezone.utc).timestamp()/86400
VAL0=dt.datetime(2025,8,1,tzinfo=dt.timezone.utc).timestamp()/86400
# champion similarity from player pools seen before TEST0
P=[]
for e in ex:
    if e['t']<TEST0 and e['k']==0:
        for o in e['own']+e['opp']: P.append(o[0])
M=np.array([v/np.linalg.norm(v) for v in P if v.sum()>0]); Sim=M.T@M; d=np.sqrt(np.diag(Sim))+1e-9; Sim=Sim/d[:,None]/d[None,:]
def side(lst):
    if not lst: z=np.zeros(C); return z,z,np.full(C,999.),z,z,z
    rw=np.stack([o[1] for o in lst]); a=np.stack([o[0] for o in lst]); last=np.stack([o[2] for o in lst])
    sh=a/np.maximum(a.sum(1,keepdims=True),1)
    aff=np.stack([Sim@(x/max(x.sum(),1)) for x in a]); aff=aff/np.maximum(aff.max(1,keepdims=True),1e-9)
    return rw.max(0),sh.max(0),last.min(0),aff.max(0),rw.sum(0),(aff*0+1).sum(0)*0+len(lst)
def feats(e):
    orw,osh,olast,oaff,orws,on=side(e['own']); prw,psh,plast,paff,prws,pn=side(e['opp'])
    m=e['meta']; a=e['ts_own']; b=e['ts_opp']
    isb=1.0 if e['kind']=='b' else 0.0
    cols=[orw,osh,olast,oaff,orws,prw,psh,plast,paff,m['pp'],m['pres'],m['pb'],a['bby'],a['tp'],a['bag'],b['bby'],b['tp'],b['bag'],
          oaff*m['pres'],paff*m['pres'],np.full(C,e['k']),np.full(C,isb),np.full(C,e['gn']),np.full(C,e['nburn']),on]
    return np.stack(cols,1)
names='own_rw own_share own_last own_aff own_rwsum opp_rw opp_share opp_last opp_aff patch_pick patch_pres patch_ban team_bans team_picks banned_vs_team opp_bans opp_picks banned_vs_opp ownaff_pres oppaff_pres slot isban game nburn n_open'.split()
rows=[];lab=[];grp=[];split=[];info=[];rec=[]
for e in ex:
    F=feats(e); avail=np.ones(C,bool); avail[e['unavail']]=False
    cheap=np.maximum(F[:,0],F[:,5])+F[:,10]*3+F[:,12]+F[:,3]*F[:,10]+F[:,8]*F[:,10]
    cheap[~avail]=-1e9
    idx=np.argsort(-cheap)[:60]; idx=idx[avail[idx]]
    rec.append(e['y'] in idx)
    rows.append(F[idx].astype(np.float32)); lab.append((idx==e['y']).astype(np.float32)); grp.append(len(idx))
    split.append(0 if e['t']<VAL0 else (1 if e['t']<TEST0 else 2)); info.append((e['kind'],e['gn'],idx,e['y'],F))
print('cand recall',round(np.mean(rec),3),'n',len(ex)); split=np.array(split)
def cat(ss):
    ii=np.where(np.isin(split,ss))[0]
    return np.concatenate([rows[i] for i in ii]),np.concatenate([lab[i] for i in ii]),np.array([grp[i] for i in ii],np.int32),ii
def sc_split(pred,ii):
    out=[];o=0
    for i in ii: out.append(pred[o:o+grp[i]]); o+=grp[i]
    return out
def evalg(scs,ii):
    out={}
    for name,cond in [('all',lambda k,g:True),('picks',lambda k,g:k=='p'),('bans',lambda k,g:k=='b'),('picks_g3+',lambda k,g:k=='p' and g>=3),('bans_g3+',lambda k,g:k=='b' and g>=3),('all_g3+',lambda k,g:g>=3),('all_g1',lambda k,g:g==1)]:
        h=[]
        for s,i in zip(scs,ii):
            k,g,idx,y,F=info[i]
            if not cond(k,g): continue
            if y not in idx: h.append((0,0,0)); continue
            ys=s[list(idx).index(y)]; r=(s>ys).sum(); h.append((r<1,r<3,r<5))
        h=np.array(h); out[name]=[len(h)]+[round(100*h[:,j].mean(),1) for j in range(3)]
    return out
Xtr,ytr,gtr,itr=cat([0]); Xva,yva,gva,iva=cat([1]); Xte,yte,gte,ite=cat([2])
best=None
for nl,lr in [(15,0.05),(31,0.05),(63,0.05)]:
    p=dict(objective='lambdarank',learning_rate=lr,num_leaves=nl,min_data_in_leaf=50,bagging_fraction=0.8,bagging_freq=1,feature_fraction=0.8,verbose=-1,eval_at=[5],metric='ndcg',num_threads=8)
    m=lgb.train(p,lgb.Dataset(Xtr,ytr,group=gtr),600,valid_sets=[lgb.Dataset(Xva,yva,group=gva)],callbacks=[lgb.early_stopping(40,verbose=False)])
    v=evalg(sc_split(m.predict(Xva,num_iteration=m.best_iteration),iva),iva); print(nl,lr,m.best_iteration,v['all'],v['picks'],v['bans'],flush=True)
    if best is None or v['all'][3]>best[0]: best=(v['all'][3],nl,lr,m.best_iteration)
Xa,ya,ga,ia=cat([0,1])
p=dict(objective='lambdarank',learning_rate=best[2],num_leaves=best[1],min_data_in_leaf=50,bagging_fraction=0.8,bagging_freq=1,feature_fraction=0.8,verbose=-1,num_threads=8)
m=lgb.train(p,lgb.Dataset(Xa,ya,group=ga),max(best[3],50))
res={'best':best,'model':evalg(sc_split(m.predict(Xte),ite),ite)}
def base(fn): return evalg([fn(info[i][4])[info[i][2]] for i in ite],ite)
res['own_rw']=base(lambda F:F[:,0]+1e-6*F[:,1])
res['team_bans']=base(lambda F:F[:,12]+1e-6*F[:,10])
res['opp_rw']=base(lambda F:F[:,5]+1e-6*F[:,10])
res['patch_pres']=base(lambda F:F[:,10])
res['naive_mix']=base(lambda F:np.where(F[:,21]>0, F[:,12]+1e-6*F[:,10], F[:,0]+1e-6*F[:,1]))
res['imp']=dict(zip(names,m.feature_importance('gain').round().tolist()))
print(json.dumps(res))
m.save_model('/tmp/c9draft.lgb')
