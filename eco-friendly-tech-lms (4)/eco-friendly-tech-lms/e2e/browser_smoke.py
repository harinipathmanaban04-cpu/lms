"""Headless-Firefox smoke test: visits every page of all three portals, records console errors / failed API calls,
and plays through the student learning workflow (watch -> quiz -> unlock). Requires: python selenium, firefox, geckodriver."""
import json, os, sys, time
from selenium import webdriver
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

BASE = os.environ.get('BASE', 'http://127.0.0.1:4173')
SHOTS = os.environ.get('SHOTS', '/home/claude/shots')
os.makedirs(SHOTS, exist_ok=True)
opts = Options()
opts.add_argument('-headless')
opts.binary_location = os.environ.get('FIREFOX', '/home/claude/mamba/envs/browser/bin/firefox')
opts.set_preference('media.autoplay.default', 0)
opts.set_preference('media.autoplay.blocking_policy', 0)
d = webdriver.Firefox(options=opts, service=Service(os.environ.get('GECKO', '/home/claude/mamba/envs/browser/bin/geckodriver')))
d.set_window_size(1440, 900)
W = lambda t=15: WebDriverWait(d, t)
results, problems = [], []

HOOK = """if(!window.__hooked){window.__hooked=true;window.__errs=[];
const oe=console.error;console.error=function(){window.__errs.push('console.error: '+[...arguments].map(String).join(' ').slice(0,300));oe.apply(console,arguments)};
window.addEventListener('error',e=>window.__errs.push('window.error: '+e.message));
window.addEventListener('unhandledrejection',e=>window.__errs.push('unhandledrejection: '+(e.reason&&e.reason.message||e.reason)));}"""

def login(portal, email, pw):
    d.get(BASE + '/login'); d.execute_script('localStorage.clear()'); d.get(BASE + '/login')
    W().until(EC.presence_of_element_located((By.ID, 'email')))
    label = {'admin': 'Super Admin', 'trainer': 'Trainer', 'student': 'Student'}[portal]
    d.find_element(By.XPATH, f"//button[@role='tab'][contains(., '{label}')]").click()
    d.find_element(By.ID, 'email').send_keys(email)
    d.find_element(By.ID, 'password').send_keys(pw)
    d.find_element(By.XPATH, "//button[contains(., 'Sign in')]").click()
    W().until(EC.url_contains(f'/{portal}'))
    time.sleep(1.2)
    d.execute_script(HOOK)

def logout():
    d.execute_script("localStorage.clear()"); d.get(BASE + '/login')

def goto(path):
    d.execute_script("window.history.pushState({}, '', arguments[0]); window.dispatchEvent(new PopStateEvent('popstate'));", path)

def visit(path, name, wait=1.6, expect=None):
    d.execute_script(HOOK)
    d.execute_script("window.__errs=[]")
    goto(path); time.sleep(wait)
    errs = d.execute_script("return window.__errs") or []
    text = d.find_element(By.TAG_NAME, 'body').text
    bad = []
    if 'Something went wrong' in text: bad.append('page shows error state')
    if len(text.strip()) < 40: bad.append('page nearly empty')
    if expect and expect not in text: bad.append(f'missing text "{expect}"')
    bad += errs
    d.save_screenshot(f'{SHOTS}/{name}.png')
    results.append((path, 'FAIL' if bad else 'ok'))
    if bad: problems.append((path, bad))
    return text

def click_text(txt, tag='button', t=10):
    el = W(t).until(EC.element_to_be_clickable((By.XPATH, f"//{tag}[contains(normalize-space(.), '{txt}')]")))
    el.click(); return el

c = json.load(open('/tmp/e2e_ctx.json'))
import traceback
def section(name):
    def deco(fn):
        try: fn()
        except Exception as e:
            results.append((f'SECTION {name} aborted: {type(e).__name__}', 'FAIL')); problems.append((name, [traceback.format_exc()[-600:]]))
            try: d.save_screenshot(f'{SHOTS}/abort-{name}.png')
            except Exception: pass
        return fn
    return deco

@section('login')
def _():
    # ---------------- login validation
    d.get(BASE + '/login'); W().until(EC.presence_of_element_located((By.ID, 'email')))
    d.save_screenshot(f'{SHOTS}/00-login.png')
    d.find_element(By.ID, 'email').send_keys('nobody@x.com'); d.find_element(By.ID, 'password').send_keys('wrong')
    d.find_element(By.XPATH, "//button[contains(., 'Sign in')]").click()
    W().until(EC.presence_of_element_located((By.XPATH, "//*[contains(., 'Invalid email or password')]")))
    results.append(('login invalid message', 'ok'))


