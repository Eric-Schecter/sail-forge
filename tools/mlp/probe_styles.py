"""Encode independent probes after training. No fitting or gradient updates."""
from encode import embeddings,OUT
from pathlib import Path
import json
import sys

request=json.loads(sys.stdin.buffer.read())
composition=isinstance(request,dict) and 'composition' in request
texts=request['composition'] if composition else request
stem='v4/composition-probes' if composition else 'v4/probes'
embeddings(texts,stem+'.npz').astype('<f4').tofile(OUT/(stem+'.f32'))
