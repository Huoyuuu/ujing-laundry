const grid=document.querySelector('#grid'),button=document.querySelector('#refresh'),error=document.querySelector('#error');
let loading=false;
function element(tag,classes,text){const node=document.createElement(tag);node.className=classes;if(text!==undefined)node.textContent=text;return node}
function render(data){
 grid.replaceChildren();
 let idle=0,total=0;
 for(const dorm of data.dorms){
  idle+=dorm.idle;total+=dorm.total;
  const section=element('section','min-w-0'),heading=element('div','flex items-baseline justify-between border-b border-gray-300 pb-4');
  heading.append(element('h2','text-xl font-semibold',dorm.dorm+'舍'),element('span','text-sm text-emerald-800',`空闲 ${dorm.idle} / ${dorm.total}`));section.append(heading);
  const rooms=element('div','rooms');
  for(const room of dorm.rooms){
   const row=element('div','py-4'),line=element('div','flex items-center justify-between gap-3');
   line.append(element('span','text-sm font-medium break-words',room.name),element('span',`text-sm shrink-0 ${room.idle?'text-emerald-800':'text-gray-400'}`,`${room.idle} / ${room.total}`));
   const meter=element('div','meter'),fill=element('span','');fill.style.width=(room.total?room.idle/room.total*100:0)+'%';meter.append(fill);row.append(line,meter);
   for(const machine of room.machines||[]){
    const detail=element('div','mt-2 flex items-center justify-between gap-3 text-xs text-gray-500');
    const wait=Number(machine.wait_minutes);
    const label=machine.idle?'':wait>0?`最短等待 ${wait} 分钟`:'剩余时间未知';
    detail.append(element('span','truncate',label),element('span','shrink-0',`空闲 ${machine.idle} / ${machine.total}`));row.append(detail);
   }
   rooms.append(row);
  }
  if(!dorm.rooms.length)rooms.append(element('p','py-5 text-sm text-gray-400','暂无设备'));
  section.append(rooms);grid.append(section);
 }
 document.querySelector('#total').textContent=`空闲 ${idle} 台 · 非空闲 ${total-idle} 台 · 共 ${total} 台`;
 document.querySelector('#time').textContent='更新于 '+new Date(data.updated).toLocaleTimeString('zh-CN',{hour12:false});
}