@section('admin')
def _():
    # ---------------- ADMIN
    login('admin', 'admin@ecofriendlytech.com', 'Admin@12345')
    for i, (p, n, x) in enumerate([('/admin', 'Overview', 'Total trainers'), ('/admin/accounts', 'Account management', None), ('/admin/teams', 'Team management', 'Solar Batch A'), ('/admin/trainers', 'Trainers', 'Anita Rao'),
        ('/admin/courses', 'Courses', 'Solar PV'), ('/admin/videos', 'Course videos', 'Lesson 1'), ('/admin/quizzes', 'Quiz monitoring', None), ('/admin/timetable', 'Timetable', None), ('/admin/certificates', 'Certificates', None),
        ('/admin/chat', 'Chat monitoring', None), ('/admin/notifications', 'Notifications', None), ('/admin/reports', 'Reports', None), ('/admin/activity', 'Activity history', 'Login'), ('/admin/profile', 'Change password', 'Change password')]):
        visit(p, f'a{i:02d}-' + p.strip('/').replace('/', '-'), expect=x)
    # trainer detail via UI
    visit('/admin/trainers', 'a-trainers'); click_text('Anita Rao', 'h3'); time.sleep(1.5)
    t = d.find_element(By.TAG_NAME, 'body').text; results.append(('admin trainer detail', 'ok' if 'Assigned courses' in t else 'FAIL'))
    d.save_screenshot(f'{SHOTS}/a-trainer-detail.png')
    # create account via UI -> credentials modal
    visit('/admin/accounts', 'a-accounts'); click_text('Create account'); W().until(EC.presence_of_element_located((By.XPATH, "//input[@placeholder='e.g. Priya Sharma']")))
    d.find_element(By.XPATH, "//input[@placeholder='e.g. Priya Sharma']").send_keys('Browser Student')
    d.find_element(By.XPATH, "//input[@placeholder='name@company.com']").send_keys(f'browser.student{int(time.time())}@ecofriendlytech.com')
    d.find_elements(By.XPATH, "//button[contains(normalize-space(.), 'Create account')]")[-1].click()
    W().until(EC.presence_of_element_located((By.XPATH, "//*[contains(text(),'Login credentials')]")))
    pw = d.find_element(By.XPATH, "//p[contains(.,'Password:')]/b").text
    results.append(('admin create account shows credentials', 'ok' if len(pw) >= 8 else 'FAIL'))
    d.save_screenshot(f'{SHOTS}/a-credentials.png'); click_text('Done')
    logout()


@section('trainer')
def _():
    # ---------------- TRAINER
    login('trainer', 'anita.trainer@ecofriendlytech.com', 'Trainer@12345')
    for i, (p, n, x) in enumerate([('/trainer', 'dash', 'Assigned courses'), ('/trainer/courses', 'courses', 'Solar PV'), ('/trainer/videos', 'videos', 'Lesson 1'), ('/trainer/quizzes', 'quizzes', None), ('/trainer/materials', 'materials', None),
        ('/trainer/students', 'students', 'Rahul Verma'), ('/trainer/results', 'results', None), ('/trainer/live', 'live', None), ('/trainer/chat', 'chat', None), ('/trainer/notifications', 'notifications', None), ('/trainer/profile', 'profile', 'Teaching assignments')]):
        visit(p, f't{i:02d}-' + n, expect=x)
    visit(f"/trainer/courses/{c['courseId']}", 't-course-detail', expect='Assigned students')
    # quiz review modal
    visit('/trainer/videos', 't-videos2'); click_text('Quiz', 'button'); time.sleep(1.2)
    tx = d.find_element(By.TAG_NAME, 'body').text; results.append(('trainer quiz review modal', 'ok' if 'Review & edit' in tx or 'Questions' in tx else 'FAIL')); d.save_screenshot(f'{SHOTS}/t-quiz-review.png')
    d.find_element(By.XPATH, "//button[@aria-label='Close']").click()
    # upload modal
    click_text('Upload videos'); time.sleep(0.8); d.save_screenshot(f'{SHOTS}/t-upload-modal.png'); d.find_element(By.XPATH, "//button[@aria-label='Close']").click()
    # schedule a class via UI
    visit('/trainer/live', 't-live'); click_text('Schedule class'); W().until(EC.presence_of_element_located((By.XPATH, "//input[contains(@placeholder,'Inverter')]")))
    d.find_element(By.XPATH, "//input[contains(@placeholder,'Inverter')]").send_keys('Browser Live Class')
    d.find_element(By.XPATH, "//input[@type='datetime-local']").clear()
    d.execute_script("""const i=document.querySelector("input[type=datetime-local]");const t=new Date(Date.now()+10*60000);t.setMinutes(t.getMinutes()-t.getTimezoneOffset());const v=t.toISOString().slice(0,16);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,v);i.dispatchEvent(new Event('input',{bubbles:true}));""")
    d.find_elements(By.XPATH, "//button[contains(normalize-space(.), 'Schedule class')]")[-1].click(); time.sleep(1.5)
    results.append(('trainer scheduled live class via UI', 'ok' if 'Browser Live Class' in d.find_element(By.TAG_NAME, 'body').text else 'FAIL')); d.save_screenshot(f'{SHOTS}/t-live-scheduled.png')
    logout()


