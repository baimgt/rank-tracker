const $=id=>document.getElementById(id)
const panel=!!$('account')
const icons={
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 3l-1 1v1 M12 17h.01',
  shield:'M12 2l9 4v6q-1 7-9 10-8-3-9-10V6z M8 12l3 3 5-6',
  screen:'M2 4h20v13H2z M12 17v4 M8 21h8',
  arrow:'M4 12h16m-6-6 6 6-6 6',
  mail:'M2 5h20v14H2z M2 6l10 7 10-7',
  copy:'M9 9h12v12H9z M5 15H3V3h12v2',
  link:'M10 14l4-4 M8 11l-3 3a4 4 0 0 0 6 6l3-3 M16 13l3-3a4 4 0 0 0-6-6l-3 3'
}
document.querySelectorAll('[data-i]').forEach(el=>el.innerHTML='<svg viewBox="0 0 24 24"><path d="'+icons[el.dataset.i]+'"/></svg>')
const widget=$('widget')
widget.innerHTML='<img alt=""><div><small></small><div class="tier"></div></div><div class="stars">★ <span></span></div>'
const sample={title:'Mythical Glory',stars:78,name:'SkyRift',icon:'acc8347c7284e6d9caa09d3b3f8e0948.png'}
let next=0, loading=false, revision=0
function display({player,style,stale,nextSend}){
  widget.hidden=!panel && !player
  if(widget.hidden) return
  const p=player||sample
  widget.style.setProperty('--accent',style.color)
  const img=widget.querySelector('img')
  if(img.getAttribute('src')!==p.icon) img.src=p.icon
  widget.querySelector('small').textContent=stale?'Data terakhir':style.showName?p.name:''
  widget.querySelector('.tier').textContent=p.title
  widget.querySelector('span').textContent=p.stars
  if(!panel) return
  next=nextSend
  $('account').hidden=!!player
  $('connected').hidden=!player
  $('status').textContent=player?(stale?'TERTUNDA':'AKTIF'):'CONTOH'
  $('status').className=player&&!stale?'badge':''
  $('showName').checked=style.showName
  for(const b of $('colors').children) b.setAttribute('aria-pressed',b.value===style.color)
  if(player){
    $('current').textContent=p.title+' ★ '+p.stars
    $('time').textContent=(stale?'Sinkronisasi gagal. Data terakhir ':'Diperbarui ')+new Date(p.updated).toLocaleTimeString('id-ID')
  }
  countdown()
}
async function sync(){
  const id=++revision
  try{
    const data=await (await fetch('/state',{signal:AbortSignal.timeout(4000)})).json()
    if(id!==revision)return
    display(data)
    if(panel)$('server').textContent='Server lokal aktif'
  }catch{
    if(panel)$('server').textContent='Server terputus'
    else widget.hidden=true
  }
}
async function post(path,values={}){
  const res=await fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)})
  const data=await res.json()
  if(!res.ok)throw Error(data.error)
}
function countdown(){
  const sec=Math.max(0,Math.ceil((next-Date.now())/1000))
  $('resend').disabled=loading||sec>0
  $('resend').textContent=sec?'Kirim ulang ('+sec+'s)':'Kirim ulang'
  $('submit').disabled=loading||($('code').hidden&&sec>0)
  $('action').textContent=loading?'Memproses…':!$('code').hidden?'Verifikasi rank':sec?'Kirim kode dalam '+sec+'s':'Kirim kode verifikasi'
}
function otp(active){
  $('code').hidden=!active
  $('role').readOnly=$('zone').readOnly=$('vc').required=active
  $('vc').value=''
  if(active)$('vc').focus()
  countdown()
}
async function run(action){
  if(loading)return
  loading=true
  $('error').textContent=''
  for(const id of ['edit','logout','refresh'])$(id).disabled=true
  countdown()
  try{
    await post(action,{role:$('role').value,zone:$('zone').value,vc:action==='login'?$('vc').value:undefined})
    if(action!=='refresh')otp(action==='send')
    if(action==='logout')$('account').reset()
  }catch(err){$('error').textContent=err.message}
  finally{
    await sync()
    loading=false
    for(const id of ['edit','logout','refresh'])$(id).disabled=false
    countdown()
  }
}
if(panel){
  $('account').onsubmit=e=>{e.preventDefault();run($('code').hidden?'send':'login')}
  $('edit').onclick=()=>{otp(false);$('error').textContent=''}
  $('resend').onclick=()=>run('send')
  for(const id of ['refresh','logout'])$(id).onclick=()=>run(id)
  $('guide').onclick=()=>document.querySelector('dialog').showModal()
  $('close').onclick=()=>document.querySelector('dialog').close()
  $('url').value=location.origin+'/overlay'
  $('copy').onclick=async()=>{
    try{
      await navigator.clipboard.writeText($('url').value)
      $('copy').querySelector('span').textContent='Disalin!'
      setTimeout(()=>$('copy').querySelector('span').textContent='Salin',2000)
    }catch{$('url').select();$('feedback').textContent='Tekan Ctrl+C untuk menyalin URL.'}
  }
  async function save(color){
    try{await post('style',{color,showName:$('showName').checked})}
    catch{$('feedback').textContent='Pengaturan gagal disimpan.'}
    await sync()
  }
  for(const [name,color] of Object.entries({Ungu:'#a78bfa',Biru:'#60afff',Mint:'#45e7be',Emas:'#ffc458',Merah:'#ff6486'})){
    const b=document.createElement('button')
    b.title=name;b.setAttribute('aria-label',name);b.value=color;b.style.background=color
    b.onclick=()=>save(color)
    $('colors').append(b)
  }
  $('showName').onchange=()=>save(widget.style.getPropertyValue('--accent'))
  setInterval(countdown,500)
}
sync()
setInterval(sync,2500)
