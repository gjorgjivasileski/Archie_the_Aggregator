# Optional browser regression test: pip install playwright; playwright install chromium
# Run from any directory with: python tests/toolbar-responsive.py
# Set CHROMIUM_EXECUTABLE_PATH to use an existing Chromium executable.
import functools, http.server, os, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=root))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
fixture={"posts":[{'SN':'X','postURL':f'https://x.com/example/status/{2136185080255259012+i}','category':'Satire','Date':f'2026-12-24T19:{i:02d}:00Z','Content':['Text']} for i in range(14)]}
def measure(page):
 return page.evaluate("""() => {
 const t=document.querySelector('#toolbar'),r=t.getBoundingClientRect(),s=getComputedStyle(t),bs=[...t.querySelectorAll('.control-button')].map(b=>{const r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,display:getComputedStyle(b.querySelector('.control-label')).display}});
 return {w:innerWidth,h:innerHeight,coarse:matchMedia('(pointer: coarse)').matches,position:s.position,bg:s.backgroundColor,top:r.top,bottom:r.bottom,clearance:parseFloat(getComputedStyle(document.body).paddingBottom),scrollPadding:parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom),bs,docWidth:document.documentElement.scrollWidth,hidden:t.classList.contains('is-scroll-hidden')};
 }""")
def check(page,mobile):
 m=measure(page)
 print(m['w'],m['h'],m['coarse'],m['position'],m['bg'],m['top'],m['bottom'],m['clearance'],m['docWidth'],flush=True)
 assert m['docWidth']<=m['w']+1,m
 if mobile:
  assert m['position']=='fixed' and m['bg']=='rgba(0, 0, 0, 0)' and m['bottom']<=m['h'] and m['h']-m['bottom']<=32,m
  assert m['clearance']>=75 and m['scrollPadding']>=75,m
  assert all(b['display']=='none' and min(b['w'],b['h'])>=44 and b['x']>=0 and b['right']<=m['w']+.1 and b['bottom']<=m['h'] for b in m['bs']),m
 else:
  assert m['position']=='sticky' and m['top']==0 and m['clearance']==0,m
 return m
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE_PATH') or None)
 def context(w,h,touch):
  c=b.new_context(viewport={'width':w,'height':h},is_mobile=touch,has_touch=touch,reduced_motion='reduce')
  def route(r):
   if r.request.url.startswith(base+'/posts.json'):r.fulfill(json=fixture)
   elif r.request.url.startswith(base+'/'):r.continue_()
   else:r.abort()
  c.route('**/*',route)
  return c
 # Reproduce actual pages, test orientation change without reloading, then scroll direction.
 with context(390,844,True) as c:
  page=c.new_page()
  page.goto(base+'/index.html');page.locator('#shuffle:enabled').wait_for()
  page.wait_for_timeout(250)
  check(page,True)
  ids=page.locator('.post-card').evaluate_all('(els)=>els.map(e=>e.dataset.post)')
  assert len(ids)==14
  page.set_viewport_size({'width':844,'height':390});page.wait_for_timeout(250)
  check(page,True)
  assert page.locator('.post-card').evaluate_all('(els)=>els.map(e=>e.dataset.post)')==ids
  page.locator('#interact').tap();assert page.locator('#interact').get_attribute('aria-pressed')=='true'
  page.evaluate('window.scrollTo(0, 250)');page.wait_for_timeout(250)
  assert measure(page)['hidden'],measure(page)
  page.evaluate('window.scrollTo(0, 100)');page.wait_for_timeout(250)
  assert not measure(page)['hidden']
  page.evaluate('window.scrollTo(0, 250)');page.wait_for_timeout(250)
  assert measure(page)['hidden']
  page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(250)
  assert not measure(page)['hidden'],measure(page)
  page.evaluate('window.scrollTo(0,0)');page.wait_for_timeout(100);check(page,True)
 for w,h,touch,mobile in [(915,412,True,True),(667,375,True,True),(1024,768,True,False),(844,390,False,False),(1440,900,False,False)]:
  with context(w,h,touch) as c:
   page=c.new_page()
   for path in ['/index.html','/Sites/ControlPanel.html','/Sites/help.html']:
    page.goto(base+path);page.wait_for_timeout(100)
    check(page,mobile)
 b.close()
print('PASS: portrait, rotated landscape, fresh landscape, tablet/desktop, all three pages, scroll hide/reveal, and preserved feed/interaction.')
