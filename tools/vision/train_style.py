"""Fit the shared visual MLP with extra drawings and disjoint 3D appearances."""
import argparse
from collections import Counter
import hashlib
import json
import time
from pathlib import Path
import train_unified as joint
from train_unified import np, root, frames, source, ids, model_dir

out = root/'style'
profiles = out/'profiles'

def validate(folder, f):
    assert f['id'] in ids and Path(f['file']).parent==Path('frames')
    masts = f['plan']['rig']['masts']
    boxes = f.get('boxes',[])
    assert len(boxes)==len(masts) and len(masts)<=5
    assert all(m['sail'] in joint.sails for m in masts)
    # Reconstruct the canvas padding of the synthetic profiles. Their second
    # random number determines format (after horizon, then aspect ratio).
    px,py = f.get('px',0),f.get('py',0)
    if folder==profiles:
        state = f['key']
        for _ in range(2):
            state = (1664525*state+1013904223)%(2**32)
        py = 28 if state/2**32 < .42 else 0
    for x,y,u,v in boxes:
        assert np.isfinite([x,y,u,v]).all() and u>x and v>y
        w = max(0,min(u,1-px/224)-max(x,px/224))
        h = max(0,min(v,1-py/224)-max(y,py/224))
        if w*h < .75*(u-x)*(v-y):
            return False
    return True

def prepare():
    gallery,rows = joint.load_data('all')
    renders = frames(out)
    drawings = frames(profiles)
    assert Counter(f['split'] for f in renders)=={'train':1536,'val':256,'test':512}
    assert len(drawings)==2048 and all(f['split']=='train' for f in drawings)
    reserved = {311}
    for folder in (root,root/'rig',root/'blind',root/'fusion/holdout',root/'unified/pairs',root/'unified/variants'):
        reserved.update(f['seed'] for f in frames(folder))
    splits,styles = {},{}
    withheld,omitted = set(),0
    for folder,records in ((out,renders),(profiles,drawings)):
        for f in records:
            assert f['seed'] not in reserved
            for k,v in ((splits,f['seed']),(styles,f['style'])):
                assert k.setdefault(v,f['split'])==f['split']
            if f['split']=='test':
                withheld.add(source(folder/f['file']))
                continue
            if not validate(folder,f):
                assert f['split']=='train','Do not discard evaluation rows'
                omitted+=1
                continue
            rows.append((folder,f))
    assert len(withheld)==512
    keys = [source(folder/f['file']) for folder,f in rows]
    assert withheld.isdisjoint(keys) and len(set(keys))==len(keys)
    assert all(p.exists() for p in keys), 'Extract patch descriptors first'
    print('Excluded',omitted,'training frames for cropping. Train/val images:',Counter(f['split'] for _,f in rows))
    return gallery,rows,keys

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--reuse',action='store_true')
    parser.add_argument('--seed',type=int,default=449)
    parser.add_argument('--output',type=Path,default=model_dir/'vision-style.json')
    args=parser.parse_args()
    start=time.monotonic()
    gallery,rows,keys=prepare()
    cache=out/'features.npz'
    digest=hashlib.sha256(Path(joint.__file__).read_bytes()+
        json.dumps((rows,keys),default=str).encode()).hexdigest()
    if args.reuse and cache.exists():
        with np.load(cache) as packed:
            assert str(packed['key'])==digest,'Feature cache changed. Run again without --reuse.'
            f={k:packed[k] for k in packed.files if k!='key'}
    else:
        f=joint.descriptors(rows)
        np.savez(cache,key=digest,**f)
    print('Feature preparation',round(time.monotonic()-start,1),'s',flush=True)
    data=joint.dataset(gallery,rows,f)
    # Projected boxes are available on all new renders. Give these complete
    # scenes the standard supervision weight instead of the paired-edit weight.
    # Drawings only approximate deck geometry and retain the lower weight.
    for i,(folder,frame) in enumerate(rows):
        if folder==out and frame['split']=='train':
            data[5][i]=False
    model=joint.train(data,f,224,46,args.seed)
    model['revision']=3  # Existing binary16 layout, new model revision
    args.output.write_text(json.dumps(model,separators=(',',':'),allow_nan=False)+'\n',encoding='utf8')
    print(args.output,'bytes',args.output.stat().st_size,'seconds',round(time.monotonic()-start,1))
if __name__=='__main__':
    main()
