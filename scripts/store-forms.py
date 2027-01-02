# Fills in LG's two forms for the store from the pictures of scripts/store-tv.ts.   python3 scripts/store-forms.py <folder with LG's forms, the .ppt already as .pptx> <folder with the pictures> <folder for the result> <folder of add_slide.py and clean.py>
import copy, json, os, re, subprocess, sys, zipfile
from pptx import Presentation
from pptx.util import Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
forms, shots, out, tools = sys.argv[1:5]; VERSION = json.load(open('package.json'))['version']; PLACES = json.load(open(os.path.join(shots, 'places.json'))); os.makedirs(out, exist_ok=True); DATE = '2027 / 01 / 02'
RED = RGBColor(0xE0, 0x1B, 0x24)
# (section, title, picture, [(button, description)], details)
PAGES = [
 ('5. Main Page Description', '1. Start Page (shown the first time only)', '01 before you begin', [('agree', 'Agree: opens the main page. The note is not shown again.'), ('not', 'Not now: leaves the app, like Back on the first page.'), ('volume', 'Volume of music, whisper and hidden sentences.')], ['A short safety note. Back on the remote asks the TV to leave the app.']),
 ('5. Main Page Description', '2. Main Page', '02 start', [('begin', 'Begin: starts the gaze over the whole screen.'), ('min5', 'How long: 1 to 60 minutes.'), ('round1', 'Repeat: 1, 2, 3 or 5 times the chosen time in one piece, or until Stop.'), ('picture', 'Picture: opens the list of pictures.'), ('words', 'Affirmations: opens the sentences.'), ('sound-chakras', 'Sound: two kinds of music, or silence.'), ('volume', 'Volume: opens a small panel. It closes by itself.')], ['Main page. Back asks the TV to leave the app. Every button works with the pointer, the four arrows and OK.', 'All choices are kept on the TV and are there again after a restart.']),
 ('6. Sub Page Description', '2. Picture', '03 pictures', [('yantra', 'Sri Yantra.'), ('ram', 'Shri Ram.'), ('ember', 'Ember Ring.')], ['Choosing a picture goes back to the main page. Back does the same without a change.', 'The pictures are films inside the app, without sound: 4K (HEVC) where the TV supports it, otherwise Full HD (H.264). Nothing is streamed.']),
 ('6. Sub Page Description', '3. Affirmations', '04 affirmations', [('tabown', 'My own: sentences the person added.'), ('tab1', 'Groups of ready sentences.'), ('l0', 'Switches one sentence on or off. A new one is spoken once as a sample.'), ('add', 'Add a sentence with the remote or the TV keyboard.'), ('phone', 'Add sentences with a phone.'), ('all', 'Tick or untick the whole group.'), ('copy', 'Copies the group to My own, where it can be changed.'), ('gap20', 'Pause between two sentences.'), ('way-words', 'Whisper, hidden in the music, faint in the picture: each on or off.')], ['Long lists scroll with the arrows, the pointer and the wheel. Back goes to the main page.', 'Hidden and faint sentences are off until the person switches them on. They are only the sentences the person ticked, and the page explains what they are.']),
 ('6. Sub Page Description', '4. My own sentences', '05 my own', [('o', 'Switches the sentence on or off.'), ('oh', 'Hear it: speaks it once, if it has a voice.'), ('oe', 'Edit: change the words.'), ('ox', 'Remove: asks first, then deletes it.'), ('add', 'Add another sentence.')], ['A sentence without a recorded voice appears as quiet words during the gaze.']),
 ('6. Sub Page Description', '5. Add with the remote', '06 add with the remote', [('field', 'OK opens the keyboard of the TV. Its microphone works too.'), ('keep', 'Keep it: stores the sentence on the TV.')], ['Back closes the keyboard first, then goes to Affirmations without a change. Up to 200 characters. An empty or double sentence is refused with a message.']),
 ('6. Sub Page Description', '6. Add with my phone (optional, needs internet)', '07 add with the phone', [('done', 'Done: back to My own.'), ('again', 'Shows a new code.')], ['How to test: open the QR code with any phone on any network, write a sentence, press “Send to the TV”. It appears on the TV within a few seconds. No account is needed.', 'The code is new every time and works for ten minutes. Without internet the page says that the website cannot be reached; the rest of the app works as usual.']),
 ('6. Sub Page Description', '7. Volume', '08 volume', [('mute-music', 'Mute or unmute this sound.'), ('less-music', 'Softer.'), ('more-music', 'Louder.')], ['Opens with Volume, top right, on every page. Closes with Back or by itself after a few seconds. The volume keys of the remote change the volume of the TV as usual.']),
 ('6. Sub Page Description', '8. The gaze: Sri Yantra', '09 gaze sri yantra', [], ['The picture opens from black, fills the whole screen and turns slowly for the chosen time. Music and soft sentences play. At the end it closes into black and the main page comes back.', 'Nothing is shown over the picture until a key is pressed or the pointer moves. Back or Stop ends it at once: first it goes dark, a second Back goes straight to the main page.']),
 ('6. Sub Page Description', '9. The gaze: Shri Ram', '10 gaze shri ram', [], ['The same function with another picture.']),
 ('6. Sub Page Description', '10. The gaze: Ember Ring', '11 gaze ember ring', [], ['The same function with another picture.']),
 ('6. Sub Page Description', '11. During the gaze, after any key', '12 during the gaze', [('stop', 'Stop: ends the gaze.'), ('mute-music', 'Mute for each sound.'), ('more-music', 'Louder or softer for each sound.')], ['The panel appears with any key or a move of the pointer and leaves after about five seconds. Home hides the app and ends the gaze; the app is on its main page when it is opened again.']),
]
# ---------- structure: one slide for each page, without LG's sample pages
work = os.path.join(out, '_ux.pptx'); src = os.path.join(forms, 'ux_scenario_document_4.3.pptx'); d = os.path.join(out, '_un'); subprocess.run(['rm', '-rf', d]); zipfile.ZipFile(src).extractall(d)
names = []; 
for _ in PAGES: names.append(re.search(r'slides/(slide\d+\.xml)', subprocess.run([sys.executable, os.path.join(tools, 'add_slide.py'), d, 'slide11.xml'], capture_output=True, text=True, check=True).stdout).group(1))
pres = os.path.join(d, 'ppt/presentation.xml'); rels = open(os.path.join(d, 'ppt/_rels/presentation.xml.rels')).read(); rid = {}
for m in re.finditer(r'<Relationship [^>]*>', rels):
    t = m.group(0); k = re.search(r'Target="slides/(slide\d+\.xml)"', t)
    if k: rid[k.group(1)] = re.search(r'Id="([^"]+)"', t).group(1)
