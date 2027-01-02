from PIL import Image
import numpy as np
from pathlib import Path
src=next(Path('garden-previous').rglob('original-speaking-0.82.png'))
im=Image.open(src).convert('RGB'); a=np.asarray(im)
# locate the dark local renderer by substantial contiguous dark coverage, excluding text
mask=np.max(a,axis=2)<220
rows=np.where(mask.sum(axis=1)>a.shape[1]*.16)[0]
assert len(rows)>150, len(rows)
y0=max(0,int(rows.min())-14); y1=min(a.shape[0],int(rows.max())+15)
cols=np.where(mask[y0:y1].sum(axis=0)>max(18,(y1-y0)*.10))[0]
assert len(cols)>200
x0=max(0,int(cols.min())-24); x1=min(a.shape[1],int(cols.max())+25)
im.crop((x0,y0,x1,y1)).save('garden-device-preview/aurora-static.png')
print('Source background crop',x0,y0,x1,y1)