const $=id=>document.getElementById(id);
const phone=$('phone'),code=$('code'),send=$('send'),form=$('login');
let token='',cooldown=0,epoch=0,expiry,otp,clearInputs;
const mobile=()=>phone.value.replace(/[\s-]/g,'').replace(/^\+?86(?=1\d{10}$)/,'');
function warn(text){const el=$('modal').hidden?$('queryError'):error;el.textContent=text;el.hidden=!text}
function clearForm(){otp?.abort();clearTimeout(clearInputs);form.reset();phone.value=code.value=''}
function logout(reason=''){
 epoch++;token='';clearTimeout(expiry);clearForm();loading=false;button.disabled=false;
 $('results').hidden=$('actions').hidden=true;$('modal').hidden=false;grid.replaceChildren();
 $('queryError').hidden=true;$('hint').textContent='手机号和验证码直接发给 U净。关闭或重新加载页面后需重新登录。';$('time').textContent='登录后查看洗衣机状态';warn(reason);
}
function expire(){logout('登录已过期，请重新获取验证码。')}
async function api(path,params,auth=''){
 const login=path==='login';
 const headers=auth?{'x-app-code':'ZA','x-app-version':'2.4.18',Authorization:'Bearer '+auth}:{'x-app-code':'BO','x-app-version':'1.1.0'};
 const opts={headers,cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)};
 if(login){headers['Content-Type']='application/json';opts.method='POST';opts.body=JSON.stringify(params)}
 const r=await fetch('https://phoenix.ujing.online/api/v1/'+path+(login?'':'?'+new URLSearchParams(params)),opts);
 if(auth&&r.status===401)throw Error('expired');
 const p=await r.json();
 if(auth&&Number(p.code)===401)throw Error('expired');
 if(!r.ok||p.code!==0)throw Error('rejected');
 return p.data;
}
function watchCode(){
 otp?.abort();if(!window.OTPCredential||!navigator.credentials)return;
 otp=new AbortController();
 navigator.credentials.get({otp:{transport:['sms']},signal:otp.signal}).then(c=>{if(c)code.value=c.code}).catch(()=>{});
}
function countdown(){
 const left=Math.ceil((cooldown-Date.now())/1000);
 send.disabled=left>0;send.textContent=left>0?`${left} 秒`:'获取验证码';
 if(left>0)setTimeout(countdown,1000);
}
function resetTimer(){clearTimeout(clearInputs);clearInputs=setTimeout(clearForm,300000)}
form.addEventListener('input',resetTimer);
send.onclick=async()=>{
 if(!/^1\d{10}$/.test(mobile()))return warn('请填写 11 位手机号。');
 warn('');code.value='';resetTimer();watchCode();cooldown=Date.now()+60000;countdown();
 const current=epoch;
 try{
  const r=await fetch('/api/challenge',{method:'POST',headers:{'X-Ujing':'1'},credentials:'omit',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error();const challenge=await r.json();if(current!==epoch)return;
  await api('wechat/captcha/create',{mobile:mobile(),type:1,...challenge});
  if(current===epoch){$('hint').textContent='验证码已发送，请查收短信。';code.focus()}
 }catch{if(current===epoch){otp?.abort();warn('短信发送失败，请检查手机号或网络，稍后再试。')}}
};
form.onsubmit=async e=>{
 e.preventDefault();if($('submit').disabled)return;
 if(!/^1\d{10}$/.test(mobile())||!/^\d{4,8}$/.test(code.value.trim()))return warn('请检查手机号和验证码。');
 const current=epoch;$('submit').disabled=true;otp?.abort();warn('');
 try{
  const data=await api('login',{mobile:mobile(),captcha:code.value.trim()});
  if(current!==epoch)return;
  if(typeof data?.token!=='string'||!data.token)throw Error();
  token=data.token;clearForm();$('modal').hidden=true;$('results').hidden=$('actions').hidden=false;
  $('time').textContent='正在查询…';$('total').textContent='3 / 4 / 5 / 6 舍';
  try{const exp=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).exp*1000;
   const check=()=>{if(Date.now()>=exp)expire();else expiry=setTimeout(check,Math.min(exp-Date.now(),86400000))};if(exp)check()}catch{}
  refresh();
 }catch{if(current===epoch){code.value='';warn('登录失败，请检查验证码或网络。')}}finally{$('submit').disabled=false}
};
async function dormStatus(dorm,auth){
 const data=await api('stores/near',{lat:41.652195,lont:123.427188,scope:2000,page:1,size:100,mode:'BA',keyword:dorm+'舍'},auth);
 const rooms=[];
 for(const store of data.storeList){
  if(!new RegExp('(^|\D)'+dorm+'舍').test(store.name))continue;
  const washers=store.storeInfo.filter(x=>x.category===1);
  const sum=k=>washers.reduce((n,x)=>n+Number(x[k]),0);
  rooms.push({name:store.name.replace(dorm+'舍',''),idle:sum('access'),total:sum('num'),id:store.id,machines:[]});
 }
 rooms.sort((a,b)=>a.name.localeCompare(b.name,'zh-CN',{numeric:true}));
 const sum=k=>rooms.reduce((n,x)=>n+x[k],0);
 return {dorm,rooms,idle:sum('idle'),total:sum('total')};
}
async function refresh(){
 if(!token||loading)return;
 const current=epoch;loading=button.disabled=true;warn('');
 try{
  const dorms=await Promise.all([...'3456'].map(d=>dormStatus(d,token)));
  if(current!==epoch)return;
  const data={dorms,updated:Date.now()};render(data);
  const queue=dorms.flatMap(d=>d.rooms).filter(r=>!r.idle&&r.total);
  async function worker(){while(queue.length&&current===epoch){
   const room=queue.shift();try{
    const info=await api('devices/reserve',{storeId:room.id},token);
    room.machines=info.devices.map(x=>x.device).filter(x=>!/烘干|干衣/.test(x.deviceTypeName)).map(x=>({idle:x.free,total:x.total,wait_minutes:x.waitTime}));
   }catch(e){if(e.message==='expired')throw e}
  }}
  if(queue.length){await Promise.all(Array.from({length:4},worker));if(current===epoch)render(data)}
 }catch(e){if(current===epoch){if(e.message==='expired')expire();else{$('time').textContent=grid.children.length?'上次结果，未更新':'尚未获取状态';warn('查询失败，请检查网络后刷新。')}}}
 finally{if(current===epoch)loading=button.disabled=false}
}
$('logout').onclick=()=>logout();button.onclick=refresh;
window.addEventListener('pagehide',()=>logout());
setInterval(()=>{if(!document.hidden)refresh()},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
if(!window.isSecureContext){$('modal').hidden=true;warn('请通过 HTTPS 打开此页面。')}
