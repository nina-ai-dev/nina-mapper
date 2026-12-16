"""Staff-only experiment. A path is sent to Google only by an explicit extract invocation."""
import argparse
import hashlib
import io
import json
from pathlib import Path
from PIL import Image, ImageOps
from service import vision

ROOT=Path(__file__).parent
KINDS=('room','hallway','stairwell','elevator_shaft')
CODES=('E001','E002','E007','F001','F002','F003','F004','F005','F006')

def array(item,n=None):
    return {'type':'array','items':item,**({'minItems':n,'maxItems':n} if n else {})}

def record(**fields):
    return {'type':'object','properties':fields,'required':list(fields)}

TEXT={'type':'string'}
PAIR=array({'type':'integer'},2)
QUAD=array({'type':'integer'},4)
SCHEMA=record(storey=TEXT,spaces=array(record(kind=dict(TEXT,enum=list(KINDS)),name=TEXT,box=QUAD)),
              exits=array(PAIR),assembly=array(PAIR),here=array(PAIR),doors=array(QUAD),arrows=array(QUAD),
              signs=array(record(code=dict(TEXT,enum=list(CODES)),point=PAIR)),uncertain=array(TEXT))

def prepare(path):
    with Image.open(path) as src:
        im=ImageOps.exif_transpose(src)
        im.thumbnail((1800,1800))
        data=io.BytesIO()
        im.save(data,format='PNG')
    png=vision.clean_image(data.getvalue())
    return png,im.width,im.height

def request(path,version,model=vision.MODEL):
    png,width,height=prepare(path)
    return observe(png,width,height,version,model)


def observe(png,width,height,version='v2',model='gemini-3.6-flash'):
    prompt=(ROOT/(version+'.txt')).read_text()
    raw=vision.extract(png,prompt=prompt,schema=SCHEMA,model=model)
    return dict(model=model,version=version,prompt_sha256=hashlib.sha256(prompt.encode()).hexdigest(),
                input_sha256=hashlib.sha256(png).hexdigest(),width=width,height=height,raw=raw)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('picture',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--version',choices=['v1','v2','v3'],default='v2')
    parser.add_argument('--model',choices=[vision.MODEL,'gemini-3.6-flash'],default='gemini-3.6-flash')
    args=parser.parse_args()
    if args.output.exists():parser.error('Use a new output file.')
    args.output.write_text(json.dumps(request(args.picture,args.version,args.model),ensure_ascii=False,indent=2))
