// Standalone DEMO-only browser test host, no MLBB provider.
import { createServer } from 'node:http'
import express from 'express'
import { readFileSync } from 'node:fs'
import { Server } from 'socket.io'
import { initial } from '../backend/src/services/storage.service'
import { begin } from '../backend/src/services/session.service'
import { snapshot } from '../backend/src/services/snapshot'
import { MockProvider } from '../backend/src/providers/mock.provider'
const app = express()
const server = createServer(app)
const io = new Server(server)
const html = readFileSync('frontend/dist/index.html', 'utf8').replace(
  '</body>',
  `<script>
const start=performance.now()
let frames=0,seen=new Set(),last=''
function frame(){
 const hud=document.querySelector('.hud')
 if(hud){
 frames++
 const title=hud.querySelector('.headline strong')?.innerText
 if(title)seen.add(title)
 last=hud.dataset.aura
 }
 requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
setInterval(()=>fetch('/metrics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({frames,seconds:Math.round((performance.now()-start)/1000),last,seen:Array.from(seen),size:[innerWidth,innerHeight],transparent:getComputedStyle(document.body).backgroundColor})}),2000)
</script></body>`,
)
app.get('/overlay/demo', (_, res) => res.send(html))
app.use(express.static('frontend/dist'))
app.post('/metrics', express.json(), (req, res) => {
  console.log(JSON.stringify(req.body))
  res.end()
})
io.of('/DEMO').on('connection', (socket) => {
  const d = initial('DEMO')
  begin(d)
  socket.emit('state:snapshot', snapshot(d, 'DEMO'))
  const mock = new MockProvider()
  function event(count: number) {
    const steps = mock.simulate(d, { event: 'STREAK', count })
    d.revision++
    socket.emit('state:snapshot', snapshot(d, 'DEMO'))
    socket.emit('animation:play', {
      id: 'test' + count,
      revision: d.revision,
      mode: 'DEMO',
      steps,
      loss: false,
    })
  }
  setTimeout(() => event(5), 1200)
  setTimeout(() => event(5), 6800)
})
server.listen(3197, '127.0.0.1')
setTimeout(() => process.exit(0), 55000)
