"""Train the V4 material + art-direction head over frozen V2/V3 geometry."""
import train
from train_composition import fit_composition
from train import F, OUT, EPOCHS, SEED, activate
from encode import embeddings, MODEL_ID
import numpy as np
from base64 import b64encode
from hashlib import sha256
import time
import json

DIR = OUT/'v4'
REG = ['coverage','thickness','shine','wear','strength']
GROUPS = dict(surface='wood dark copper iron steel', trim='wood bronze silver gold',
              style='light regal grim mighty', age='new old', gloss='matte polished', grade='light heavy')
CATS = {k:['keep']+v.split() for k,v in GROUPS.items()}


def labels(row):
    """Synthetic art-direction targets, not historical scantling measurements.
    Mask unrequested regressions. Never teach an unspecified finish as new."""
    a = row['labels']
    length, beam, guns, sweeps, decor, raised, masts, ram = row['context']
    depth = 5*guns+5*beam+4*length-7*sweeps
    cov, gauge = {'steel':(82,64), 'iron':(80,58), 'copper':(62,18)}.get(a.get('surface'),(None,None))
    if a.get('grade')=='heavy':
        cov, gauge = 96,90
    elif a.get('grade')=='light':
        cov, gauge = 38,29
    elif a.get('style')=='mighty' and cov is not None:
        # Presence suggests a belt. Heavy protection is a separate intent.
        cov, gauge = 51,47
    if cov is not None:
        cov, gauge = min(100,cov+depth*.32), min(100,gauge+depth*.63)
    shine = dict(matte=12,polished=94).get(a.get('gloss'))
    wear = dict(new=6,old=93).get(a.get('age'))
    strength = dict(mighty=95,regal=85,light=75,grim=83).get(a.get('style'))
    if a.get('style')=='mighty' and 'grade' not in a:
        strength=81
    if strength is not None:
        strength = min(100,strength+4*decor+2*raised-3*ram)
    return [cov,gauge,shine,wear,strength], [int(a.get(k,'keep')==v) for k,values in CATS.items() for v in values]


def train_wear(lookup):
    """Learn independent sail, light, palette and profile decisions from the
    same BGE embedding. Reuse V4 negatives, leave existing V4 weights intact."""
    data=(DIR/'sea-wear.json').read_bytes()
    rows=json.loads(data)['rows']
    texts=[r['text'] for r in rows]
    assert len(set(texts))==len(texts)
    unseen=sorted(set(texts)-lookup.keys())
    vectors={**lookup,**dict(zip(unseen,embeddings(unseen,'v4/sea-wear.npz')))}
    x=np.array([vectors[t] for t in texts],F)
    x.astype('<f4').tofile(DIR/'sea-wear.f32')
    ii=[i for i,r in enumerate(rows) if r['split']=='train']
    labels=[rows[i]['labels'] for i in ii]
    # Give scarce positive and explicit opt-out examples extra weight.
    idx=ii+[i for i in ii if rows[i]['labels']]*3
    reg=['tatter','ghostlight','rise','tiers']
    classes=dict(canvas=['keep','torn','intact'],light=['keep','jade','off'],
                 profile=['keep','tall'],patina=['keep','ashen'])
    a=[rows[i]['labels'] for i in idx]
    nums=np.array([[l.get(k) for k in reg] for l in a],F)
    mask=np.isfinite(nums).astype(F)
    center=np.nanmean(nums,0)
    scale=np.maximum(np.nanstd(nums,0),F(.25))
    cats=np.array([[l.get(k,'keep')==v for k,group in classes.items() for v in group] for l in a],F)
    y=np.column_stack([np.nan_to_num((nums-center)/scale),cats])
    x=x[idx]
    mu=x.mean(0)
    sd=np.maximum(x.std(0),F(.003))
    schema=dict(features='sea-wear-1',reg=reg,classes=classes,inputs=512,hidden=64,outputs=y.shape[1])
    params=train.fit((x-mu)/sd,y,mask,schema)
    raw=[mu,sd,center,scale]+params
    assert all(np.isfinite(v).all() for v in raw)
    schema['weights']=b64encode(b''.join(v.astype('<f4').tobytes() for v in raw)).decode()
    stats=dict(train=len(ii),test=len(rows)-len(ii),tagged=sum(bool(l) for l in labels),
               parameters=sum(v.size for v in params),datasetSHA256=sha256(data).hexdigest())
    return schema,stats


