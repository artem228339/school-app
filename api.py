from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles
import sqlite3
from datetime import datetime, timedelta
import urllib.request
import json

app = FastAPI()
OLLAMA_URL = "https://lawyers-centers-energy-going.trycloudflare.com"
MODEL = "qwen2.5vl:3b"

def db():
    conn = sqlite3.connect("school.db")
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = db()
    c = conn.cursor()
    c.execute("""CREATE TABLE IF NOT EXISTS schedule (
        date TEXT, num INTEGER, subject TEXT,
        teacher TEXT, cabinet TEXT,
        duration INTEGER DEFAULT 45,
        status TEXT DEFAULT 'normal',
        PRIMARY KEY (date, num)
    )""")
    c.execute("""CREATE TABLE IF NOT EXISTS substitutions (
        date TEXT, num INTEGER, old_subject TEXT,
        new_subject TEXT, new_cabinet TEXT, new_teacher TEXT,
        reason TEXT, PRIMARY KEY (date, num)
    )""")
    c.execute("""CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT, time TEXT, title TEXT, body TEXT, type TEXT, student_name TEXT
    )""")
    c.execute("""CREATE TABLE IF NOT EXISTS grades (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject TEXT, date TEXT, value INTEGER, type TEXT, comment TEXT
    )""")
    c.execute("""CREATE TABLE IF NOT EXISTS attendance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject TEXT, date TEXT, status TEXT, reason TEXT
    )""")
    c.execute("""CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY, value TEXT
    )""")
    conn.commit()
    conn.close()

init_db()
BREAKS = {1:10, 2:10, 3:20, 4:10, 5:10, 6:10, 7:10}

def compute_times(lessons):
    current = datetime.strptime("08:30", "%H:%M")
    result = []
    for l in lessons:
        num = l["num"]
        status = l["status"]
        duration = l["duration"] or 45
        if status == "removed":
            l["start_time"] = None
            l["end_time"] = None
            result.append(l)
            continue
        start = current
        end = start + timedelta(minutes=duration)
        l["start_time"] = start.strftime("%H:%M")
        l["end_time"] = end.strftime("%H:%M")
        result.append(l)
        brk = 5 if duration == 30 else BREAKS.get(num, 10)
        current = end + timedelta(minutes=brk)
    return result

@app.get("/week")
def week():
    conn = db()
    dates = [r["date"] for r in conn.execute(
        "SELECT DISTINCT date FROM schedule ORDER BY date"
    ).fetchall()]
    result = {}
    for d in dates:
        rows = conn.execute(
            "SELECT * FROM schedule WHERE date=? ORDER BY num", (d,)
        ).fetchall()
        result[d] = compute_times([dict(r) for r in rows])
    subs = conn.execute("SELECT * FROM substitutions").fetchall()
    conn.close()
    return {"days": result, "substitutions": [dict(s) for s in subs]}

@app.get("/vacation")
def vacation():
    conn = db()
    row = conn.execute("SELECT value FROM settings WHERE key='vacation_start'").fetchone()
    conn.close()
    if not row:
        return {"days_left": None}
    vac_date = datetime.strptime(row["value"], "%d.%m.%Y")
    days = (vac_date - datetime.now()).days
    return {"days_left": max(days, 0), "date": row["value"]}

@app.get("/grades")
def get_grades(subject: str = None):
    conn = db()
    if subject:
        g = conn.execute("SELECT * FROM grades WHERE subject=? ORDER BY date", (subject,)).fetchall()
        a = conn.execute("SELECT * FROM attendance WHERE subject=? ORDER BY date", (subject,)).fetchall()
    else:
        g = conn.execute("SELECT * FROM grades ORDER BY subject, date").fetchall()
        a = conn.execute("SELECT * FROM attendance ORDER BY subject, date").fetchall()
    conn.close()
    return {"grades": [dict(r) for r in g], "attendance": [dict(r) for r in a]}

@app.get("/subjects")
def subjects():
    conn = db()
    rows = conn.execute("SELECT DISTINCT subject FROM grades ORDER BY subject").fetchall()
    conn.close()
    return [r["subject"] for r in rows]

@app.get("/notifications")
def get_notifications(date: str = None, student: str = None):
    if date is None:
        date = datetime.now().strftime("%d.%m.%Y")
    conn = db()
    rows = conn.execute(
        "SELECT * FROM notifications WHERE date=? ORDER BY id DESC", (date,)
    ).fetchall()
    conn.close()
    result = []
    for r in rows:
        n = dict(r)
        if not n["student_name"] or (student and n["student_name"].lower() == student.lower()):
            result.append(n)
    return result

