import json
import os
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tools_agent import ask
from campus import config, CARDS
from planner import load, Workspace, confirm, replan, dumped, check, pending, lock

ROOT = Path(__file__).parent
FILES = {'/':('index.html','text/html'),'/style.css':('style.css','text/css'),
         '/app.js':('app.js','application/javascript'),'/campus.svg':('campus.svg','image/svg+xml')}

class Handler(BaseHTTPRequestHandler):
    def reply(self,data,kind='application/json'):
        if not isinstance(data,bytes):
            data=dumped(data).encode()
        self.send_response(200)
        self.send_header('Content-Type',kind+'; charset=utf-8')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def site(self):
        return '127.0.0.1:'+str(self.server.server_port)

    def do_GET(self):
        if self.headers.get('Host')!=self.site():
            return self.send_error(403)
        if self.path in FILES:
            name,mime=FILES[self.path]
            return self.reply((ROOT/name).read_bytes(),mime)
        if self.path=='/state':
            return self.reply(dict(**load(),**config()))
        if self.path=='/catalog':
            return self.reply(CARDS)
        return self.send_error(404)

    def do_POST(self):
        if (self.headers.get('Host')!=self.site() or self.headers.get('Origin')!='http://'+self.site()
                or self.headers.get_content_type()!='application/json'):
            return self.send_error(403)
        try:
            n=int(self.headers['Content-Length'])
            check(0<n<=64000,'请求超出长度限制')
            data=json.loads(self.rfile.read(n))
            if self.path=='/ask':
                result=ask(data)
            elif self.path=='/preview':
                w=Workspace()
                check(w.state['rev']==data['rev'],'资料已更新，请刷新页面重试')
                w.stage(data['row'],manual=True)
                result=w.preview()
                result['steps']=w.steps
            elif self.path=='/replan':
                result=replan(data['token'],data['id'])
            elif self.path=='/confirm':
                result=confirm(data['token'])
            elif self.path=='/cancel':
                with lock:
                    pending.pop(data['token'],None)
                result={'ok':True}
            else:
                return self.send_error(404)
        except ValueError as e:
            result={'error':str(e)[:180]}
        except Exception:
            result={'error':'操作未完成，请检查输入和本地数据库目录的写入权限。'}
        self.reply(result)

if __name__=='__main__':
    load()
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server:
        url='http://127.0.0.1:{}/'.format(server.server_port)
        print(url,flush=True)
        if not os.getenv('WENJI_NO_BROWSER'):
            webbrowser.open(url)
        server.serve_forever()
