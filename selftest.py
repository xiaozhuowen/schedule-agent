"""使用内存临时目录测试，不读取个人数据、密钥，不访问网络。"""
import tempfile
from pathlib import Path
import planner
from planner import Workspace, load, confirm, replan, find_slots
from tools_agent import tool
from campus import lookup, CARDS

def rejected(fn):
    try:
        fn()
    except ValueError:
        return
    raise AssertionError('预期应被拦截')

def run():
    w=Workspace()
    day='2027-01-04'
    course=dict(title='测试课',kind='course',start='14:00',end='15:30',day=day,weeks=3)
    tool(w,'put_event',course)
    token=w.preview()['token']
    assert load()['items']==[]
    confirm(token)
    rejected(lambda: confirm(token))
    assert len(load()['items'])==3
    w=Workspace()
    event=dict(kind='event',title='复习',day=day,start='14:00',end='15:00')
    rejected(lambda: w.stage(event))
    assert len(w.items)==3
    tool(w,'put_event',dict(event,flexible=True))
    assert w.items[-1]['start']=='15:30'
    tool(w,'put_task',dict(title='测试任务',owner='A',day=day))
    tool(w,'save_memory',dict(title='校区',value='屏峰'))
    orig=w.preview()['token']
    second=replan(orig,w.items[3]['id'])
    rejected(lambda: confirm(orig))
    confirm(second['token'])
    x=Workspace()
    assert len(x.items)==6 and x.items[3]['start']=='16:30'
    assert tool(x,'memory',{})[0]['value']=='屏峰'
    assert tool(x,'free_time',dict(day=day,duration=60,earliest='14:00'))[0]==['15:30','16:30']
    task=tool(x,'tasks',{})[0]
    tool(x,'put_task',dict(task,status='已完成'))
    old=Workspace()
    old.stage(dict(kind='task',title='过期'))
    stale=old.preview()['token']
    confirm(x.preview()['token'])
    rejected(lambda:confirm(stale))
    assert tool(Workspace(),'tasks',{})[0]['status']=='已完成'
    assert all(i in lookup(a['title']) for i,a in enumerate(CARDS))
    print('PASS: schedule, conflicts, replan, tasks, memory, transaction, catalog',len(CARDS))

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as d:
        planner.DB=str(Path(d)/'test.db')
        run()