x = open(pres).read(); lst = re.search(r'<p:sldIdLst>.*?</p:sldIdLst>', x, re.S).group(0); item = {re.search(r'r:id="([^"]+)"', t).group(1): t for t in re.findall(r'<p:sldId [^>]*/>', lst)}
order = ['slide1.xml', 'slide2.xml', 'slide3.xml', 'slide4.xml', 'slide6.xml', names[0], names[1], 'slide9.xml', *names[2:], 'slide12.xml', 'slide13.xml', 'slide15.xml']
open(pres, 'w').write(x.replace(lst, '<p:sldIdLst>' + ''.join(item[rid[n]] for n in order) + '</p:sldIdLst>')); subprocess.run([sys.executable, os.path.join(tools, 'clean.py'), d], check=True, capture_output=True)
subprocess.run(f'cd "{d}" && rm -f ../_ux.pptx && zip -qXrD ../_ux.pptx .', shell=True, check=True)
# ---------- content
p = Presentation(work); S = list(p.slides)
def put(shape, lines, size=None):
    """Writes lines into a shape and keeps the look of its first run."""
    tf = shape.text_frame; runs = [r for q in tf.paragraphs for r in q.runs]; f = runs[0].font if runs else None; look = (size or (f.size.pt if f is not None and f.size else 10), f.bold if f is not None else None); first = tf.paragraphs[0]
    for q in list(tf.paragraphs)[1:]: q._p.getparent().remove(q._p)
    for r in list(first.runs)[1:]: r._r.getparent().remove(r._r)
    for b in first._p.findall('{http://schemas.openxmlformats.org/drawingml/2006/main}br'): first._p.remove(b)
    if not first.runs: first.add_run()
    base = copy.deepcopy(first._p)
    for i, l in enumerate(lines):
        if i: first._p.getparent().append(copy.deepcopy(base))
        q = tf.paragraphs[i]; q.runs[0].text = l; q.runs[0].font.size = Pt(look[0]); q.runs[0].font.italic = False