def main():
    start=time.perf_counter()
    data=(DIR/'styles.json').read_bytes()
    meta=json.loads(data)
    rows=meta['rows']
    texts=sorted({r['text'] for r in rows})
    vs=embeddings(texts,'v4/styles.npz')
    lookup=dict(zip(texts,vs))
    x=np.column_stack([np.array([lookup[r['text']] for r in rows]),np.array([r['context'] for r in rows],F)])
    ii,jj=[np.array([i for i,r in enumerate(rows) if r['split']==part]) for part in ['train','test']]
    train_texts={rows[i]['text'] for i in ii}
    assert train_texts.isdisjoint({rows[i]['text'] for i in jj})
    assert set(meta['held']).isdisjoint({rows[i]['card'] for i in ii})
    mu=x[ii].mean(0)
    sd=np.maximum(x[ii].std(0),F(.003))
    sd[512:]=np.maximum(sd[512:],.32)
    x=(x-mu)/sd
    nums,cats=zip(*(labels(rows[i]) for i in ii))
    nums=np.array(nums,F)
    mask=np.isfinite(nums).astype(F)
    center=np.nanmean(nums,0)
    scale=np.maximum(np.nanstd(nums,0),F(4))
    y=np.column_stack([np.nan_to_num((nums-center)/scale),np.array(cats,F)])
    schema=dict(version=4,encoder=MODEL_ID,features=meta['revision'],reg=REG,classes=CATS,
                inputs=x.shape[1],hidden=128,outputs=y.shape[1])
    tick=time.perf_counter()
    params=train.fit(x[ii],y,mask,schema)
    w,b,u,d=params
    logits=activate(x[jj]@w+b)@u+d
    raw=[mu,sd,center,scale]+params
    assert all(np.isfinite(a).all() for a in raw)
    schema['weights']=b64encode(b''.join(a.astype('<f4').tobytes() for a in raw)).decode()
    schema['wear'],wear_stats=train_wear(lookup)
    schema['composition'],composition_stats=fit_composition()
    model=json.dumps(schema,separators=(',',':')).encode()
    (DIR/'ship-mlp-v4.json').write_bytes(model)
    stats=dict(seed=SEED,epochs=EPOCHS,wear=wear_stats,composition=composition_stats,
               train=len(ii),test=len(jj),trainPhrases=len(train_texts),
               testPhrases=len(texts)-len(train_texts),trainCards=len({rows[i]['card'] for i in ii}-{None}),
               heldOut=meta['held'],neurons=[schema[k] for k in ['inputs','hidden','outputs']],
               parameters=sum(a.size for a in params),modelBytes=len(model),datasetSHA256=sha256(data).hexdigest(),
               modelSHA256=sha256(model).hexdigest(),preprocessSeconds=round(tick-start,3),
               seconds=round(time.perf_counter()-tick,3))
    for ver,folder in [(2,'rag'),(3,'v3')]:
        stats[f'v{ver}SHA256']=sha256((OUT/folder/f'ship-mlp-v{ver}.json').read_bytes()).hexdigest()
    fixtures=[dict(i=int(i),scores=logits[j].tolist()) for j,i in enumerate(jj) if j%11==0]
    for name,value in [('training',stats),('fixtures',fixtures),('texts',texts)]:
        (DIR/(name+'.json')).write_text(json.dumps(value,ensure_ascii=False,indent=2),encoding='utf8')
    vs.astype('<f4').tofile(DIR/'vectors.f32')
    print(stats)


if __name__=='__main__':
    main()
