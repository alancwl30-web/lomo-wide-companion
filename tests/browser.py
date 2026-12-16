from playwright.sync_api import sync_playwright
import sys,os
url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8151/lomo-wide-companion/'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--use-fake-device-for-media-stream'])
 c=b.new_context(permissions=['camera'])
 p=c.new_page()
 p.set_default_timeout(5000)
 errors=[]
 p.on("console",lambda m:print(m.text))
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto(url)
 p.evaluate('navigator.serviceWorker.ready.then(()=>true)')
 for width,height in [(320,568),(375,667),(390,844),(430,932),(768,1024),(844,390),(1280,800)]:
  p.set_viewport_size(dict(width=width,height=height))
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
  if width in (390,1280):p.screenshot(path='/tmp/lomo%d.png'%width,full_page=True)
 print('7 viewports passed',errors)
 p.set_viewport_size(dict(width=390,height=844))
 def click(selector):p.locator(selector).click()
 def txt(id):return p.locator('#'+id).inner_text()
 click('#language')
 click('#lenses button:last-child')
 assert '∞' in txt('suggest')
 click('#strip button:first-child')
 assert '−1' in txt('reading')
 click('#flash button:last-child')
 p.fill('#meters','0.3')
 assert 'parallax' in txt('alerts') and 'overexpose' in txt('alerts')
 click('#apply')
 assert 'OFF' in txt('reading') and '0.6' in txt('suggest')
 click('#setup')
 p.select_option('#mm','26')
 click('#safe')
 click('#blur')
 click('form button')
 assert not p.locator('#guides').is_visible()
 click('#info');click('form button')
 p.set_input_files('#file','180.png')
 p.wait_for_timeout(350);print(txt("source"),txt("message"),errors)
 p.wait_for_function("document.querySelector('#source').textContent==='PHOTO'")
 assert 'Partial' in txt('alerts')
 p.evaluate("""()=>{
 const canvas=document.createElement('canvas')
 canvas.width=640; canvas.height=480
 const ctx=canvas.getContext('2d')
 let f=0
 setInterval(()=>{ctx.fillStyle=f++%2?'#888':'#555';ctx.fillRect(0,0,640,480)},60)
 navigator.mediaDevices.getUserMedia=async opts=>{
 if(opts.video.deviceId)throw new DOMException('Missing camera','NotFoundError')
 window.fakeStream=canvas.captureStream(12)
 return window.fakeStream
 }
 navigator.mediaDevices.enumerateDevices=async()=>[{kind:'videoinput',deviceId:'gone',label:'Test camera'}]
 }""")
 click('#camera')
 p.wait_for_timeout(350);print(txt("source"),txt("message"),errors)
 p.wait_for_function("document.querySelector('#source').textContent==='LIVE'")
 p.wait_for_timeout(400)
 print('camera',txt('message'),errors)
 click('#setup')
 p.select_option('#device','gone')
 p.wait_for_function("document.querySelector('#source').textContent==='LIVE'")
 p.wait_for_timeout(200)
 click('#camera')
 assert txt('source')=='DEMO'
 assert p.evaluate('window.fakeStream.getTracks()[0].readyState')=='ended'
 c.set_offline(True);p.reload()
 assert txt('source')=='示範'
 assert not errors,errors
 c2=b.new_context(permissions=[])
 q=c2.new_page();q.goto(url);q.evaluate("()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError')}}");q.click('#camera')
 q.wait_for_function("document.querySelector('#message').textContent.includes('HTTPS')",timeout=5000)
 print('camera denial, offline and controls passed')
 b.close()