@section('student')
def _():
    # ---------------- STUDENT
    login('student', 'rahul.student@ecofriendlytech.com', 'Student@12345')
    for i, (p, n, x) in enumerate([('/student', 'dash', 'Your trainer'), ('/student/courses', 'courses', 'Solar PV'), ('/student/videos', 'videos', 'Lesson 1'), ('/student/quizzes', 'quizzes', None), ('/student/materials', 'materials', None),
        ('/student/live', 'live', 'Browser Live Class'), ('/student/performance', 'perf', None), ('/student/certificates', 'certs', None), ('/student/chat', 'chat', 'Anita Rao'), ('/student/notifications', 'notifications', 'Live class scheduled'), ('/student/profile', 'profile', 'Learning assignments')]):
        visit(p, f's{i:02d}-' + n, expect=x)
    d.execute_script("window.__errs=[]")
    # ---- learning workflow
    goto(f"/student/learn/{c['courseId']}"); time.sleep(2.5)
    W().until(EC.presence_of_element_located((By.TAG_NAME, 'video')))
    d.save_screenshot(f'{SHOTS}/s-learn-1.png')
    side = d.find_element(By.TAG_NAME, 'aside').text
    results.append(('student sidebar shows locked lessons', 'ok' if side.count('Locked') >= 2 else 'FAIL'))
    # forward seek is blocked
    d.execute_script("const v=document.querySelector('video');v.muted=true;v.currentTime=3;")
    time.sleep(0.8)
    pos = d.execute_script("return document.querySelector('video').currentTime")
    results.append((f'forward seek blocked (position after seek to 3s = {pos:.1f})', 'ok' if pos < 1.6 else 'FAIL'))
    # locked lesson click shows message and stays
    click_text('Lesson 2', 'span'); time.sleep(0.6)
    results.append(('locked lesson does not open', 'ok' if '/learn/' in d.current_url and d.current_url.split('/')[-1] != '' and 'Lesson 1' in d.find_element(By.TAG_NAME, 'h1').text else 'FAIL'))
    # play for real
    d.execute_script("const v=document.querySelector('video');v.muted=true;v.currentTime=0;v.play();")
    W(40).until(EC.presence_of_element_located((By.XPATH, "//p[contains(normalize-space(.),'Question 1 of 5')]")))
    d.save_screenshot(f'{SHOTS}/s-quiz-open.png')
    # first attempt: choose wrong answers for 2 questions (fail), then retry and pass
    def answer(wrong):
        for i in range(5):
            opts = d.find_elements(By.XPATH, "//div[@role='radiogroup']/button")
            pick = [o for o in opts if ('Right answer' in o.text) != wrong][0]
            pick.click(); time.sleep(0.15)
            if i < 4: click_text('Next', 'button')
        click_text('Submit answers', 'button')
        W().until(EC.presence_of_element_located((By.XPATH, "//*[contains(text(),'Quiz result')]")))
    answer(wrong=True)
    t = d.find_element(By.TAG_NAME, 'body').text
    results.append(('wrong answers: fail message + try again', 'ok' if 'Try again' in t and '0/5' in t else 'FAIL')); d.save_screenshot(f'{SHOTS}/s-quiz-fail.png')
    click_text('Try again', 'button'); W().until(EC.presence_of_element_located((By.XPATH, "//p[contains(normalize-space(.),'Question 1 of 5')]")))
    answer(wrong=False)
    t = d.find_element(By.TAG_NAME, 'body').text
    results.append(('5/5 passes and unlocks next', 'ok' if 'is now unlocked' in t and 'Continue to next video' in t else 'FAIL')); d.save_screenshot(f'{SHOTS}/s-quiz-pass.png')
    click_text('Continue to next video', 'button'); time.sleep(2)
    results.append(('continue opens Lesson 2', 'ok' if 'Lesson 2' in d.find_element(By.TAG_NAME, 'h1').text else 'FAIL'))
    d.save_screenshot(f'{SHOTS}/s-learn-2.png')
    errs = d.execute_script("return window.__errs") or []
    if errs: problems.append(('learning flow', errs)); results.append(('learning flow console', 'FAIL'))
    # chat + attendance quick UI test
    visit('/student/chat', 's-chat2'); 
    ta = W().until(EC.presence_of_element_located((By.XPATH, "//textarea[@aria-label='Message']")))
    ta.send_keys('Hello trainer from the browser test'); d.find_element(By.XPATH, "//button[@aria-label='Send']").click(); time.sleep(1.5)
    results.append(('student chat message appears', 'ok' if 'Hello trainer from the browser test' in d.find_element(By.TAG_NAME, 'body').text else 'FAIL')); d.save_screenshot(f'{SHOTS}/s-chat-sent.png')
    # mobile layout check
    d.set_window_size(390, 800); visit('/student', 's-mobile-dash'); visit('/student/courses', 's-mobile-courses')
    d.set_window_size(820, 1000); visit('/student', 's-tablet-dash')
d.quit()

fails = [r for r in results if r[1] != 'ok']
print(f'\n{len(results)-len(fails)}/{len(results)} checks ok')
for p, s in results: print(('  ✔ ' if s == 'ok' else '  ✘ ') + p)
for p, b in problems: print('PROBLEM', p, b)
sys.exit(1 if fails else 0)
