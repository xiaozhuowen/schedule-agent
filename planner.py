"""问迹的本地数据、冲突检测和可确认的写入操作。"""
import json
import os
import sqlite3
import time
import secrets
import threading
from pathlib import Path
from datetime import date, datetime, timedelta
from contextlib import closing
from copy import deepcopy

DB = os.environ.get('WENJI_DB', str(Path(__file__).with_name('wenji.sqlite3')))
lock = threading.Lock()
pending = {}
LABEL = {'course':'课程','event':'日程','task':'任务','memory':'记忆'}
STATUS = ['待开始','进行中','已完成']

def check(ok, msg):
    if not ok:
        raise ValueError(msg)

def dumped(data):
    return json.dumps(data, ensure_ascii=False)

def db():
    c = sqlite3.connect(DB, isolation_level=None)
    c.execute('CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY, rev INTEGER, payload TEXT)')
    c.execute("INSERT OR IGNORE INTO workspace VALUES(1,0,'[]')")
    return c

def load(c=None):
    if c is None:
        with closing(db()) as con:
            return load(con)
    version, data = c.execute('SELECT rev,payload FROM workspace WHERE id=1').fetchone()
    return {'rev':version, 'items':json.loads(data)}

def valid_day(v):
    try:
        return date.fromisoformat(v)
    except Exception:
        raise ValueError('日期请使用 YYYY-MM-DD')

def minutes(v):
    try:
        t = datetime.strptime(v,'%H:%M')
        check(t.strftime('%H:%M')==v,'时间错误')
        return t.hour*60+t.minute
    except Exception:
        raise ValueError('时间请使用 HH:MM')

def clock(n):
    return '%02d:%02d'%divmod(n,60)

def schedule(items,day):
    valid_day(day)
    return sorted([a for a in items if a['kind'] in ('course','event') and a['day']==day],
                  key=lambda a:a['start'])

def find_slots(items,day,duration,earliest='08:00',latest='22:00'):
    start,stop=minutes(earliest),minutes(latest)
    check(type(duration)==int and 1<=duration<=1439 and stop>start,'时段或时长有误')
    result=[]
    for a in schedule(items,day)+[dict(start=latest,end=latest)]:
        end=min(stop, minutes(a['start']))
        if end-start>=duration:
            result.append([clock(start),clock(end)])
        start=max(start,minutes(a['end']))
    return result

def summary(a):
    kind=a['kind']
    if kind=='memory':
        return a['title']+' · '+a['value']
    if kind=='task':
        return ' · '.join(x for x in (a['title'],a['status'],a['owner'],a['day'] and a['day']+' 截止',a['note']) if x)
    return ' '.join([a['day'],a['start']+'–'+a['end'],a['title'],a['location']]).strip()

def clean(v,limit=100):
    check(isinstance(v,str) and len(v.strip())<=limit,'文字为空或过长，请缩短内容')
    return v.strip()

def validate(items):
    seen=set()
    for a in items:
        key=(a['kind'],a['title'],a.get('day'),a.get('start'),a.get('owner'))
        check(key not in seen,'重复记录，请修改原记录或调整标题和时间')
        seen.add(key)
    for day in {a['day'] for a in items if 'start' in a}:
        rows=schedule(items,day)
        for x,y in zip(rows,rows[1:]):
            check(x['end']<=y['start'],'存在时间冲突')

