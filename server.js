import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {basename, extname} from 'node:path'
import {pathToFileURL} from 'node:url'

const catalog = JSON.parse(readFileSync(new URL('ranks.json', import.meta.url),'utf8').trim())
const tiers = ['', 'Warrior','Elite','Master','Grandmaster','Epic','Legend']
const mythic = ['Mythic','Mythical Honor','Mythical Glory','Mythical Immortal']
const files = new Set(['index.html','overlay.html','style.css','ui.js', ...catalog.map(r=>basename(r.icon))])
const types = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.png':'image/png'}

function check(ok, message, status=400) {
  if (!ok) throw Object.assign(new Error(message),{status})
}

export function rank(level) {
  const row = catalog.find(r=>level>=r.rankid_start && level<=r.rankid_end)
  check(row && Number.isInteger(level),'Level rank tidak dikenali.',502)
  const high = row.bigrank===7
  const title = high ? mythic[[136,161,186,236].indexOf(row.rankid_start)]
    : tiers[row.bigrank]+' '+row.minrank_name.normalize('NFKC')
  return {title, stars:level-(high?136:row.rankid_start)+(level>=5 && level<=10?1:0), icon:basename(row.icon)}
}

// Supports the FastAPI deployment or the same form requests as app/services/user.py.
export async function moonton(action, ids, jwt, vc) {
  const base = process.env.MLBB_API_BASE?.replace(/\/$/,'')
  const routes = {send:'auth/send-vc',login:'auth/login',info:'info',logout:'auth/logout'}
  const direct = {send:'sendVc',login:'login',info:'getBaseInfo',logout:'logout'}
  const headers = {}
  let body, url
  if (base) {
    url = base+'/'+routes[action]
    headers['Content-Type']='application/json'
    if(jwt) headers.Authorization='Bearer '+jwt
    body=JSON.stringify({...ids,vc})
  } else {
    url='https://sg-api.mobilelegends.com/base/'+direct[action]
    headers.Origin='https://www.mobilelegends.com'
    headers.Referer=headers.Origin+'/'
    if(jwt) Object.assign(headers,{authorization:jwt,'x-token':jwt})
    if(action==='info') Object.assign(headers,{'x-actid':'2728785','x-appid':'2713644'})
    body=new URLSearchParams({roleId:ids.role_id,zoneId:ids.zone_id})
    if(vc) for(const [k,v] of Object.entries({vc,referer:'academy',type:'web'})) body.set(k,v)
  }
  const res=await fetch(url,{method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(12000)})
  check(res.status!==429,'Terlalu banyak permintaan. Coba lagi nanti.',429)
  check(res.ok,'Layanan MLBB menolak permintaan. Coba verifikasi ulang.',502)
  const result=await res.json()
  check(result.code===0, {send:'Kode gagal dikirim. Periksa kedua ID atau coba lagi nanti.',
    login:'Kode tidak sesuai atau sudah kedaluwarsa.',info:'Profil tidak tersedia. Verifikasi ulang akun.',logout:'Logout gagal.'}[action])
  return result.data
}

export function tracker(api=moonton) {
  let session, player=null, stale=false, busy=false, nextSend=0, pending='', attempts=0
  let style={color:'#a78bfa',showName:true}
  async function profile({ids,jwt}) {
    const data=await api('info',ids,jwt)
    check(data && String(data.roleId)===String(ids.role_id) && String(data.zoneId)===String(ids.zone_id)
      && typeof data.name==='string' && data.name.trim(),'Profil tidak cocok dengan ID akun.',502)
    return {...rank(Number(data.rank_level)),name:data.name,updated:Date.now()}
  }
  async function refresh(){
    if(!session || busy) return
    busy=true
    try {player=await profile(session); stale=false}
    catch(error){stale=true; throw error}
    finally {busy=false}
  }
  const timer=setInterval(()=>refresh().catch(()=>{}),60000)
  timer.unref()
  const server=createServer(async(req,res)=>{
    const path=req.url.split('?')[0]
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
    function json(value,status=200){
      res.writeHead(status,{'Content-Type':'application/json'})
      res.end(JSON.stringify(value))
    }
    try {
      check(['127.0.0.1','localhost'].some(h=>req.headers.host===h+':'+server.address().port),'Host tidak valid.',403)
      if(req.method==='GET'){
        if(path==='/state') return json({player:player && {...player,name:style.showName?player.name:''},style,stale,nextSend})
        const file=path==='/'?'index.html':path==='/overlay'?'overlay.html':path.slice(1)
        check(files.has(file),'Tidak ditemukan.',404)
        res.setHeader('Content-Type',types[extname(file)])
        return res.end(readFileSync(new URL('public/'+file,import.meta.url)))
      }
      check(req.method==='POST' && req.headers.origin==='http://'+req.headers.host &&
        req.headers['content-type']==='application/json','Akses ditolak.',403)
      let raw=''
      for await(const chunk of req){raw+=chunk; check(raw.length<=1024,'Data terlalu besar.')}
      const {role,zone,vc,color,showName}=JSON.parse(raw)
      if(path==='/style'){
        check(/^#[0-9a-f]{6}$/i.test(color) && typeof showName==='boolean','Tema tidak valid.')
        style={color,showName}
        return json({ok:true})
      }
      check(!busy,'Sedang menyinkronkan. Coba sesaat lagi.',409)
      if(path==='/refresh'){await refresh(); return json({ok:true})}
      busy=true
      try {
        if(path==='/logout'){
          const old=session
          session=null; player=null; stale=false; pending=''
          if(old) await api('logout',old.ids,old.jwt).catch(()=>{})
        } else {
          check(!session,'Putuskan akun aktif terlebih dahulu.')
          check(/^[1-9]\d{0,14}$/.test(role) && /^[1-9]\d{0,7}$/.test(zone),'Masukkan ID pemain dan ID server berupa angka.')
          const ids={role_id:Number(role),zone_id:Number(zone)}
          const key=role+'-'+zone
          if(path==='/send'){
            check(Date.now()>=nextSend,'Tunggu sebelum mengirim ulang kode.',429)
            nextSend=Date.now()+10000
            await api('send',ids)
            pending=key; attempts=0; nextSend=Date.now()+60000
          } else {
            check(path==='/login' && pending===key && attempts<5,'Minta kode baru untuk akun ini.')
            check(typeof vc==='string' && /^\d{4}$/.test(vc),'Masukkan 4 digit kode.')
            attempts++
            const login=await api('login',ids,undefined,vc)
            check(typeof login?.jwt==='string' && login.jwt,'Token login tidak tersedia.',502)
            const candidate={ids,jwt:login.jwt}
            player=await profile(candidate)
            session=candidate; stale=false; pending=''
          }
        }
        json({ok:true})
      } finally {busy=false}
    } catch(error){
      json({error:error.status?error.message:'Gagal terhubung ke MLBB. Periksa koneksi dan coba lagi.'},error.status||502)
    }
  })
  server.on('close',()=>clearInterval(timer))
  return server
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const port=Number(process.env.PORT||3210)
  tracker().listen(port,'127.0.0.1',()=>console.log('RankCast  http://127.0.0.1:'+port))
}