def cell(c, text, size=8, bold=False, align=None):
    tf = c.text_frame
    for q in list(tf.paragraphs)[1:]: q._p.getparent().remove(q._p)
    q = tf.paragraphs[0]
    for r in list(q.runs)[1:]: r._r.getparent().remove(r._r)
    for b in q._p.findall('{http://schemas.openxmlformats.org/drawingml/2006/main}br'): q._p.remove(b)
    r = q.runs[0] if q.runs else q.add_run(); r.text = text; r.font.size = Pt(size); r.font.bold = bold; r.font.italic = False; r.font.name = 'Arial'; c.margin_left = c.margin_right = Pt(4); c.margin_top = c.margin_bottom = Pt(1); c.vertical_anchor = MSO_ANCHOR.MIDDLE
    if align: q.alignment = align
def by(s, start): return next(h for h in s.shapes if h.has_text_frame and h.text_frame.text.strip().startswith(start))
def drop(h): h._element.getparent().remove(h._element)
def note(s, top, lines, size=10):
    h = next(h for h in s.shapes if h.has_text_frame and h.text_frame.text.startswith('Detailed Information')); tf = h.text_frame; head = copy.deepcopy(tf.paragraphs[0]._p); A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
    for q in list(tf.paragraphs)[1:]: q._p.getparent().remove(q._p)
    q = tf.paragraphs[0]
    for b in q._p.findall(A + 'br'): q._p.remove(b)
    for r in list(q.runs)[1:]: r._r.getparent().remove(r._r)
    q.runs[0].text = 'Detailed Information'
    for l in lines: n = tf.add_paragraph(); r = n.add_run(); r.text = '- ' + l; r.font.size = Pt(size); r.font.bold = False; r.font.name = 'Arial'; r.font.color.rgb = RGBColor(0, 0, 0)
    for h2 in [h2 for h2 in s.shapes if h2.has_text_frame and h2.text_frame.text.strip().startswith('*Note')]: drop(h2)
# title
s = S[0]; put(by(s, '(Please'), ['Trataka Yoga']); t = next(h for h in s.shapes if h.has_table).table; cell(t.cell(0, 1), DATE, 14); cell(t.cell(1, 1), VERSION, 14); cell(t.cell(2, 1), 'Name: Narashiman Krishnamurthy (Suprasuta)', 12); q = t.cell(2, 1).text_frame.add_paragraph(); r = q.add_run(); r.text = 'E-mail address: support@suprasuta.in'; r.font.size = Pt(12); r.font.name = 'Arial'
# contents
s = S[1]; h = by(s, '1. Basic')
for q in list(h.text_frame.paragraphs):
    if 'Guideline' in ''.join(r.text for r in q.runs): q._p.getparent().remove(q._p)
