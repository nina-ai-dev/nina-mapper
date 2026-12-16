"""Small single-process Mapper companion. Bind locally behind the same HTTPS origin as Nina."""
import argparse
import base64
import hashlib
import io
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


def make_app(public_base,catalog=None,staff_file=None,clock=time.time,extractor=vision.extract):
    u=urlsplit(public_base)
    if not u.hostname or u.path not in ('','/') or u.query or u.fragment or u.username or u.password or not (
            u.scheme=='https' or (u.scheme=='http' and u.hostname in ('localhost','127.0.0.1','::1'))):
        raise ValueError('Set the public HTTPS origin, or loopback HTTP for tests.')
    origin=public_base.rstrip('/')
    app=Flask(__name__,static_folder=None)
    app.config['MAX_CONTENT_LENGTH']=9*1024*1024
    tickets={}
    lock=threading.Lock()

    @app.before_request
    def guard():
        if request.method=='POST' and request.headers.get('Origin') not in (None,origin):
            abort(403)

    @app.after_request
    def headers(r):
        r.headers['Cache-Control']='no-store'
        r.headers['Referrer-Policy']='no-referrer'
        r.headers['X-Content-Type-Options']='nosniff'
        r.headers['Permissions-Policy']='accelerometer=(self), gyroscope=(self), camera=(), geolocation=()'
        if request.path.startswith('/breadcrumbs'):
            r.headers['Content-Security-Policy']="default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
        return r

    @app.get('/')
    @app.get('/plugins/mapper/mapper.html')
    def card():
        return send_file(ROOT/'web/mapper.html')

    @app.get('/mapper-api/routes')
    def routes():
        values,until,demo=read_catalog(catalog,int(clock()))
        return jsonify(routes=values,expires=until,demo=demo,vision=bool(staff_file),model=vision.MODEL,
                       loopback=u.hostname in ('localhost','127.0.0.1','::1'))

    @app.post('/mapper-api/extract')
    def detect():
        if not staff_file:
            abort(403)
        try:
            path=Path(staff_file)
            token=path.read_text().strip()
            if path.stat().st_mode & 0o077 or len(token)<24 or not secrets.compare_digest(
                    request.headers.get('Authorization','').encode(),('Bearer '+token).encode()):
                abort(403)
        except OSError:
            abort(403)
        if 'picture' not in request.files:
            abort(400)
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
    args=parser.parse_args()
    base=args.origin or f'http://127.0.0.1:{args.port}'
    print('Mapper at',base,'(example routes)' if not args.catalog else '(reviewed routes)',flush=True)
    serve(make_app(base,args.catalog,args.staff_file),host='127.0.0.1',port=args.port,threads=6,max_request_body_size=9437184)
