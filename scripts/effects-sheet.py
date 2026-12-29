# Five effects painted on black (4x2 cells) become one sheet with 8 cells in each row. Brightness becomes opacity:
# uv run --with pillow --with numpy python scripts/effects-sheet.py <folder with fx-spark/sheet.png, fx-dust/sheet.png and so on>
import sys

import numpy as np
from PIL import Image
A=sys.argv[1]+'/'
W,H=240,320;out=Image.new('RGBA',(W*8,H*5))
for row,n in enumerate(('spark','dust','fire','blast','magic')):
    a=np.array(Image.open(f'{A}fx-{n}/sheet.png').convert('RGB').resize((1536,1024),1)).astype(float)
    if n=='magic': a[:]=a.mean(2,keepdims=True)
    l=a.max(2)
    lift=1.0 if n in('spark','magic') else 1.5   # smoke and dust cover what is behind them
    al=np.clip((l-10)/245*lift,0,1);c=np.where(l[...,None]>10,a/np.maximum(l,1)[...,None]*255*np.clip(l/255*1.0/np.maximum(al,.01),0,1)[...,None],0)
    o=Image.fromarray(np.dstack([np.clip(c,0,255),al*255]).astype('uint8'))
    e=[]
    for i in range(8):
        cell=o.crop((i%4*384,i//4*512,i%4*384+384,i//4*512+512));k=np.array(cell)[...,3]
        if max(k[0].max(),k[-1].max(),k[:,0].max(),k[:,-1].max())>40: e.append(i+1)
        out.paste(cell.convert('RGBa').resize((W,H),1).convert('RGBA'),(i*W,row*H))
    print(n,'cut at the edge:',e)
out.save('public/art/effects.webp',quality=92,method=6)
