import base64
import io
import json
from pathlib import Path
import tempfile
import unittest
from PIL import Image
import zxingcpp
from .app import make_app, demo_routes
from .smoke import sample
from .vision import raster

FAKE={
 'rooms':[{'name':'Reception','polygon':[[40,50],[500,50],[500,940],[40,940]]},
          {'name':'Cedar','polygon':[[500,50],[960,50],[960,940],[500,940]]}],
 'walls':[[[40,50],[960,50]]],
 'doors':[[[500,440],[500,510]],[[40,100],[40,200]]]}
NAME='Cedar · Building A'

class ServiceTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.now=1000
        self.secret=Path(self.temp.name)/'staff'
        self.secret.write_text('fixture.'*4)
        self.secret.chmod(0o600)
        self.client=self.make()

    def make(self,catalog=None):
        return make_app('https://office.example',catalog,self.secret,lambda:self.now,lambda png:FAKE).test_client()

    def issue(self,name=NAME,revision=12):
        return self.client.post('/mapper-api/breadcrumbs',json=dict(destination=name,revision=revision))

    def resolve(self,url):
        return self.client.post('/mapper-api/resolve',json={'ticket':url.split('#')[-1]})

    def test_scannable_qr_scope_expiry(self):
        response=self.issue().json
        pic=Image.open(io.BytesIO(base64.b64decode(response['qr'].split(',')[1]))).convert('RGB')
        url=zxingcpp.read_barcode(pic).text
        self.assertEqual(url,response['url'])
        self.assertTrue(url.startswith('https://office.example/breadcrumbs#'))
        self.assertNotIn('Cedar',url)
        route=self.resolve(url)
        self.assertEqual(route.json['stops'][-1]['label'],'Cedar')
        self.assertNotIn(b'Birch',route.data)
        self.assertNotIn(b'geometry',route.data)
        self.assertNotIn(b'fixture.',route.data)
        self.assertEqual(route.headers['Cache-Control'],'no-store')
        self.now+=300
        self.assertEqual(self.resolve(url).status_code,410)

    def test_invalid_requests(self):
        self.assertEqual(self.issue('Private').status_code,404)
        self.assertEqual(self.issue(revision=8).status_code,409)
        self.assertEqual(self.resolve('bad').status_code,410)
        self.assertEqual(self.client.post('/mapper-api/breadcrumbs',json={},headers={'Origin':'https://else.example'}).status_code,403)
        with self.assertRaises(ValueError):
            make_app('http://nonlocal.example')
        self.assertEqual(self.client.get('/private/preview.html').status_code,404)

    def test_revoke(self):
        file=Path(self.temp.name)/'published.json'
        route=demo_routes()[NAME]
        route.update(public=True,confirmed=True,step_free=True)
        for s in route['stops']:
            s.update(public=True,staff_notes='unreleased')
        def publish():
            file.write_text(json.dumps({'state':'published','routes':{NAME:route},'expires':1500}))
        publish()
        self.client=self.make(file)
        url=self.issue().json['url']
        self.assertNotIn(b'unreleased',self.resolve(url).data)
        route['stops'][1]['cue']='Changed instruction'
        publish()
        self.assertEqual(self.resolve(url).status_code,410)
        route['public']=False
        publish()
        self.assertEqual(self.issue().status_code,404)
        self.assertEqual(self.client.get('/mapper-api/routes').json['routes'],{})

    def test_editor_host(self):
        from evacuation.test_converter import MOCK
        base='http://192.168.10.2:8791'
        seen=[]
        def observe(png,w,h,model):
            seen.append((w,h,model))
            return MOCK if len(seen)==1 else {'raw':{'spaces':[]}}
        client=make_app(base,staff_file=self.secret,editor_lan=True,observe=observe).test_client()
        self.assertTrue(client.get('/mapper-api/routes',base_url=base).json['editor_only'])
        self.assertEqual(client.get('/breadcrumbs',base_url=base).status_code,403)
        self.assertEqual(client.get('/',base_url='http://other.example').status_code,403)
        with self.assertRaises(ValueError):
            make_app('http://8.8.8.8',editor_lan=True)
        def send(key='fixture.'*4,origin=base,**fields):
            return client.post('/mapper-api/plan',base_url=base,
                headers={'Authorization':'Bearer '+key,'Origin':origin},
                data={**fields,'picture':(io.BytesIO(sample()),'photo.png')})
        self.assertEqual(send('bad').status_code,403)
        self.assertEqual(send(origin='https://other.example').status_code,403)
        self.assertEqual(send(model='other').status_code,400)
        self.assertFalse(seen)
        response=send()
        self.assertEqual(response.json['format'],'nina.floor/1')
        self.assertNotIn(b'fixture.',response.data)
        self.assertNotIn('raw',response.json)
        self.assertEqual(seen[0][2],'gemini-3.8-flash')
        self.assertEqual(send(model='gemini-3.6-flash').status_code,422)

    def test_local_staff(self):
        from evacuation.test_converter import MOCK
        base='http://127.0.0.1:8791'
        def make(**kwargs):
            return make_app(base,staff_file=self.secret,extractor=lambda png:FAKE,
                            observe=lambda *args,**kw:MOCK,**kwargs).test_client()
        client=make(local_staff=True)
        def send(origin=base,host=base,remote='127.0.0.1',api='plan',target=client):
            return target.post('/mapper-api/'+api,base_url=host,
                headers={'X-Mapper-Local':'1',**({'Origin':origin} if origin else {})},
                environ_overrides={'REMOTE_ADDR':remote},
                data={'cols':'40','rows':'24','picture':(io.BytesIO(sample()),'photo.png')})
        for addr in [base,'http://localhost:8791']:
            config=client.get('/mapper-api/routes',base_url=addr)
            self.assertTrue(config.json['local_staff'])
            self.assertNotIn(b'fixture.',config.data)
            for api in ('plan','extract'):
                result=send(addr,addr,api=api)
                self.assertEqual(result.status_code,200)
                self.assertNotIn(b'fixture.',result.data)
        self.assertEqual(send(origin=None).status_code,403)
        self.assertEqual(send(origin='http://localhost:8791').status_code,403)
        self.assertEqual(send(host='http://other.example',origin='http://other.example').status_code,403)
        self.assertEqual(send(remote='192.168.10.2').status_code,403)
        self.assertEqual(send(target=make()).status_code,403)
        self.assertEqual(send(target=make(editor_lan=True)).status_code,403)
        with self.assertRaises(ValueError):
            make(local_staff=True,editor_lan=True)
        self.secret.chmod(0o644)
        self.assertEqual(send().status_code,403)

    def test_extract(self):
        def send(key,w=40):
            return self.client.post('/mapper-api/extract',headers={'Authorization':'Bearer '+key},
               data={'cols':str(w),'rows':'24','metres':'.25','picture':(io.BytesIO(sample()),'crop.png')})
        self.assertEqual(send('bad').status_code,403)
        self.assertEqual(send('fixture.'*4,100).status_code,422)
        d=send('fixture.'*4).json
        self.assertEqual(d['state'],'unreviewed')
        self.assertEqual(d['grid'][11][20],'+')
        self.assertEqual(d['extraction']['skipped_doors'],1)
        self.assertEqual(d,raster(FAKE,40,24,.25))
        with self.assertRaises(ValueError):
            raster(dict(FAKE,doors=[[[500,900],[1100,900]]]),40,24)
