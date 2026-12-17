"""Build the local, untracked desktop character pack from an extracted folder."""
from pathlib import Path
import collections, json, shutil, subprocess, math, re, sys, array

root = Path(__file__).resolve().parents[1]
public = root/'07_Desktop_App/public'
out = public/'character'
out.mkdir(exist_ok=True)
sounds = public/'voices'
sounds.mkdir(exist_ok=True)
models, voices = [], []
src = Path(sys.argv[1]).expanduser()

def model(key, title, file, bg=None):
    row = dict(id=key,nameCn=title,file=file)
    if bg: row['background']=bg
    models.append(row)

def sound(path, jp, cn, group, expr, tags, ident=None, label=''):
    path=Path(path)
    pcm=array.array('h',subprocess.check_output(['ffmpeg','-v','error','-xerror','-i',str(path),'-ac','1','-ar','12000','-f','s16le','-']))
    if not pcm: raise ValueError(path)
    rms=[math.sqrt(sum(x*x for x in pcm[i:i+400])/400)/32768 for i in range(0,len(pcm),400)]
    shutil.copyfile(path,sounds/path.name)
    voices.append(dict(id=ident or path.stem,category=group,expression=expr,speaker='rin',language='Japanese',source='recording',sourceTag=label or group,situations=tags.split(),text=jp,subtitle=jp,subtitleCn=cn,file=path.name,duration=round(len(pcm)/12000,3),rms_30fps=[round(v,5) for v in rms]))

def write():
    assert len(set(v['id'] for v in voices))==len(voices)
    (out/'index.json').write_text(json.dumps(models,ensure_ascii=False,indent=2))
    (sounds/'voices_manifest.json').write_text(json.dumps(dict(count=len(voices),voices=voices),ensure_ascii=False))
    print(len(models),'models,',len(voices),'voices,',round(sum(v['duration'] for v in voices),1),'seconds')

for i in [1,2]:
    folder=next((src/'art').glob('40010903*'))/f'spine_{i}'
    atlas=(folder/f'{i}.atlas.txt').read_text()
    texture=atlas.splitlines()[0].strip()
    if Path(texture).name!=texture: raise ValueError(texture)
    shutil.copyfile(folder/'texture_0.png',out/texture)
    shutil.copyfile(folder/f'{i}.skel.txt',out/f'{i}.skel')
    (out/f'{i}.atlas').write_text(atlas)
model('builtin-rin','命运之夜 · 透明','2.skel')
model('builtin-stage','命运之夜 · 场景','2.skel','1.skel')
for i,label in enumerate(['远坂凛 · 初始','契约','命运之夜 · 立绘'],1):
    img=next((src/'art').glob(f'4001090{i}*'))/'full.png'
    shutil.copyfile(img,out/f'outfit{i}.png')
    model('builtin-outfit'+str(i),label,f'outfit{i}.png')
extra=Path(__file__).with_name('spot.txt')
lines=extra.read_text().splitlines() if extra.exists() else []
spot_expr='Surprised Smile Annoyed Sleepy Happy Smile Smile Neutral Tired Laugh Angry Thinking Curious Confused'.split()
events={'lobby_room_in':'evt_startup','lobby_room_ready':'evt_agent_working','lobby_normal2':'evt_poke_head','lobby_manjiban':'evt_poke_spam','jtm_fhf_rin_241':'evt_agent_done','jtm_fhf_rin_240':'evt_agent_error','jtm_fhf_rin_233':'evt_skin_change','jtm_fhf_rin_232':'evt_wake_up'}
for row in json.loads((src/'voice_manifest.json').read_text()):
    f=src/row['file']
    if not f.resolve().is_relative_to(src.resolve()): raise ValueError(f)
    jp,cn=[re.sub(r'\[\d+\]','',row[k]) for k in ('words_jp','words_chs')]
    tag='gaming'
    if row['type'].startswith('spot_'):
        idx=int(f.stem.split('_')[-1])-232
        if lines:jp,cn=lines[idx].split('|')
        expr=spot_expr[idx]
        group='短句'
        tag=['curious','praise','scold','greeting','greeting','greeting','late_night','idle','tired','praise','scold','coding','error','curious'][idx]
    elif f.stem.startswith('lobby_'):
        group='日常'
        expr,tag={'lobby_normalmax1':('Focused','tired late_night'),'lobby_normal2':('Embarrassed','shy'),'lobby_normal3':('Angry','scold'),'lobby_normal4':('Thinking','science'),'lobby_normal5':('Determined','gaming'),'lobby_room_in':('Smile','greeting'),'lobby_room_ready':('Focused','coding'),'lobby_manjiban':('Tsundere','shy'),'lobby_normalmax2':('Curious','curious')}.get(f.stem,('Smile','idle'))
    else: group='对局';expr='Determined'
    sound(f,jp,cn or row['name_chs'],group,expr,tag,events.get(f.stem),row['name_chs'])
assert len(voices)==149
write()