@app.post("/ai/chat")
async def ai_chat(request: Request):
    data = await request.json()
    text = data.get("message", "")
    subject = data.get("subject")
    image = data.get("image")

    sys_prompt = (
        "Ты дружелюбный школьный ИИ-помощник. Общайся просто, на 'ты', без официоза. "
        "Помогай с домашкой пошагово, объясняй темы простыми словами, как для школьника. "
        "Если на фото задание — распознай его, реши и объясни по шагам."
    )
    if subject:
        sys_prompt += f" Предмет: {subject}."

    messages = [{"role": "system", "content": sys_prompt}]
    if image:
        messages.append({"role": "user", "content": text, "images": [image.split(",")[-1]]})
    else:
        messages.append({"role": "user", "content": text})

    payload = json.dumps({"model": MODEL, "messages": messages, "stream": False}).encode("utf-8")
    req = urllib.request.Request(
        f"{OLLAMA_URL}/api/chat",
        data=payload,
        headers={
            "Content-Type": "application/json",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
            "Accept": "application/json",
            "Origin": OLLAMA_URL,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            result = json.loads(resp.read().decode("utf-8"))
            answer = result.get("message", {}).get("content", "").strip()
            return {"answer": answer or "Пустой ответ от ИИ."}
    except Exception as e:
        return {"answer": f"Ошибка связи с ИИ: {e}"}

def seed_week():
    conn = db()
    c = conn.cursor()
    c.execute("DELETE FROM schedule")
    c.execute("DELETE FROM substitutions")
    c.execute("DELETE FROM notifications")
    c.execute("DELETE FROM grades")
    c.execute("DELETE FROM attendance")
    c.execute("DELETE FROM settings")

    now = datetime.now()
    monday = now - timedelta(days=now.weekday())
    base = [
        ("Русский язык","Иванова А.П.","201"),
        ("Алгебра","Петрова М.С.","203"),
        ("Физика","Сидоров В.Н.","105"),
        ("Геометрия","Петрова М.С.","203"),
        ("Обществознание","Козлова Е.В.","302"),
        ("История","Козлова Е.В.","302"),
        ("Информатика","Смирнов К.А.","401"),
    ]
    for d in range(5):
        date = (monday + timedelta(days=d)).strftime("%d.%m.%Y")
        for i, (subj, teacher, cab) in enumerate(base, start=1):
            dur, status = 45, "normal"
            if d == 2:
                dur, status = 30, "short"
            if d == 3 and i == 5:
                status = "removed"
            c.execute(
                "INSERT OR REPLACE INTO schedule (date,num,subject,teacher,cabinet,duration,status) VALUES (?,?,?,?,?,?,?)",
                (date, i, subj, teacher, cab, dur, status)
            )

    today = now.strftime("%d.%m.%Y")
    c.execute(
        "INSERT OR REPLACE INTO substitutions (date,num,old_subject,new_subject,new_cabinet,new_teacher,reason) VALUES (?,?,?,?,?,?,?)",
        (today, 4, "Геометрия", "Информатика", "401", "Смирнов К.А.", "Учитель на больничном")
    )

    notifications = [
        (today,"08:00","Нарушители","Петров И. (8А) — опоздание. Смирнова А. (9Б) — без сменки.","violation",None),
        (today,"08:00","Ты в списке","Иванов К., у тебя замечание: телефон на уроке.","violation","Иванов К."),
        (today,"08:15","Короткий день","Сегодня все уроки по 30 минут.","short",None),
        (today,"08:20","Урок снят","5-й урок (Обществознание) снят.","removed",None),
        (today,"08:25","Замена","4-й урок: Геометрия → Информатика, каб. 401.","substitution",None),
    ]
    for n in notifications:
        c.execute("INSERT INTO notifications (date,time,title,body,type,student_name) VALUES (?,?,?,?,?,?)", n)

    grades = [
        ("Алгебра", "10.12.2026", 5, "ответ", ""),
        ("Алгебра", "15.12.2026", 4, "самостоятельная", ""),
        ("Алгебра", "20.12.2026", 3, "контрольная", ""),
        ("Русский язык", "12.12.2026", 5, "сочинение", ""),
        ("Русский язык", "18.12.2026", 4, "диктант", ""),
        ("Физика", "11.12.2026", 4, "лабораторная", ""),
        ("Физика", "19.12.2026", 5, "ответ", ""),
        ("Геометрия", "14.12.2026", 4, "ответ", ""),
        ("История", "16.12.2026", 5, "доклад", ""),
        ("Информатика", "17.12.2026", 5, "практика", ""),
    ]
    for g in grades:
        c.execute("INSERT INTO grades (subject, date, value, type, comment) VALUES (?,?,?,?,?)", g)

    attendance = [
        ("Алгебра", "15.12.2026", "Н", "без уважительной"),
        ("Физика", "11.12.2026", "УП", "болезнь"),
        ("Русский язык", "18.12.2026", "НП", "прогул"),
        ("История", "16.12.2026", "УП", "справка"),
    ]
    for a in attendance:
        c.execute("INSERT INTO attendance (subject, date, status, reason) VALUES (?,?,?,?)", a)

    c.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('vacation_start', ?)", ("31.12.2026",))
    conn.commit()
    conn.close()

seed_week()
app.mount("/", StaticFiles(directory="static", html=True), name="static")