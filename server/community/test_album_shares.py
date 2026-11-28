import base64
import json
import tempfile
import unittest
import threading
import urllib.request
import urllib.error
from pathlib import Path
from server import ApiError, Service, Handler, ThreadingHTTPServer, PREFIX, clean_tracks, cover_url
import album_shares
import landing

class AlbumTest(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.service = Service(str(Path(self.folder.name)/'db.sqlite3'), 'http://unused')
        self.author = {'discordId':'101','displayName':'Author <script>','hasPremium':True}
        self.other = {'discordId':'202','displayName':'Other','hasPremium':True}
        self.payload = {'sourceId':'album-one','title':'Mix <script>','syncEnabled':True,'tracks':[
            {'id':'same','provider':'yandex','title':'One','artist':'A','streamRef':{'token':'SECRET'}},
            {'id':'same','provider':'soundcloud','title':'Two','artist':'B','token':'SECRET'}]}
    def tearDown(self):
        self.folder.cleanup()
    def publish(self, payload=None, account=None):
        return album_shares.publish(self.service,account or self.author,payload or self.payload,clean_tracks,cover_url,ApiError)
    def test_mixed_providers_stable_link_order_and_no_private_stream_data(self):
        first=self.publish(); second=self.publish()
        self.assertEqual(first['id'],second['id'])
        self.assertEqual(second['revision'],first['revision']+1)
        detail=self.service.share(first['id'])
        self.assertEqual([t['provider'] for t in detail['tracks']],['yandex','soundcloud'])
        self.assertNotIn('SECRET',json.dumps(detail))
        self.assertEqual(detail['author']['profileUrl'],'https://yoxi-hub.fun/u/101')
        different=self.publish({**self.payload,'sourceId':'album-two'})
        self.assertNotEqual(different['id'],first['id'])
    def test_premium_creation_owner_only_changes_and_last_track_removal(self):
        with self.assertRaises(ApiError) as denied:self.publish(account={**self.author,'hasPremium':False})
        self.assertEqual(denied.exception.status,403)
        result=self.publish()
        for operation in [lambda:album_shares.delete(self.service,self.other,result['id'],ApiError),lambda:album_shares.set_sync(self.service,self.other,result['id'],{'syncEnabled':False},ApiError)]:
            with self.assertRaises(ApiError) as denied:operation()
            self.assertEqual(denied.exception.status,403)
        self.publish({**self.payload,'tracks':[]})
        self.assertEqual(self.service.share(result['id'])['tracks'],[])
        album_shares.delete(self.service,self.author,result['id'],ApiError)
        with self.assertRaises(ApiError):self.service.share(result['id'])
    def test_pause_preserves_public_contents_and_can_pause_after_premium_expires(self):
        result=self.publish()
        paused=album_shares.set_sync(self.service,{**self.author,'hasPremium':False},result['id'],{'syncEnabled':False},ApiError)
        detail=self.service.share(result['id'])
        self.assertFalse(detail['syncEnabled'])
        self.assertEqual(paused['revision'],detail['revision'])
        self.assertEqual([t['title'] for t in detail['tracks']],['One','Two'])
        manifest=album_shares.read(self.service,result['id'],ApiError,True)
        self.assertEqual(set(manifest),{'id','revision','syncEnabled'})
    def test_cover_bounds_and_file_storage(self):
        # Synthetic SOF header exercises dimension validation, not JPEG decoding.
        jpeg=b'\xff\xd8\xff\xc0\x00\x0b\x08\x00\x01\x00\x01\x01\x01\x11\x00\xff\xd9'
        value='data:image/jpeg;base64,'+base64.b64encode(jpeg).decode()
        result=self.publish({**self.payload,'cover':value})
        url=self.service.share(result['id'])['cover']
        self.assertEqual((Path(self.folder.name)/'covers'/url.rsplit('/',1)[-1]).read_bytes(),jpeg)
        giant=jpeg.replace(b'\x00\x01\x00\x01',b'\x10\x00\x10\x00')
        for data in [giant,b'<svg onload="alert(1)"></svg>']:
            with self.assertRaises(ApiError):self.publish({**self.payload,'cover':'data:image/jpeg;base64,'+base64.b64encode(data).decode()})
        with self.assertRaises(ApiError):self.publish({**self.payload,'tracks':[{'id':'local','provider':'local','title':'Private file','artist':'A'}]})
    def test_http_album_routes_guest_read_pause_owner_and_revocation(self):
        def authenticate(token):
            if token == 'premium': return self.author
            if token == 'other': return self.other
            raise ApiError(401, 'session_expired')
        self.service.authenticate = authenticate
        server = ThreadingHTTPServer(('127.0.0.1',0),Handler)
        server.service = self.service
        threading.Thread(target=server.serve_forever,daemon=True).start()
        base = f'http://127.0.0.1:{server.server_port}'
        def request(path, method='GET', body=None, token=None):
            headers = {'Authorization':'Bearer '+token} if token else {}
            data = json.dumps(body).encode() if body is not None else None
            req = urllib.request.Request(base+path,data=data,headers=headers,method=method)
            try:
                with urllib.request.urlopen(req) as response:
                    return response.status, json.load(response)
            except urllib.error.HTTPError as error:
                with error: return error.code,json.load(error)
        try:
            self.assertEqual(request(PREFIX+'/albums','POST',self.payload)[0],401)
            status,published = request(PREFIX+'/albums','POST',self.payload,'premium')
            self.assertEqual(status,200)
            identity = published['id']
            self.assertEqual(request(PREFIX+'/shares/'+identity)[1]['kind'],'album')
            self.assertEqual(request(PREFIX+'/albums/'+identity+'/version')[1]['revision'],1)
            self.assertEqual(request(PREFIX+'/albums/'+identity+'/sync','POST',{'syncEnabled':False},'other')[0],403)
            self.assertEqual(request(PREFIX+'/albums/'+identity+'/sync','POST',{'syncEnabled':False},'premium')[0],200)
            self.assertFalse(request(PREFIX+'/albums/'+identity+'/version')[1]['syncEnabled'])
            self.assertEqual(request(PREFIX+'/albums/'+identity,'DELETE',token='other')[0],403)
            self.assertEqual(request(PREFIX+'/albums/'+identity,'DELETE',token='premium')[0],200)
            self.assertEqual(request(PREFIX+'/shares/'+identity)[0],404)
            self.assertEqual(request(PREFIX+'/albums/'+identity+'/version')[0],404)
        finally:
            server.shutdown(); server.server_close()

    def test_public_page_escaping_and_all_tracks_across_pages(self):
        many=[{**self.payload['tracks'][0],'id':str(i),'title':f'Song {i}'} for i in range(101)]
        result=self.publish({**self.payload,'tracks':many})
        shared=self.service.share(result['id'])
        first=landing.page(shared,{});second=landing.page(shared,{'page':['2']})
        self.assertIn('Mix &lt;script&gt;',first)
        self.assertNotIn('<script>',first)
        self.assertIn('href="?page=2"',first)
        self.assertNotIn('Song 100',first)
        self.assertIn('Song 100',second)
        self.assertIn('yoxium://album/'+result['id'],first)
        self.assertIn('https://yoxi-hub.fun/u/101',first)

if __name__=='__main__':unittest.main()
