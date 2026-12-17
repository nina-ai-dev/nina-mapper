"""Small single-process Mapper companion. Bind locally behind the same HTTPS origin as Nina."""
import argparse
import base64
import hashlib
import io
import ipaddress
import socket
import json
from pathlib import Path
import secrets
import sys
import threading
import time
from urllib.parse import urlsplit

from flask import Flask, abort, jsonify, request, send_file
import qrcode
from . import vision
from evacuation import extract as poster
from evacuation.convert import compile_floor
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'walk'))
from build import ROUTES, visitor

def demo_routes():
    result={}
    for name in ROUTES:
        route=visitor(name)
        for p,(start,_,_) in zip(route['stops'],ROUTES[name]):
            # Invented step estimates for a fictional office, never inferred from the drawing.
            p['steps_from_here']={'p1':18,'p2':10,'p4':14,'p6':92,'p7':18}.get(start)
        route['stops'][-1]['steps_from_here']=None
        result[name]=route
    return result


def read_catalog(path,now):
    if not path:
        return demo_routes(),now+300,True
    try:
        data=json.loads(Path(path).read_text())
        if data['state']!='published' or not isinstance(data['routes'],dict):
            raise ValueError()
        until=int(data['expires'])
        routes={}
        for name,r in data['routes'].items():
            if r.get('public') is not True or r.get('confirmed') is not True or r.get('step_free') is not True:
                continue
            if type(r['revision'])!=int or type(r['seconds'])!=int or not 1<=r['seconds']<=300:
                raise ValueError()
            if now+r['seconds']>until:
                continue
            if not isinstance(name,str) or not name.strip() or len(name)>100 or not 2<=len(r['stops'])<=40:
                raise ValueError()
            stops=[]
            for s in r['stops']:
                if s.get('public') is not True:
                    raise ValueError()
                p={k:s[k] for k in ('label','site','building','floor','kind','cue','facing')}
                if any(not isinstance(v,str) or not v.strip() or len(v)>240 for v in p.values()):
                    raise ValueError()
                for k in ('x','y'):
                    if type(s[k])!=int or not -100<=s[k]<=100:
                        raise ValueError()
                    p[k]=s[k]
                count=s.get('steps_from_here')
                if count is not None and (type(count)!=int or not 1<=count<=2000):
                    raise ValueError()
                p['steps_from_here']=count
                if stops and stops[-1]['floor']==p['floor'] and stops[-1]['x']!=p['x'] and stops[-1]['y']!=p['y']:
                    raise ValueError()
                stops.append(p)
            routes[name]=dict(revision=r['revision'],seconds=r['seconds'],stops=stops)
        return routes,until,False
    except (ValueError,TypeError,KeyError,OSError,AttributeError,OverflowError):
        abort(503)


def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True).encode()).hexdigest()