# basic information, as a table in place of LG's picture of one
s = S[2]; [drop(h) for h in list(s.shapes) if h.shape_type == 13]
rows = [('App Title', 'Trataka Yoga'), ('Category', 'Life'), ('File Type', 'Web (packaged app, all files inside)'), ('Optimized Resolution', '1920*1080. Films in 3840*2160 where the TV supports it'), ('Service Area Information', 'Global'), ('App Service Language', 'English'), ('Geo-IP Block', 'No'), ('SDK Version', 'webOS TV CLI 3.2.6, webOS TV 5.0 or higher'), ('In-App Ad', 'Not Applicable'), ('Paid Content', 'Not Applicable (free)'), ('Sound (For Game Type)', 'Not a game. Background music: Yes. Spoken sentences: Yes'), ('Service URL (For Web Type)', 'Not Applicable (the app is packaged)'), ('Test URL (For Web Type)', 'Not Applicable (test with the .ipk file)'), ('Service Platform', 'webOS')]
g = s.shapes.add_table(len(rows) + 1, 3, Pt(15), Pt(56), Pt(750), Pt(390)); t = g.table; t.columns[0].width, t.columns[1].width, t.columns[2].width = Pt(130), Pt(200), Pt(420); g._element.graphic.graphicData.tbl.tblPr.set('bandRow', '0')
for i, c in enumerate(['Category', 'Items', 'Input (By Developer)']): cell(t.cell(0, i), c, 11, True); t.cell(0, i).fill.solid(); t.cell(0, i).fill.fore_color.rgb = RGBColor(0x40, 0x40, 0x40); t.cell(0, i).text_frame.paragraphs[0].runs[0].font.color.rgb = RGBColor(255, 255, 255)
for i, (a, b) in enumerate(rows, 1):
    for j, v in enumerate(['App Information' if i == 1 else 'Test Information' if i == 12 else '', a, b]): cell(t.cell(i, j), v, 11, j < 2); t.cell(i, j).fill.solid(); t.cell(i, j).fill.fore_color.rgb = RGBColor(0xD9, 0xD9, 0xD9) if j < 2 else RGBColor(255, 255, 255); t.cell(i, j).text_frame.paragraphs[0].runs[0].font.color.rgb = RGBColor(0, 0, 0)
t.cell(1, 0).merge(t.cell(11, 0)); t.cell(12, 0).merge(t.cell(14, 0))
# history
t = next(h for h in S[3].shapes if h.has_table).table
for c, v in enumerate(['1', DATE.replace(' ', ''), VERSION, 'UX Scenario', 'Initial document']): cell(t.cell(1, c), v, 9)
def plain(s, sub, text, lines):
    """A page that does not apply: LG's sample goes, a sentence says why."""
    for h in list(s.shapes):
        if h.shape_type == 13 or h.has_table or (h.has_text_frame and not h.is_placeholder and not h.text_frame.text.strip().startswith(('Detailed', '4.', '*Note', '1. Banner'))): drop(h)
    b = s.shapes.add_textbox(Pt(60), Pt(170), Pt(660), Pt(90)); b.text_frame.word_wrap = True; q = b.text_frame.paragraphs[0]; q.alignment = PP_ALIGN.CENTER; r = q.add_run(); r.text = text; r.font.size = Pt(18); r.font.bold = True; r.font.name = 'Arial'; note(s, 0, lines)
