const $=id=>document.getElementById(id)
const escapeMap={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}
const h=v=>String(v??'').replace(/[&<>"']/g,c=>escapeMap[c])
const icons={
home:'M4 6h16v11H9l-5 4z M9 11h6 M12 8v6',calendar:'M3 5h18v16H3zM7 3v5m10-5v5M3 11h18M8 16h2m4 0h2',
task:'M4 4h16v16H4zM8 12l3 3 6-7',memory:'M6 19h13V3H6c-4 0-4 16 0 16zM6 19q-4 0-2 3h15M9 8h6m-6 4h4',
library:'M3 4h4v16H3zm7 0h3v16h-3zm6 1 3-1 3 15-3 1z',
send:'M12 20V4M5 11l7-7 7 7',right:'M9 5l7 7-7 7',clock:'M12 3a9 9 0 1 0 .01 0M12 7v6l4 2',spark:'M10 3Q9 11 2 12q7 1 8 9 1-8 8-9-7-1-8-9zM19 2v6m-3-3h6',
bus:'M4 18V6q0-3 8-3t8 3v12H4zM4 12h16M7 18v3m10-3v3M8 15h1m6 0h1',tools:'M3 7h4m4 0h10M7 4h4v6H7zM3 17h11m4 0h3m-7-3h4v6h-4z',
check:'M4 12l5 5L20 6',edit:'M4 16 17 3l4 4L8 20H4zM14 6l4 4',plus:'M12 4v16M4 12h16'}
const ico=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${icons[k]}"/></svg>`
const label={course:'课程',event:'日程',task:'作业任务',memory:'长期记忆'}
const pages={home:'智能助手',calendar:'课表与日程',task:'作业看板',memory:'个人记忆',library:'校园资料库'}
const stages=['待开始','进行中','已完成']
const num=n=>String(n).padStart(2,'0')
function iso(d){return d.getFullYear()+'-'+num(d.getMonth()+1)+'-'+num(d.getDate())}
const today=()=>iso(new Date())
const plus=(s,n)=>{let d=new Date(s+'T12:00');d.setDate(d.getDate()+n);return iso(d)}
const wd=s=>'日一二三四五六'[new Date(s+'T12:00').getDay()]
const weekStart=s=>plus(s,-((new Date(s+'T12:00').getDay()+6)%7))
let state,section='home',chosen=today(),catalog=[],cat='全部',filter='',busy=false,historyRows=[],samples=[],timer
const dialogs=$('modal')
const btn=(act,title,cl='',data='')=>`<button type="button" class="${cl}" data-act="${act}" data-val="${h(data)}">${title}</button>`
const primary=(act,t,val='')=>btn(act,t,'primary',val)
const symbol=(k,cl='')=>`<span class="symbol ${cl}">${ico(k)}</span>`
async function api(path,data){
 const resp=await fetch('/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
 if(!resp.ok)throw Error('本机服务未响应，请重新启动问迹')
 const result=await resp.json()
 if(result.error)throw Error(result.error)
 return result
}
function notice(t){if(dialogs.open&&$('err')){$('err').textContent=t;return}
 $('toast').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('toast').textContent='',3500)}
function modal(body){$('box').innerHTML=body+'<p class="warn" id="err" role="alert"></p>';if(!dialogs.open)dialogs.showModal()}
function navigate(k){
 section=k;$('rail').classList.remove('open');$('page').textContent=pages[k]
 $('assistant').hidden=k!=='home';$('content').hidden=k==='home'
 $('nav').innerHTML=Object.entries(pages).map(([id,n])=>(id==='memory'?'<small>个人空间</small>':'')+btn('nav',ico(id)+n,k===id?'on':'',id)).join('')
 render();window.scrollTo(0,0)
}
function rows(day){return state.items.filter(a=>a.start&&a.day===day).sort((a,b)=>a.start.localeCompare(b.start))}
function row(a){return btn('edit',`<span class="time">${a.start}<small>${a.end}</small></span><span><strong>${h(a.title)}</strong><small>${label[a.kind]}　${h(a.location)}</small></span>${ico('right')}`,'entry',a.id)}
function empty(k,t,act,name,val){
 return `<div class="empty">${ico(k)}${t}<br>${btn(act,ico('plus')+name,'outline',val)}</div>`
}
function home(){
 const hour=new Date().getHours(),online=$('model').value==='model'
 $('greeting').textContent=(hour<6?'夜深了':hour<12?'上午好':hour<18?'下午好':'晚上好')+'，今天想做什么？'
 $('privacy').hidden=!online; $('question').placeholder=online?'例如，帮我避开明天的课，安排两小时复习…':'问校园问题，或输入「明天 14:00-15:00 复习，冲突顺延」'
 samples=online?[
 ['calendar','规划学习时间','查看课表，自动避开冲突','请结合我的偏好和明天的课表，安排一小时高数复习。优先14:00，冲突可顺延。请生成日程。',''],
 ['task','拆解小组作业','分配任务、负责人和截止日期','四人小组下周五前要完成 Python 数据分析报告。请拆分成四个任务，分给组员 A、B、C、D，安排截止日期并创建任务。','gold'],
 ['bus','查询跨校区班车','查时刻、站点和预约规则','周末从屏峰到莫干山的末班车是几点？需要提前多久预约？','blue']]:
 [['calendar','安排明天的复习','如有冲突，顺延到空闲时段','明天 14:00-15:00 复习高数，冲突顺延',''],['task','快速添加作业','编辑标题后发送','任务：完成 Python 数据分析报告','gold'],['bus','查询跨校区班车','查询周末返程时间','周末从屏峰去莫干山的末班车几点？','blue']]
 const day=rows(today()),active=state.items.filter(a=>a.kind==='task'&&a.status!=='已完成').length
 $('quick').innerHTML=`<div class="duo"><div><div class="title line"><h2>快捷指令</h2></div>${samples.map(([i,t,d,_,c],n)=>btn('sample',symbol(i,c)+'<span><strong>'+t+'</strong><small>'+d+'</small></span>'+ico('right'),'entry',n)).join('')}</div>
 <div><div class="line title"><h2>今日日程</h2>${btn('today','查看课表 →','push')}</div>${day.length?day.slice(0,4).map(row).join(''):empty('clock','今天还没有安排','add','添加日程','event')}
 ${active?btn('nav',active+' 项作业待完成 →','success','task'):''}</div></div>`
}
function render(){
 const root=$('content')
 if(section==='home')return home()
 if(section==='calendar'){
 const start=weekStart(chosen),current=rows(chosen)
 root.innerHTML=`<div class="line wrap"><h2>${chosen.slice(0,7).replace('-',' 年 ')} 月</h2><div class="push">${btn('week','‹','outline',-7)} ${btn('today','今天','outline')} ${btn('week','›','outline',7)}</div></div>
 <div class="week">${Array.from({length:7},(_,i)=>{let d=plus(start,i);return btn('day','周'+wd(d)+'<b>'+d.slice(-2)+'</b><small>'+(rows(d).length?rows(d).length+' 项':'—')+'</small>',d===chosen?'on':'',d)}).join('')}</div>
 <div class="line wrap title"><input type="date" value="${chosen}" id="jump" style="width:auto">
 ${btn('add','添加课程','outline push','course')}${primary('add','＋ 日程','event')}</div>
 ${current.length?current.map(row).join(''):empty('calendar','这一天还没有课程或日程','add','添加每周课程','course')}
 <p class="lead">按周添加的课程会展开为独立课次，可单独编辑。日程冲突时可选择顺延。</p>`
 }else if(section==='task'){
 const tasks=state.items.filter(a=>a.kind==='task').sort((a,b)=>(a.day||'9999').localeCompare(b.day||'9999'))
 root.innerHTML=`<div class="line"><h2>完成 ${tasks.filter(a=>a.status===stages[2]).length} / ${tasks.length}</h2><span class="push"></span>${primary('add','＋ 添加任务','task')}</div>
 <div class="grid">${stages.map((s,i)=>{const list=tasks.filter(a=>a.status===s)
 return `<div class="column"><h3>${s}　${list.length}</h3>${list.map(a=>`<div class="task">${btn('edit','<strong>'+h(a.title)+'</strong>'+ico('edit'),'entry',a.id)}<p>${h(a.note)}</p><small>${h(a.owner||'未分配')}</small><small class="${i<2&&a.day&&a.day<today()?'warn':''}">${a.day?a.day+' 截止':'无截止日期'}</small><select aria-label="任务进度" data-stage="${a.id}">${options(stages,s)}</select></div>`).join('')}
 ${btn('add','＋ 新任务','','task:'+i)}</div>`}).join('')}</div>`
 }else if(section==='memory'){
 const list=state.items.filter(a=>a.kind==='memory')
 root.innerHTML=`<div class="line"><h2>我的偏好</h2><span class="push"></span>${primary('add','＋ 添加记忆','memory')}</div><p class="lead">只保存你确认的内容。模型调用记忆工具时能读取这里的信息，请勿保存密码或敏感信息。</p>
 ${list.length?list.map(a=>`<div class="memo"><div class="line"><h3>${h(a.title)}</h3>${btn('edit',ico('edit')+'编辑','push',a.id)}</div><p>${h(a.value)}</p></div>`).join(''):empty('memory','可以记录常用校区、学习时间或课程偏好','add','记录第一条偏好','memory')}`
 }else{
 root.innerHTML=`<h2>浙工大公开资料</h2><p class="lead">共 ${catalog.length} 条资料与导航 · 静态整理，临时安排请查看校方公告。</p><input type="search" aria-label="检索资料" id="filter" value="${h(filter)}" placeholder="搜索校区、班车、图书馆、转专业…"><div class="tabs">${['全部',...new Set(catalog.map(a=>a.category))].map(c=>btn('cat',h(c),c===cat?'on':'',c)).join('')}</div><div id="catalog"></div>`
 showCatalog()
 }
}
function sources(a,i){return `<details><summary>${i?'['+i+'] ':''}${h(a.title)}</summary><p>${h(a.text)}</p><a href="${h(a.url)}" target="_blank" rel="noreferrer">校方来源 ↗</a>${a.link?'<a target="_blank" rel="noreferrer" href="'+h(a.link)+'">官网 ↗</a>':''}</details>`}
function showCatalog(){
 const items=catalog.filter(a=>(cat==='全部'||a.category===cat)&&[a.title,a.text,...a.keys].join(' ').toLowerCase().includes(filter.trim().toLowerCase()))
 $('catalog').innerHTML='<small>'+items.length+' 条结果</small>'+items.map(a=>sources(a,0)).join('')
}
function options(items,v){return items.map(x=>`<option ${x===v?'selected':''}>${x}</option>`).join('')}
function editor(kind,a={}){
 const [k,index]=kind.split(':')
 const input=(key,title,type='text',value='',extra='')=>`<label>${title}<input type="${type}" name="${key}" value="${h(a[key]??value)}" ${extra}></label>`
 let more=''
 if(k==='task')more=`<div class="line">${input('owner','负责人')+input('day','截止日期','date')}</div><label>进度<select name="status">${options(stages,a.status||stages[index||0])}</select></label><label>任务说明<textarea name="note" maxlength="500">${h(a.note)}</textarea></label>`
 else if(k==='memory')more=`<label>具体内容<textarea name="value" maxlength="300" required>${h(a.value)}</textarea></label>`
 else more=input('day','日期','date',section==='calendar'?chosen:today(),'required')+
 '<div class="line">'+input('start','开始','time','09:00','required')+input('end','结束','time','10:00','required')+'</div>'+input('location','地点')+(k==='course'&&!a.id?input('weeks','连续周数（含本周）','number',1,'min=1 max=20 required'):k==='event'?'<label><input type="checkbox" name="flexible">冲突时顺延到当天最近的可用时段</label>':'')
 modal(`<h2>${a.id?'编辑':'添加'}${label[k]}</h2><form id="edit"><input type="hidden" name="kind" value="${k}"><input type="hidden" name="id" value="${a.id||''}">${input('title',k==='memory'?'偏好名称':'名称','text','','required maxlength=100')}${more}
 <div class="actions">${a.id?btn('remove','移除','warn',a.id):''}${btn('close','取消','push')}<button class="primary">检查并预览</button></div></form>`)
}
function describe(a){return [label[a.kind],a.title,a.day,a.start&&a.start+'–'+a.end,a.location,a.owner,a.status,a.note,a.value].filter(Boolean).map(h).join(' · ')}
function preview(r){
 return `<div class="preview" data-token="${r.token}" data-id="${r.changes[0].row.id}"><h3>待确认 · ${r.changes.length} 项变更</h3>
 ${r.changes.map(c=>`<div class="change"><strong>${c.action}</strong>${describe(c.row)}${c.row.kind==='event'&&c.action!=='移除'?btn('later','换个更晚时段','success',c.row.id):''}${c.previous?'<small>原记录　'+describe(c.previous)+'</small>':''}</div>`).join('')}
 <div class="actions">${primary('ok','确认写入')+btn('reject','取消变更')}</div></div>`
}
async function manual(row){
 const r=await api('preview',{rev:state.rev,row})
 modal('<h2>核对改动</h2>'+r.steps.map(s=>'<small>'+h(s)+'</small>').join('')+preview(r))
}
function scrollEnd(){window.scrollTo(0,document.body.scrollHeight)}
async function send(){
 const q=$('question').value.trim()
 if(!q||busy)return
 busy=true;$('send').disabled=true;$('question').value='';$('assistant').classList.add('chat')
 const msg=document.createElement('div')
 msg.innerHTML='<div class="query">'+h(q)+'</div><div class="reply"><div class="line">'+symbol('spark')+'<strong>问迹</strong><small>正在处理请求…</small></div></div>'
 $('messages').append(msg);scrollEnd()
 const reply=msg.lastChild
 try{
 const r=await api('ask',{question:q,context:historyRows.slice(-6),online:$('model').value==='model'})
 historyRows.push({role:'user',content:q},{role:'assistant',content:r.answer.slice(0,950)+(r.token?'（草案未确认）':'')})
 reply.innerHTML=`<div class="line">${symbol('spark')}<strong>问迹</strong><small>${h(r.engine)}</small></div>
 ${r.plan?.length?'<ol>'+r.plan.map(s=>'<li>'+h(s)+'</li>').join('')+'</ol>':''}
 <div class="answer">${h(r.answer)}</div>${r.steps?.length?'<details class="trace"><summary>执行记录 · '+r.steps.length+' 步</summary>'+r.steps.map(x=>'<p>'+h(x)+'</p>').join('')+'</details>':''}
 ${(r.sources||[]).map((a,i)=>sources(a,i+1)).join('')}${r.token?preview(r):''}`
 }catch(e){reply.textContent=e.message;$('question').value=q}
 finally{busy=false;$('send').disabled=false;if(section==='home')msg.scrollIntoView({block:'start'})}
}
function help(){
 modal(`<h2>工具箱与使用说明</h2><p>模型能调用计划、校方检索、日程、空档、任务、记忆、记忆保存、日程编排、任务写入和复核工具。</p>
 <details open><summary>本地指令</summary><p>任务：完成课程论文</p><p>记住：常用校区=屏峰</p><p>明天 14:00-15:00 高数复习，冲突顺延</p><p>我的任务 / 我的记忆 / 明天的课表</p></details>
 <p>模型模式会将最近六条对话、问题及工具查到的资料发给所配置的模型，可能计费。修改先预览，20 分钟内确认有效。新对话会清空当前对话，不影响已经保存的记录。</p>
 <p>${state.ready?'当前模型为 '+h(state.model):'未配置模型。设置 DEEPSEEK_API_KEY 后重启即可启用模型。'}</p><div class="actions">${primary('close','知道了')}</div>`)
}
document.addEventListener('click',async e=>{
 if($('rail').classList.contains('open')&&!$('rail').contains(e.target)){$('rail').classList.remove('open');return}
 const b=e.target.closest('button[data-act]')
 if(!b||b.disabled)return
 const {act,val}=b.dataset
 try{
 if(act==='nav')navigate(val)
 if(act==='new'){
 if(busy)return notice('请等待本轮完成')
 if(($('question').value.trim()||$('messages').children.length)&&!confirm('清空当前对话及未确认预览？已保存的数据不受影响。'))return
 $('messages').replaceChildren();$('question').value='';historyRows=[];$('assistant').classList.remove('chat');navigate('home')
 }
 if(act==='menu')$('rail').classList.toggle('open')
 if(act==='today'){chosen=today();navigate('calendar')}
 if(act==='week'){chosen=plus(chosen,+val);render()}
 if(act==='day'){chosen=val;render()}
 if(act==='cat'){cat=val;render()}
 if(act==='edit'){const a=state.items.find(x=>x.id===val);editor(a.kind,a)}
 if(act==='add')editor(val)
 if(act==='remove')await manual({...state.items.find(x=>x.id===val),remove:true})
 if(act==='close')dialogs.close()
 if(act==='sample'){$('question').value=samples[val][3];$('question').focus()}
 if(act==='send')await send()
 if(act==='help')help()
 if(act==='later'){
 const el=b.closest('.preview');b.disabled=true
 const next=await api('replan',{token:el.dataset.token,id:val})
 el.outerHTML='<p class="success">'+h(next.steps[0])+'</p>'+preview(next)
 if($('err'))$('err').textContent=''
 }
 if(act==='ok'||act==='reject'){
 const card=b.closest('.preview'),token=card.dataset.token,ok=act==='ok'
 b.disabled=true
 const r=await api(ok?'confirm':'cancel',{token})
 if(ok){
 Object.assign(state,r)
 const last=r.items.find(a=>a.id===card.dataset.id)
 if(last?.start)chosen=last.day
 }
 const text=ok?'已写入并回读核对 · 版本 '+r.rev:'变更已取消'
 if(dialogs.open){dialogs.close();notice(text)}
 else{
 const log=card.closest('.reply').querySelector('.trace')
 if(log)log.insertAdjacentHTML('beforeend','<p>'+text+'</p>')
 historyRows.push({role:'assistant',content:text+'。如需最新状态请重新查询工具。'})
 if(ok){card.querySelectorAll('button').forEach(b=>b.remove());card.querySelector('h3').textContent=text;card.querySelector('h3').className='success';card.closest('.reply').querySelector('.answer').textContent='已确认，最终内容如下。'}else{card.innerHTML='<div class="success">'+text+'</div>'}
 }
 render()
 }
 }catch(err){notice(err.message);b.disabled=false}
})
document.addEventListener('submit',async e=>{
 e.preventDefault()
 const a=Object.fromEntries(new FormData(e.target))
 if(a.weeks)a.weeks=+a.weeks
 a.flexible=!!a.flexible
 try{await manual(a)}catch(err){notice(err.message)}
})
document.addEventListener('change',async e=>{
 const el=e.target
 if(el.id==='model'){historyRows=[];home();notice(el.value==='model'?'已切换模型模式，问题和相关资料会发送给模型':'本地模式不调用模型')}
 if(el.id==='jump'&&el.value){chosen=el.value;render()}
 if(el.dataset.stage){
 const a=state.items.find(x=>x.id===el.dataset.stage),v=el.value
 el.value=a.status
 try{await manual({...a,status:v})}catch(err){notice(err.message)}
 }
})
document.addEventListener('input',e=>{if(e.target.id==='filter'){filter=e.target.value;showCatalog()}})
$('question').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}}
async function init(){
 ;[state,catalog]=await Promise.all([api('state'),api('catalog')])
 const d=new Date()
 $('date').textContent=(d.getMonth()+1)+'月'+d.getDate()+'日　星期'+wd(today())
 $('send').innerHTML=ico('send');document.querySelector('.tools').innerHTML=ico('tools')+'工具箱'
 if(state.ready)$('model').add(new Option(state.model,'model',true,true))
 navigate('home')
}
init().catch(e=>notice(e.message))
