"""问迹 ZJUT · 本地检索与模型调用"""
import json
import os
import re
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

CARDS = json.loads(Path(__file__).with_name("campus.json").read_text(encoding="utf-8-sig"))
CAMPUSES = ("朝晖", "屏峰", "莫干山")


def config():
    custom = bool(os.getenv("WENJI_KEY"))
    return {"ready": custom or bool(os.getenv("DEEPSEEK_API_KEY")),
            "model": os.getenv("WENJI_MODEL", "gpt-4o-mini") if custom else "deepseek-flash",
            "count": len(CARDS)}


def lookup(q):
    q = re.sub(r'\s+', '', q.lower()).replace('朝辉','朝晖').replace('屏风','屏峰')
    places = sorted((c for c in CAMPUSES if c in q), key=q.index)
    bus = any(k in q for k in ('校车','班车','末班','首班','乘车','巴士','发车','车费')) or (
        len(places)==2 and any(k in q for k in ('到','去','往','→','怎么走')))
    if len(places)==2 and '从'+places[1] in q:
        places.reverse()
    meeting = any(w in q for w in ('研讨','讨论室','小组讨论','共享空间'))
    scores = []
    for i, a in enumerate(CARDS):
        t,cat = a['title'],a['category']
        if 'route' in a:
            if not bus or any(c not in a['route'] for c in places):
                continue
            if len(places)==2 and a['route']!=places and not any(w in q for w in ('往返','之间','双向')):
                continue
            if not places and not any(w in q for w in ('时刻','几点','时间表','末班','首班','班次','路线')) and not any(k in q for k in a['keys']):
                continue
            score = 12 if len(places)==2 else 4
        else:
            if places and t.split('·')[0] in CAMPUSES and t.split('·')[0] not in places:
                continue
            if (meeting or bus) and ('借阅厅' in t or '借还书' in t) and '借阅厅' not in q:
                continue
            if t=='图书馆联系电话' and '图书馆' not in q and '馆电话' not in q:
                continue
            if cat=='校区交通' and not bus and '站点' not in q and '号站' not in q:
                continue
            score = 0
        if re.sub(r"\s+", "", t.lower()) in q:
            score += 25
        for k in set(a['keys']):
            w = k.lower().replace(' ','')
            if not w or w not in q:
                continue
            if w.isascii() and w.isalpha() and not re.search('[^a-z]'+re.escape(w)+'[^a-z]', ' '+q+' '):
                continue
            score += min(9,len(w)*2)
        if meeting and '预约' in q and '研讨室预约' in t:
            score += 12
        if bus and '预约' in q and '预约和验票' in t:
            score += 10
        if score:
            scores.append((-score,i))
    return [i for _,i in sorted(scores)[:6]]