plain(S[4], '', 'Not applicable: the app has no login', ['There is no account, no sign-up, no activation code and no test account. Every function is open to everybody.'])
# pages
def page(s, sec, title, shot, marks, lines):
    for h in list(s.shapes):
        if h.shape_type == 13: drop(h)
        elif h.has_text_frame and not h.is_placeholder and not h.text_frame.text.strip().startswith(('Detailed', '3. Sub Page', '*Note')): drop(h)
    put(next(h for h in s.shapes if h.is_placeholder), [sec]); put(by(s, '3. Sub Page'), [title]); X, Y, W = 15, 78, 550; k = W / 1920; pic = s.shapes.add_picture(os.path.join(shots, shot + '.png'), Pt(X), Pt(Y), Pt(W)); pic.name = title; pic._element.nvPicPr.cNvPr.set('descr', f'Screen of the app: {title}')
    t = next(h for h in s.shapes if h.has_table).table; at = PLACES[shot]
    for r in range(1, 11): cell(t.cell(r, 0), '', 8); cell(t.cell(r, 1), '', 8)
    for n, (key, text) in enumerate(marks, 1):
        cell(t.cell(n, 0), str(n), 9); cell(t.cell(n, 1), text, 8); kk = key
        if key not in at: own = [a for a in at if re.match(r'^o[0-9a-z]{6,}', a)]; kk = next((a for a in own if (key == 'o' and a + 'e' in own) or (key != 'o' and a.endswith(key[1:]) and a[:-1] in own)), None)
        if not kk: raise SystemExit(f'{shot}: no button {key} in {list(at)}')
        x, y, w, h = at[kk]; b = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, Pt(X + x * k - 1), Pt(Y + y * k - 1), Pt(w * k + 2), Pt(h * k + 2)); b.fill.background(); b.line.color.rgb = RED; b.line.width = Pt(1.5); b.shadow.inherit = False; b.name = f'Frame {n}'
        c = s.shapes.add_shape(MSO_SHAPE.OVAL, Pt(X + x * k - 9), Pt(Y + y * k - 9), Pt(15), Pt(15)); c.fill.solid(); c.fill.fore_color.rgb = RED; c.line.fill.background(); c.shadow.inherit = False; c.name = f'Number {n}'; tf = c.text_frame; tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0; tf.word_wrap = False; tf.vertical_anchor = MSO_ANCHOR.MIDDLE; q = tf.paragraphs[0]; q.alignment = PP_ALIGN.CENTER; r = q.add_run(); r.text = str(n); r.font.size = Pt(9); r.font.bold = True; r.font.name = 'Arial'; r.font.color.rgb = RGBColor(255, 255, 255)
    note(s, 0, lines, 10)
page(S[5], *PAGES[0]); page(S[6], *PAGES[1])
for s, pg in zip(S[8:8 + len(PAGES) - 2], PAGES[2:]): page(s, *pg)
# flow
s = S[7]
for h in list(s.shapes):
    if h.shape_type == 13 or (h.has_text_frame and not h.text_frame.text.strip()): drop(h)
def box(x, y, w, text, dark=False):
    b = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Pt(x), Pt(y), Pt(w), Pt(36)); b.fill.solid(); b.fill.fore_color.rgb = RGBColor(0x40, 0x40, 0x40) if dark else RGBColor(0xF2, 0xF2, 0xF2); b.line.color.rgb = RGBColor(0x40, 0x40, 0x40); b.shadow.inherit = False; tf = b.text_frame; tf.word_wrap = True; tf.margin_left = tf.margin_right = Pt(3); tf.margin_top = tf.margin_bottom = 0; tf.vertical_anchor = MSO_ANCHOR.MIDDLE; q = tf.paragraphs[0]; q.alignment = PP_ALIGN.CENTER; r = q.add_run(); r.text = text; r.font.size = Pt(11); r.font.name = 'Arial'; r.font.color.rgb = RGBColor(255, 255, 255) if dark else RGBColor(0, 0, 0); return b
def line(a, b, i, j):
    c = s.shapes.add_connector(2 if i != 3 else 1, 0, 0, 0, 0); c.begin_connect(a, i); c.end_connect(b, j); c.line.color.rgb = RGBColor(0x60, 0x60, 0x60); c.line.width = Pt(1.25); ln = c.line._get_or_add_ln(); e = ln.makeelement('{http://schemas.openxmlformats.org/drawingml/2006/main}tailEnd', {'type': 'triangle'}); ln.append(e)
