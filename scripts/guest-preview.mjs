import { readFile, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = (name, encoding) => readFile(path.join(root, name), encoding)
const data = async (name, type) => 'data:' + type + ';base64,' + (await read(name)).toString('base64')
const photos = {
  front: await data('public/guide/front.webp', 'image/webp'),
  wave: await data('public/guide/wave.webp', 'image/webp')
}
const mark = await data('public/mark.png', 'image/png')
const css = await read('src/style.css', 'utf8')
const capture = (await read('src/portrait.js', 'utf8'))
  .replaceAll('export ', '')
  .replace('"/guide/" + pose + ".webp"', 'photos[pose]')
if (!capture.includes('img.src = photos[pose]')) throw Error('Update the guest preview image mapping.')

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#171b1b"><title>CloneOS · Portrait studio</title><style>${css}
@media(max-width:740px){.stage-col{height:41svh;min-height:205px}.row{gap:6px}.actions{gap:6px}aside{padding:18px 23px}.panel p{margin-bottom:13px}}
</style></head><body>
<header><div class="brand"><img src="${mark}" alt=""><span>Clone<em>OS</em></span></div><div class="tools"><button id="sound" aria-pressed="false">Sound off</button></div></header>
<main><section class="stage-col" aria-label="Avatar stage"><img class="stage-image" alt="Blue-haired Phoenix guide"><img class="stage-review" alt="Your captured portrait" hidden><div class="stage-reticle"></div><span class="stage-label">Phoenix guide</span><span class="stage-foot">CloneX #1651</span></section>
<aside><div class="panel"><div class="kicker">Portrait studio</div><h1>Welcome to Clone OS.</h1><p id="line">Take a portrait with the Phoenix guide.</p>
<div id="poses" class="row"><button id="front" aria-pressed="true">Straight on</button><button id="wave" aria-pressed="false">Give me a wave</button></div>
<div class="actions"><button class="action primary" id="capture">Take the shot</button><button class="action primary" id="save" hidden>Save portrait</button><button class="action" id="retake" hidden>Retake</button></div>
<p class="status" role="status" aria-live="polite"></p></div></aside></main>
<footer><span>Guest session</span><a href="https://github.com/clonexcreators/CloneOS-Desktop">CloneOS on GitHub</a></footer>
<script>
const photos=${JSON.stringify(photos)};
${capture}
const q=s=>document.querySelector(s);
let pose='front',proof='',talk=false;
function say(line){if(talk&&window.speechSynthesis){speechSynthesis.cancel();speechSynthesis.speak(new SpeechSynthesisUtterance(line))}}
function select(id){pose=id;q('.stage-image').src=photos[id];for(const p of ['front','wave'])q('#'+p).setAttribute('aria-pressed',String(p===id))}
function review(on){
 q('.stage-image').hidden=on;q('.stage-review').hidden=!on;q('#poses').hidden=on;q('#capture').hidden=on;q('#save').hidden=!on;q('#retake').hidden=!on;
 q('h1').textContent=on?'Your portrait.':'Welcome to Clone OS.';
 q('#line').textContent=on?'Keep this frame or try the other pose.':'Take a portrait with the Phoenix guide.';
 q('.stage-label').textContent=on?'Portrait proof':'Phoenix guide';q('.status').textContent='';
}
for(const id of ['front','wave'])q('#'+id).onclick=()=>{select(id);say(id==='front'?'Straight on.':'Give me a wave.')};
q('#sound').onclick=()=>{talk=!talk;q('#sound').setAttribute('aria-pressed',String(talk));q('#sound').textContent=talk?'Sound on':'Sound off';if(talk)say('Welcome to Clone OS.');else window.speechSynthesis?.cancel()};
q('#capture').onclick=async()=>{q('#capture').disabled=true;try{proof=await guidePortrait(pose);q('.stage-review').src=proof;review(true);say('Your portrait is ready.');q('#save').focus()}catch{q('.status').textContent='The portrait could not be captured. Please try again.'}finally{q('#capture').disabled=false}};
q('#retake').onclick=()=>{review(false);q('#'+pose).focus()};
q('#save').onclick=()=>{const a=document.createElement('a');a.href=proof;a.download='CloneOS-1651-'+pose+'.png';a.click();q('.status').textContent='Your PNG is ready.'};select('front');
</script></body></html>`
const folder = path.join(root, 'release')
await mkdir(folder, { recursive:true })
await writeFile(path.join(folder, 'CloneOS-Portrait-Studio.html'), page)