def make_app(public_base,catalog=None,staff_file=None,clock=time.time,extractor=vision.extract, *, editor_lan=False, observe=poster.observe, local_staff=False):
    u=urlsplit(public_base)
    if local_staff and (editor_lan or not staff_file or u.scheme!='http' or u.hostname not in ('127.0.0.1','localhost')):
        raise ValueError('Automatic staff access requires a loopback-only preview and a staff file.')
    if editor_lan:
        addr=ipaddress.IPv4Address(u.hostname)
        if not any(addr in ipaddress.ip_network(n) for n in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16','127.0.0.0/8')) or catalog:
            raise ValueError('Choose a private LAN address for the editor trial, without a visitor catalog.')
    if not u.hostname or u.path not in ('','/') or u.query or u.fragment or u.username or u.password or not (
            u.scheme=='https' or (u.scheme=='http' and (editor_lan or u.hostname in ('localhost','127.0.0.1','::1')))):
        raise ValueError('Set the public HTTPS origin, or loopback HTTP for tests.')
    origin=public_base.rstrip('/')
    app=Flask(__name__,static_folder=None)
    app.config['MAX_CONTENT_LENGTH']=9*1024*1024
    tickets={}
    lock=threading.Lock()

    # Opt-in for a trusted local workstation. Never enable on the LAN or proxy listener.
    local_hosts={host+(f':{u.port}' if u.port and u.port!=80 else '') for host in ('127.0.0.1','localhost')}
    @app.before_request
    def guard():
        if local_staff:
            if request.remote_addr!='127.0.0.1' or request.host not in local_hosts:
                abort(403)
            if request.method=='POST' and request.headers.get('Origin')!='http://'+request.host:
                abort(403)
            return
        if editor_lan and (request.host!=u.netloc or request.endpoint not in ('routes','card','convert_plan')):
            abort(403)
        if request.method=='POST' and request.headers.get('Origin') not in (None,origin):
            abort(403)

    @app.after_request
    def headers(r):
        r.headers['Cache-Control']='no-store'
        r.headers['Referrer-Policy']='no-referrer'
        r.headers['X-Content-Type-Options']='nosniff'
        r.headers['Permissions-Policy']='accelerometer=(self), gyroscope=(self), camera=(), geolocation=()'
        if local_staff:
            r.headers['Content-Security-Policy']="frame-ancestors 'self'"
        if request.endpoint=='card':
            r.headers['Permissions-Policy']='accelerometer=(self), gyroscope=(self), camera=(self), geolocation=()'
        if request.path.startswith('/breadcrumbs'):
            r.headers['Content-Security-Policy']="default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
        return r

    @app.get('/')
    @app.get('/plugins/mapper/mapper.html')
    def card():
        return send_file(ROOT/'web/mapper.html')

    @app.get('/mapper-api/routes')
    def routes():
        if editor_lan:
            return jsonify(routes={},vision=False,editor=bool(staff_file),editor_only=True,demo=False,loopback=False)
        values,until,demo=read_catalog(catalog,int(clock()))
        return jsonify(routes=values,expires=until,demo=demo,local_staff=local_staff,vision=bool(staff_file),editor=bool(staff_file),model=vision.MODEL,
                       loopback=u.hostname in ('localhost','127.0.0.1','::1'))

    def require_staff_photo():
        if not staff_file:
            abort(403)
        try:
            path=Path(staff_file)
            token=path.read_text().strip()
            if path.stat().st_mode & 0o077 or len(token)<24:
                abort(403)
            automatic=local_staff and request.headers.get('X-Mapper-Local')=='1'
            if not automatic and not secrets.compare_digest(
                    request.headers.get('Authorization','').encode(),('Bearer '+token).encode()):
                abort(403)
        except (OSError,UnicodeError):
            abort(403)
        if 'picture' not in request.files:
            abort(400)

    @app.post('/mapper-api/plan')
    def convert_plan():
        require_staff_photo()
        try:
            png=vision.clean_image(request.files['picture'].read())
            with Image.open(io.BytesIO(png)) as image:
                width,height=image.size
            model=request.form.get('model',vision.MODEL)
            if model not in (vision.MODEL,'gemini-3.6-flash'):
                abort(400)
            response=observe(png,width,height,model=model)
            if not response['raw'].get('spaces'):
                return jsonify(error='No spaces found. Try a closer, straight-on picture.'),422
            return jsonify(compile_floor(response))
        except vision.VisionError as e:
            return jsonify(error=str(e)),502
        except (ValueError,TypeError,KeyError,AttributeError,IndexError):
            return jsonify(error='Invalid plan or incomplete trace. Check the photo and try again.'),422

    @app.post('/mapper-api/extract')
    def detect():
        require_staff_photo()
        try:
            w,h=int(request.form['cols']),int(request.form['rows'])
            m=float(request.form['metres']) if request.form.get('metres') else None
            if not (8<=w<=64 and 4<=h<=80) or (m is not None and not .05<=m<=2):
                raise ValueError('Check grid dimensions and scale.')
            png=vision.clean_image(request.files['picture'].read())
            g=extractor(png)
            draft=vision.raster(g,w,h,m)
            return jsonify(draft)
        except vision.VisionError as e:
            return jsonify(error=str(e)),502
        except ValueError as e:
            return jsonify(error=str(e)),422

    def body():
        obj=request.get_json()
        if not isinstance(obj,dict):
            abort(400)
        return obj

    @app.post('/mapper-api/breadcrumbs')
    def issue():
        data=body()
        name=data.get('destination')
        if not isinstance(name,str) or set(data)!={'destination','revision'} or type(data['revision'])!=int:
            abort(400)
        now=int(clock())
        values,until,demo=read_catalog(catalog,now)
        r=values.get(name)
        if not r:
            abort(404)
        if r['revision']!=data['revision']:
            abort(409)
        token=secrets.token_urlsafe(24)
        expires=min(until,now+300)
        with lock:
            for k in [k for k,t in tickets.items() if t[0]<=now]:
                tickets.pop(k)
            if len(tickets)>=512:
                abort(429)
            tickets[digest(token)]=(expires,name,digest(r))
        url=origin+'/breadcrumbs#'+token
        img=io.BytesIO()
        qrcode.make(url,box_size=7,border=4).save(img,format='PNG')
        return jsonify(url=url,expires=expires,qr='data:image/png;base64,'+base64.b64encode(img.getvalue()).decode())

    @app.get('/breadcrumbs')
    def phone():
        return send_file(ROOT/'service/phone.html')

    @app.get('/breadcrumbs/client.js')
    def script():
        parts=['walk/steps.js','walk/motion.js','service/phone.js']
        return app.response_class('\n'.join((ROOT/f).read_text() for f in parts),mimetype='application/javascript')

    @app.post('/mapper-api/resolve')
    def resolve():
        token=body().get('ticket')
        if not isinstance(token,str) or len(token)!=32:
            abort(410)
        with lock:
            item=tickets.get(digest(token))
        now=int(clock())
        if not item or item[0]<=now:
            abort(410)
        expires,name,fingerprint=item
        values,until,demo=read_catalog(catalog,now)
        r=values.get(name)
        if not r or digest(r)!=fingerprint:
            abort(410)
        stops=[{k:s.get(k) for k in ('label','site','building','floor','facing','cue','steps_from_here')} for s in r['stops']]
        return jsonify(destination=name,stops=stops,demo=demo,remaining=min(until,expires)-now)
    return app


if __name__=='__main__':
    from waitress import serve
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8791)
    parser.add_argument('--origin',help='Phone-visible HTTPS origin')
    parser.add_argument('--catalog',help='Reviewed public routes JSON. Omit for sample mode.')
    parser.add_argument('--staff-file',help='Owner-only file with a separate staff access token enabling Gemini')
    parser.add_argument('--local-staff',action='store_true',
                        help='Allow same-origin conversion on this trusted loopback workstation without typing a code')
    parser.add_argument('--editor-lan',nargs='?',const='auto',metavar='IP',
                        help='Editor-only HTTP trial on a private IPv4 interface. No visitor routes.')
    args=parser.parse_args()
    if args.local_staff and (args.editor_lan or args.origin or not args.staff_file):
        parser.error('--local-staff requires --staff-file and the local preview without --origin or --editor-lan.')
    if args.editor_lan:
        if args.catalog or args.origin:
            parser.error('Editor LAN mode cannot serve the visitor service.')
        host=args.editor_lan
        if host=='auto':
            with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as sock:
                sock.connect(('192.0.2.1',9))  # consult the routing table without sending a packet
                host=sock.getsockname()[0]
        if not args.staff_file:
            code=ROOT/'private/staff.code'
            code.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
            if not code.exists():
                import os
                with os.fdopen(os.open(code,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),'w') as f:
                    f.write(secrets.token_urlsafe(24))
            args.staff_file=code
        base=f'http://{host}:{args.port}'
        app=make_app(base,staff_file=args.staff_file,editor_lan=True)
        print(f'Editor on trusted Wi-Fi only (HTTP)  {base}/#plan\nStaff code file  {args.staff_file}',flush=True)
        serve(app,host=host,port=args.port,threads=6,max_request_body_size=9437184)
        sys.exit(0)
    base=args.origin or f'http://127.0.0.1:{args.port}'
    print('Mapper at',base,'(example routes)' if not args.catalog else '(reviewed routes)',flush=True)
    serve(make_app(base,args.catalog,args.staff_file,local_staff=args.local_staff),host='127.0.0.1',port=args.port,threads=6,max_request_body_size=9437184)
