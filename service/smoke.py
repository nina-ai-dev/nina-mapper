"""Explicit opt-in live Gemini request. Generates a fictitious pair of rooms."""
from PIL import Image,ImageDraw,ImageFont
import io
from .vision import extract, raster

def sample():
    im=Image.new('RGB',(800,480),'white')
    d=ImageDraw.Draw(im)
    d.rectangle((40,40,760,440),outline='black',width=9)
    for a,b in [(40,195),(285,440)]:
        d.line((400,a,400,b),fill='black',width=9)
    font=ImageFont.truetype('DejaVuSans.ttf',28)
    for x,s in [(130,'Reception'),(540,'Cedar')]:
        d.text((x,210),s,fill='black',font=font)
    buf=io.BytesIO()
    im.save(buf,format='PNG')
    return buf.getvalue()

if __name__=='__main__':
    g=extract(sample())
    d=raster(g,40,24)
    print(len(d['labels']),'rooms,',len(g['walls']),'walls,',len(g['doors']),'openings,',d['extraction']['skipped_doors'],'skipped')
    print('\n'.join(d['grid']))
