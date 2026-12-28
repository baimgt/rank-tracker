import test from 'node:test'
import assert from 'node:assert/strict'
import {tracker,rank} from './server.js'

test('Katalog rank dan batas Mythic',()=>{
  for(const [level,name,stars] of [[1,'Warrior III',0],[112,'Legend IV',0],[135,'Legend I',5],
    [136,'Mythic',0],[161,'Mythical Honor',25],[186,'Mythical Glory',50],[236,'Mythical Immortal',100]]){
    assert.equal(rank(level).title,name)
    assert.equal(rank(level).stars,stars)
  }
  assert.throws(()=>rank(0))
})

test('Verifikasi, privasi overlay, sinkronisasi dan logout',async t=>{
  let zoneId=456,level=172
  const server=tracker(async(action,ids,jwt,code)=>{
    if(action==='login') return {jwt:code==='0123'?'secret':''}
    if(action==='info'){
      if(jwt!=='secret'||!level) throw Error()
      return {name:'Test',rank_level:level,roleId:123456,zoneId}
    }
  })
  await new Promise(done=>server.listen(0,'127.0.0.1',done))
  t.after(()=>server.close())
  const origin='http://127.0.0.1:'+server.address().port
  const ids={role:'123456',zone:'123'}
  const post=(path,data=ids,from=origin)=>fetch(origin+'/'+path,{method:'POST',
    headers:{origin:from,'Content-Type':'application/json'},body:JSON.stringify(data)})
  const state=async()=> (await fetch(origin+'/state')).json()
  assert.equal((await state()).player,null)
  assert.equal((await post('send',ids,'https://example.com')).status,403)
  assert.equal((await post('send',{})).status,400)
  assert.equal((await post('send')).status,200)
  assert.equal((await post('send')).status,429)
  assert.equal((await post('login',{...ids,vc:'1234'})).status,502)
  const login=()=>post('login',{...ids,vc:'0123'})
  assert.equal((await login()).status,502)
  assert.equal((await state()).player,null)
  zoneId=123
  assert.equal((await login()).status,200)
  const data=await state()
  assert.equal(data.player.stars,36)
  assert.equal(JSON.stringify(data).includes('secret'),false)
  for(const route of ['/','/overlay','/ui.js','/style.css','/'+data.player.icon])
    assert.equal((await fetch(origin+route)).status,200)
  await post('style',{color:'#ffffff',showName:false})
  assert.equal((await state()).player.name,'')
  level=186
  await post('refresh')
  assert.equal((await state()).player.stars,50)
  level=null
  await post('refresh')
  assert.equal((await state()).stale,true)
  await post('logout')
  assert.equal((await state()).player,null)
})
