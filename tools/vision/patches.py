"""Collect 16 x 16 DINOv2 patch descriptors from the very same forward pass as the CLS vector."""
import argparse, time, hashlib, json
import numpy as np
import onnxruntime as ort
from embed import root, encoder, tensor

def frames(folder):
    return [json.loads(line) for line in (folder/'frames.jsonl').open(encoding='utf8')
            if line.endswith('\n') and line.strip()]

def source(path):
    return root/'tokens'/(hashlib.sha256(path.read_bytes()).hexdigest()+'.npy')

def extract(groups,threads):
    options=ort.SessionOptions()
    options.intra_op_num_threads=threads
    options.inter_op_num_threads=1
    session=ort.InferenceSession(str(encoder),options,providers=['CPUExecutionProvider'])
    dst=root/'tokens'
    dst.mkdir(exist_ok=True)
    signature=dst/'encoder.sha256'
    digest=hashlib.sha256(encoder.read_bytes()).hexdigest()
    if signature.exists():
        assert signature.read_text()==digest
    else:
        signature.write_text(digest)
    seen=set()
    start=time.monotonic()
    for group in groups:
        folder=root if group=='original' else root/group
        pending=0
        while True:
            records=frames(folder) if (folder/'frames.jsonl').exists() else []
            if group=='original':
                records=[f for f in records if f['split'] in ('train','val','test')]
            if group.startswith('unified/') and any(f['split']!='train' for f in records):
                raise ValueError(f'Unexpected evaluation sample in {group}')
            if group=='show':
                records=[dict(file='capture/'+name+'/source.png') for name in ['royal','ottoman']]
            for f in records:
                image=folder/f['file']
                if image in seen:
                    continue
                seen.add(image)
                path=source(image)
                if path.exists():
                    continue
                hidden=session.run(['last_hidden_state'],{'pixel_values':tensor(image)})[0][0]
                assert hidden.shape==(257,384) and np.isfinite(hidden).all()
                np.save(path,hidden.astype('<f2'))
                pending=0
                if len(seen)%200==0:
                    print(group,len(seen),round(time.monotonic()-start,1),flush=True)
            # Render passes stream manifests one ship at a time.
            expected={'rig':2200,'unified/pairs':2640,'unified/variants':1536,
                      'style':2304,'style/profiles':2048}.get(group,0)
            if len(records)>=expected or pending>210:
                break
            pending+=1
            time.sleep(1)
    print('ready',len(seen),round(time.monotonic()-start,1))

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    groups=['original','rig','blind','show','fusion/holdout','unified/pairs','unified/variants','style','style/profiles']
    parser.add_argument('groups',nargs='*',metavar='GROUP',help=', '.join(groups))
    parser.add_argument('--unified-train',action='store_true',help='extract unified/pairs training images')
    parser.add_argument('--unified-variants',action='store_true',help='extract unified/variants training images')
    parser.add_argument('--threads',type=int,default=4)
    args=parser.parse_args()
    if args.unified_train:
        args.groups.append('unified/pairs')
    if args.unified_variants:
        args.groups.append('unified/variants')
    if not args.groups or any(group not in groups for group in args.groups):
        parser.error('choose at least one group from '+', '.join(groups))
    extract(args.groups,args.threads)