class Workspace:
    def __init__(self,state=None):
        self.state=load() if state is None else deepcopy(state)
        self.items=self.state['items']
        self.changes=[]
        self.steps=[]
        self.original=deepcopy(self.items)
        self.sources=[]
        self.plan=[]
    def stage(self,args,manual=False):
        # A rejected operation never changes the scratch workspace.
        before=deepcopy(self.items)
        count=len(self.changes)
        try:
            return self._stage(args,manual)
        except Exception:
            self.items[:]=before
            del self.changes[count:]
            raise
    def _stage(self,args,manual):
        check(isinstance(args,dict),'请检查输入')
        kind=args.get('kind')
        check(kind in LABEL,'未知类型')
        ident=args.get('id')
        old=next((a for a in self.items if a['id']==ident),None)
        check(not ident or old and old['kind']==kind,'找不到要修改的记录')
        if args.get('remove'):
            check(manual and old,'仅能手动移除已有项目')
            self.items.remove(old)
            self.changes.append({'action':'移除','row':old})
            return [summary(old)]
        data=dict(old or {})
        data.update(args)
        title=clean(data.get('title',''))
        check(title,'请填写名称')
        if kind=='memory' and not old:
            old=next((a for a in self.items if a['kind']==kind and a['title']==title),None)
        if old:
            self.items.remove(old)
        weeks=data.get('weeks',1)
        check(type(weeks)==int and 1<=weeks<=20 and (weeks==1 or kind=='course' and not old),'只有新课程可以按周重复，最多20周')
        result=[]
        for w in range(weeks):
            a=dict(kind=kind,title=title,id=old['id'] if old else secrets.token_hex(5))
            if kind=='task':
                a.update(day=clean(data.get('day','')),status=data.get('status',STATUS[0]),
                         owner=clean(data.get('owner',''),50),note=clean(data.get('note',''),500))
                check(a['status'] in STATUS,'未知任务状态')
                if a['day']:
                    valid_day(a['day'])
            elif kind=='memory':
                a.update(value=clean(data.get('value',''),300))
                check(a['value'],'请填写偏好内容')
            else:
                day=(valid_day(data.get('day'))+timedelta(weeks=w)).isoformat()
                st,et=minutes(data.get('start')),minutes(data.get('end'))
                check(st<et,'结束时间须晚于开始时间，不支持跨午夜')
                busy=schedule(self.items,day)
                hit=next((e for e in busy if st<minutes(e['end']) and et>minutes(e['start'])),None)
                if hit:
                    reason='与「'+summary(hit)+'」冲突'
                    slots=find_slots(self.items,day,et-st,clock(st),'23:59') if st<1439 else []
                    check(kind=='event' and data.get('flexible') is True and slots,
                          reason+('，可改到 '+slots[0][0] if slots else '，当天之后没有足够空档'))
                    ns=minutes(slots[0][0])
                    self.steps.append('重新规划 · '+reason+'，'+title+' 从 '+clock(st)+' 顺延到 '+clock(ns))
                    st,et=ns,ns+et-st
                a.update(day=day,start=clock(st),end=clock(et),location=clean(data.get('location','')))
            self.items.append(a)
            self.changes.append(dict(action='修改' if old else '新增',row=a,previous=old))
            result.append(summary(a))
        validate(self.items)
        return result

    def preview(self):
        validate(self.items)
        if not self.changes:
            return {}
        token=secrets.token_urlsafe(24)
        with lock:
            for k in list(pending):
                if pending[k][0]<time.time():
                    pending.pop(k)
            pending[token]=(time.time()+1200,deepcopy(self.state),deepcopy(self.changes))
        self.steps.append('写入前检查 · {} 项变更，未发现重叠'.format(len(self.changes)))
        return dict(token=token,changes=self.changes)

def replan(token,ident):
    with lock:
        entry=pending.get(token)
        check(entry and entry[0]>=time.time(),'原计划已过期，请重新申请')
    w=Workspace(entry[1])
    check(load()['rev']==w.state['rev'],'记录有更新，请重新规划')
    w.changes=deepcopy(entry[2])
    a=next((x for x in w.items if x['id']==ident and x['kind']=='event'),None)
    check(a and any(c['row']['id']==ident for c in w.changes),'只能调整预览中的日程')
    duration=minutes(a['end'])-minutes(a['start'])
    check(a['end']<'23:59','当日没有更晚空档，原预览仍有效')
    slots=find_slots(w.items,a['day'],duration,a['end'],'23:59')
    check(slots,'当天没有更晚的完整空档，请保留原计划或换一天')
    old=summary(a)
    a['start']=slots[0][0]
    a['end']=clock(minutes(a['start'])+duration)
    for change in reversed(w.changes):
        if change['row']['id']==ident:
            change['row']=a
            break
    w.steps.append('重新规划 · '+old+' → '+a['start']+'–'+a['end'])
    result=w.preview()
    with lock:
        check(pending.pop(token,None),'旧预览已失效')
    result['steps']=w.steps
    return result

def confirm(token):
    with lock:
        entry=pending.get(token)
        check(entry and entry[0]>=time.time(),'预览已过期或已经执行，请重新规划')
        state=entry[1]
        validate(state['items'])
        with closing(db()) as c:
            c.execute('BEGIN IMMEDIATE')
            check(load(c)['rev']==state['rev'],'课表、任务或记忆已变化，请刷新并重新规划')
            c.execute('UPDATE workspace SET rev=rev+1,payload=? WHERE id=1',(dumped(state['items']),))
            saved=load(c)
            check(saved['items']==state['items'],'回读不一致，事务已取消')
            c.commit()
        pending.pop(token)
        return saved