a = box(20, 200, 120, 'Start page (first time)'); m = box(190, 200, 120, 'Main page', True); pc = box(380, 90, 140, 'Picture'); af = box(380, 163, 140, 'Affirmations'); gz = box(380, 236, 140, 'Gaze (Begin)', True); vo = box(380, 309, 140, 'Volume panel'); my = box(590, 109, 165, 'My own: hear, edit, remove'); ar = box(590, 163, 165, 'Add with the remote'); ph = box(590, 217, 165, 'Add with my phone')
line(a, m, 3, 1)
for b in (pc, af, gz, vo): line(m, b, 3, 1)
for b in (my, ar, ph): line(af, b, 3, 1)
note(s, 0, ['Back always goes one step to the left. On the main page and on the start page it asks the TV to leave the app.', 'The gaze ends by itself after the chosen time, or with Back or Stop, and returns to the main page.'])
n = len(PAGES) - 2; plain(S[8 + n], '', 'Not applicable: the app is free, without any payment', ['No purchase, no subscription and no voucher, neither in the app nor on a website.']); plain(S[9 + n], '', 'Not applicable: the app shows no advertising', ['There is no banner and no video advertising.'])
h = by(S[9 + n], '1. Banner'); drop(h)
h = by(S[10 + n], 'If you have'); put(h, ['1. The app works without internet. Only “Add with my phone” uses it, to reach questionnaire.suprasuta.in.', '2. The quickest complete test: choose 1 min, press Begin, and wait for the end (about 75 seconds).', '3. The films in the app have no sound of their own. Music and voices come from the app and have their own volume.', '4. “Hidden in the music” and “Faint in the picture” are off at first. They play only the sentences that the person ticked. The Affirmations page explains them and says that studies found no effect beyond expectation.', '5. The films turn slowly and do not flash. The start page warns people with epilepsy.', '6. On remotes with coloured keys, red mutes the music and blue mutes the whisper.', '7. Privacy policy: https://questionnaire.suprasuta.in/trataka-privacy.html'], 12)
p.save(os.path.join(out, 'UX scenario.pptx')); subprocess.run(['rm', '-rf', d, work]); print('scenario ready')
# ---------- the checklist. Only what was really tried is marked; what needs a real TV stays empty until somebody has done it there (--tv-done fills it in)
from xml.sax.saxutils import escape
TODO = '>>> TO BE TRIED ON THE TV'
P, NA = 'Pass', 'NA'; A = 'Tested automatically in the browser engines of webOS TV 5.0, 6.0 and 22 and in a current one. '
ONE = {5: (None, ''), 6: (P, 'Start picture 1920x1080, first page and main page; nothing important near the edge.'), 7: (None, ''), 8: (NA, 'No advertising.'), 9: (P, 'Fixed layout in 1920x1080, all pages checked.'), 10: (P, 'English only. Long sentences wrap, long lists scroll.'), 11: (P, A), 12: (P, 'Every frame of all films was compared with the next one: no flicker, no flash.'), 13: (P, 'Films are 16:9 and fill the screen.'), 14: (P, 'Every button of every page, see UX scenario.'), 15: (NA, 'No Back button on the screen; Back on the remote is used.'), 16: (None, 'The button is “Not now” on the first page.'), 17: (P, '25 gazes one after another without a fault, memory stays the same.'), 18: (P, 'Also tried without any network.'), 19: (P, 'Letters, numbers, signs and other scripts.'), 20: (P, 'Kept exactly as typed, backslash included.'), 21: (None, 'The microphone of the keyboard of the TV.'), 22: (P, 'Safety note at the first start: “I understand” goes on, “Not now” or Back leaves the app.'), 23: (NA, 'No account.'), 24: (NA, 'No account.'), 25: (NA, 'No account.'), 26: (NA, 'No search.'), 27: (NA, 'No adult content.'), 28: (NA, 'Free app, no purchase.'), 29: (NA, 'Free app, no purchase.'), 30: (P, 'Arrows, OK and Back reach and use everything. Tried with the key codes of the remote.'), 31: (None, ''), 32: (None, ''), 33: (None, ''), 34: (None, 'Affirmations, group Abundance.'), 35: (P, A), 36: (P, 'Red: mute the music. Blue: mute the whisper.'), 37: (P, A), 38: (NA, 'Not limited to the Magic Remote.'), 39: (NA, 'Not limited to the Magic Remote.'), 40: (None, ''), 41: (P, 'Previous page; on the main page the exit question of the TV (webOS.platformBack).'), 42: (None, ''), 43: (NA, 'For NetCast 4.5 and webOS TV 1.0 only.'), 44: (P, 'Number, channel and media keys change nothing. Stop ends the gaze.'), 45: (NA, 'One language: English.'), 46: (None, 'Music, whisper and hidden sentences have their own volume and Mute.'), 47: (P, 'All films are inside the app, nothing is streamed.'), 48: (NA, 'Always full screen.'), 49: (NA, 'No playback control: a gaze is started and stopped.'), 50: (P, 'Repeated 25 times.'), 51: (NA, 'No streaming.'), 52: (NA, 'No subtitles.'), 53: (NA, 'No resume.'), 54: (P, 'FHD and UHD.'), 55: (P, 'HEVC Main10 in UHD, H.264 High in FHD, without sound tracks.'), 56: (NA, 'No DRM.'), 57: (P, 'Tried by deleting all data of the app: it starts like new.')}
LABEL = {5: 'Start the app from the list of apps.', 7: 'Switch the TV off and on, start the app, run a 1 min gaze. Then leave and start it again.', 16: '“Not now” must leave the app.', 21: 'Affirmations, Add with the remote: speak a sentence.', 31: 'Use every page with the Magic Remote.', 32: 'The pointer follows the hand.', 33: 'Point at a button and press OK.', 34: 'Turn the wheel in the long list.', 40: 'Press Home during a gaze: the home bar appears. Go back into the app.', 42: 'Press EXIT, or hold Back: the app closes.', 46: 'Music and whisper without noise; volume and Mute work.'}
done = '--tv-done' in sys.argv; z = zipfile.ZipFile(os.path.join(forms, 'self_evaluation_checklist_5.0.xlsx')); target = os.path.join(out, 'Self checklist.xlsx')
def setc(x, ref, v):
    m = re.search(rf'<c r="{ref}"( s="\d+")?\s*/>', x)
    if not m: raise SystemExit(f'{ref} is not empty')
    return x[:m.start()] + f'<c r="{ref}"{m.group(1) or ""} t="inlineStr"><is><t xml:space="preserve">{escape(v)}</t></is></c>' + x[m.end():] if v else x
one = z.read('xl/worksheets/sheet1.xml').decode(); two = z.read('xl/worksheets/sheet2.xml').decode()
for r, (v, c) in ONE.items():
    if v is None: v, c = (P, f'Tried on an LG 75QNED85BXA. {c}'.strip()) if done else ('', f'{TODO}: {LABEL[r]} {c}'.strip())
    one = setc(setc(one, f'N{r}', v), f'O{r}', c)
for r in range(4, 55):
    v, c = P, ''
    if r == 6: c = 'Own pictures, music, texts and voices made for this app. Open fonts and voices, licences inside the app.'
    if r == 8: v, c = (P, 'No other app of this name found in LG Apps.') if done else ('', f'{TODO}: search for “Trataka” in the app store of the TV. No other app may have the name Trataka Yoga.')
    if r == 18: c = 'Title, description and app in English, global, no Geo-Block.'
    two = setc(setc(two, f'G{r}', v), f'H{r}', c)
with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as o:
    for i in z.infolist(): o.writestr(i, one if i.filename == 'xl/worksheets/sheet1.xml' else two if i.filename == 'xl/worksheets/sheet2.xml' else z.read(i.filename))
print('checklist ready', '' if done else '(points for the TV are open)')
