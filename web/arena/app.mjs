import { createMatch, step, STYLES } from "./combat.mjs";
import { createView } from "./view.mjs";
import { keysFor, keyList, controls } from "./controls.mjs";
import { unlock, effect } from "./sound.mjs";

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const modes = {cpu:"人机对战", versus:"本地双人", arcade:"擂台挑战", training:"自由练习"};
const notes = {
    cpu:"三局两胜，率先拿下两局获胜。每局限时 90 秒。",
    versus:"两位玩家共用一台设备和键盘。P1 使用左侧按键，P2 使用方向键和右侧按键。",
    arcade:"连续迎战另外四名斗士。难度从入门升至高手，每场三局两胜。落败后挑战结束。",
    training:"对手静止并自动回血。不限时，奥义能量无限。可从暂停菜单重置练习。",
};
const difficulties = ["入门","标准","高手"];
const settingsKey = "jojosoul.arena.v1";
const settings = {mode:"cpu",styles:[0,1],difficulty:1,audio:true,best:0};
try {
    const s = JSON.parse(localStorage.getItem(settingsKey));
    if (s && Object.hasOwn(modes,s.mode)) settings.mode=s.mode;
    if (Number.isInteger(s?.difficulty) && difficulties[s.difficulty]) settings.difficulty=s.difficulty;
    if (Array.isArray(s?.styles) && s.styles.length===2 && s.styles.every(i=>Number.isInteger(i) && STYLES[i])) settings.styles=s.styles;
    if (typeof s?.audio === "boolean") settings.audio=s.audio;
    if (Number.isInteger(s?.best) && s.best>=0 && s.best<=4) settings.best=s.best;
} catch { /* Storage is optional in private windows. */ }
function save() {
    try { localStorage.setItem(settingsKey,JSON.stringify(settings)); } catch { /* Session only. */ }
}
const sound = id => { if(settings.audio) effect(id); };
const panel = $("#panel");
const command = controls(()=> !panel.open && state==="fight");
const hud = $$(".fighter");
const powers = $$("#powers section");
const combos = $$("#combos div");
const special = $('[data-input="special"]');
const ultimate = $('[data-input="ultimate"]');
const pause = $('[data-act="pause"]');
const announcer = $("#announcement");
let game, view, state, menu="", focusSide=0, preview, route=0, endTime=0, announced=0;
let last=0, messages=["",""], expiry=[0,0];

function setState(next) {
    state=next;
    document.body.dataset.state=state;
}
function opponent() {
    const i=settings.styles[0];
    return settings.mode==="arcade" ? (i+route+1)%STYLES.length : settings.styles[1];
}
function playerTag(i) {
    return i===0 ? "P1" : settings.mode==="versus" ? "P2" : settings.mode==="training" ? "训练" : "CPU";
}
function setText(el,value) {
    if(el.textContent!==String(value)) el.textContent=value;
}
function buildHUD() {
    $("#mode").textContent=modes[settings.mode];
    document.body.dataset.mode=settings.mode;
    for(const f of game.fighters) {
        const i=f.player, style=STYLES[f.style];
        hud[i].innerHTML=`
            <button data-act="select" data-id="${i}" class="face" aria-label="选择${i?"对手":"斗士"} ${style.name}">
                <i class="portrait" data-style="${f.style}"></i>
            </button>
            <div class="vitals">
                <div class="identity"><b>${style.name}</b><span class="tag">${playerTag(i)}</span></div>
                <div class="health" role="meter" aria-label="${style.name} 生命" aria-valuemin="0" aria-valuemax="100"><em class="hp"></em><i></i></div>
                <div class="pips"><div class="guard" title="格挡值"><i></i></div><div><span></span><span></span></div></div>
            </div>`;
        powers[i].innerHTML=`
            <span class="seal"><svg><use href="#${f.style===1?"flame":"charge"}"/></svg></span>
            <div class="charge"><label><strong></strong><b></b></label><div class="energy"><i></i></div></div>`;
    }
    command.configure(settings.mode);
}
function updateHUD() {
    const training=game.mode==="training";
    setText($("#time"),training?"∞":String(Math.ceil(game.time)).padStart(2,"0"));
    setText($("#round"),training?"TRAINING":"ROUND "+game.round);
    pause.disabled=game.phase==="over";
    game.fighters.forEach((f,i)=>{
        const life=hud[i].querySelector(".health");
        life.style.setProperty("--amount",f.hp/100);
        life.setAttribute("aria-valuenow",f.hp);
        life.classList.toggle("danger",f.hp<=23);
        const guard=hud[i].querySelector(".guard");
        guard.style.setProperty("--amount",f.guard/100);
        hud[i].querySelectorAll(".pips span").forEach((gem,j)=>gem.classList.toggle("on",game.wins[i]>j));
        const full=f.energy>=100;
        const name=STYLES[f.style];
        powers[i].classList.toggle("full",full);
        powers[i].querySelector(".energy").style.setProperty("--amount",f.energy/100);
        setText(powers[i].querySelector("b"),Math.floor(f.energy)+"%");
        setText(powers[i].querySelector("strong"),full ? name.ultimate : "奥义");
        const cd=f.specialCD;
        const msg=messages[i] || (f.combo>=2 ? '<b>'+f.combo+'</b>连击' : "");
        if(combos[i].innerHTML!==msg) combos[i].innerHTML=msg;
        const tag=hud[i].querySelector(".tag");
        setText(tag,cd>0 ? cd.toFixed(1)+"s" : playerTag(i));
        if(i===0) {
            setText(special,cd>0?cd.toFixed(1):"技能");
            special.classList.toggle("cooling",cd>0);
            ultimate.classList.toggle("charged",full);
        }
    });
}
function announce(big,small="",duration=.72) {
    announced=duration;
    announcer.innerHTML=big+(small?"<small>"+small+"</small>":"");
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        announcer.animate([{scale:.6,opacity:.1},{scale:1.12,opacity:1,offset:.56},{scale:1}],{duration:190});
    }
}
function closePanel() {
    if (panel.open) panel.close();
    menu="";
    command.release();
    last=performance.now();
}
function reset() {
    setState("ready");
    closePanel();
    const arcade=settings.mode==="arcade";
    game=createMatch({
        styles:[settings.styles[0],opponent()],
        mode:arcade?"cpu":settings.mode,
        difficulty:arcade?[0,1,1,2][route]:settings.difficulty,
        seed:Math.floor(Math.random()*2**32),
    });
    endTime=announced=0;
    announcer.textContent="";
    messages=["",""];
    buildHUD();
    view.reset(game);
    updateHUD();
}
function begin() {
    if (settings.audio) unlock();
    setState("fight");
    for (const b of $$(".face")) b.disabled=true;
    const hint=settings.mode==="arcade"?"擂台挑战 · 第 "+(route+1)+" 战":game.mode==="training"?"练习模式":"ROUND 1";
    announce("开战",hint,.62);
    sound("round");
    last=performance.now();
}
function restart(newRoute=0, play=false) {
    route=newRoute;
    reset();
    if(play) begin();
}
function event(e) {
    view.event(e,game);
    sound(e.type);
    if(e.type==="end") {
        messages=["",""];
        const winner=game.winner;
        const result=winner<0?"平局":STYLES[game.styles[winner]].name+" 胜";
        announce(game.time===0?"TIME UP":"K.O.", result,1.72);
    } else if(e.type==="round") {
        messages=["",""];
        announce("开战","ROUND "+game.round);
        command.release();
    } else if(["ultimate","parry","break","special"].includes(e.type)) {
        const i=e.player;
        const name=STYLES[game.styles[i]];
        messages[i]=({parry:"弹反",break:"破防",ultimate:name.ultimate,special:name.special})[e.type];
        expiry[i]=e.type==="ultimate"?1:.51;
    }
}
function updateAudio() {
    const button=$('[data-act="audio"]');
    button.querySelector("use").setAttribute("href",settings.audio?"#speaker":"#mute");
    button.setAttribute("aria-pressed",String(settings.audio));
    button.title=settings.audio?"关闭音效":"打开音效";
}
function button(act,text,id="",active=false,cls="choice") {
    return `<button class="${cls}" data-act="${act}" data-id="${id}" aria-pressed="${active}">${text}</button>`;
}
function show(id,title,body) {
    menu=id;
    command.release();
    $("#title").textContent=title;
    $("#content").innerHTML=body;
    $("#rpg").hidden=!["pause","mode","guide","pauseGuide"].includes(id);
    $('[data-act="close"]').hidden=id==="result";
    if(!panel.open) panel.showModal();
}
function chooseMode() {
    const {mode,difficulty}=preview;
    show("mode","对战模式",`
        <div class="choices">${Object.entries(modes).map(([key,label])=>button("pickMode",label,key,mode===key)).join("")}</div>
        <p>${notes[mode]}</p>
        ${mode==="cpu" ? '<h2>电脑难度</h2><div class="choices">'+difficulties.map((name,i)=>button("difficulty",name,i,difficulty===i)).join("")+'</div>':""}
        ${mode==="arcade" ? "<p>最佳战绩　"+settings.best+" / 4</p>":""}
        ${mode==="versus"?guideKeys(mode):""}
        <div class="dialogActions">${button("apply","确认","","","gold")}</div>`);
}
function describe(style) {
    const s=STYLES[style];
    return `<div class="move" data-style="${style}"><h2>${s.name} · ${s.element}</h2><p><b>${s.special}</b>${s.description}</p><p><b>${s.ultimate}</b>${s.finisher}</p></div>`;
}
function chooseFighter() {
    const index=preview.styles[focusSide];
    const tabs=preview.mode==="arcade"?"":'<div class="choices">'+preview.styles.map((id,i)=>
        button("side",playerTag(i)+"　"+STYLES[id].name,i,focusSide===i)).join("")+'</div>';
    show("select","选择斗士",tabs+`
        <div id="roster">${STYLES.map((s,i)=>`
            <button data-act="pick" data-id="${i}" data-style="${i}" aria-pressed="${index===i}">
                <i class="portrait"></i><span>${s.name}</span>
            </button>`).join("")}</div>
        ${describe(index)}
        <div class="dialogActions">${button("apply","确认出战","","","gold")}</div>`);
}
function guideKeys(mode) {
    return keysFor(mode).map((row,i)=>'<div class="instructions"><b>P'+(i+1)+'</b>'+keyList(row)+'</div>').join("");
}
function guide() {
    show(menu==="pause"?"pauseGuide":"guide","操作指南",guideKeys(settings.mode)+`
        <p>每局 90 秒，先赢两局获胜。左右移动改变间距，上下移动绕到侧面。角色会自动转向。按 Esc 暂停。</p>
        <p>按住轻击打出三连，前两击命中后可接重击、技能或奥义。技能冷却 3.5 秒。攻击和受击都会积攒奥义，满 100% 即可释放。</p>
        <p>格挡消耗血条下的防御值。命中前 0.1 秒内起手格挡可弹反近战。闪避起步能躲开攻击，冷却 0.6 秒。</p>
        <div class="moveList">${game.styles.map(describe).join("")}</div>
        <div class="dialogActions">${button("close","返回","","","gold")}</div>`);
}
function pauseGame() {
    if(panel.open || state!=="fight" || game.phase==="over") return;
    show("pause","对战暂停",`<p>${modes[settings.mode]} · ${STYLES[game.styles[0]].name}　${game.wins[0]} ∶ ${game.wins[1]}　${STYLES[game.styles[1]].name}</p>
        <div class="choices">${button("guide","操作指南")}
        ${settings.mode!=="arcade"?button("retry","重新开始"):""}${button("home","返回擂台")}</div>
        <div class="dialogActions">${button("close","继续对战","","","gold")}</div>`);
}
function result() {
    setState("result");
    const arcade=settings.mode==="arcade", won=game.winner===0, next=arcade && won && route<3;
    if(arcade && won) {
        settings.best=Math.max(settings.best,route+1);
        save();
    }
    const title=arcade&&won&&!next?"擂台制霸":STYLES[game.styles[game.winner]].name+" 获胜";
    const score=game.styles.map((style,i)=>STYLES[style].name+"　"+game.wins[i]).join("　/　");
    show("result",title,`<p>${score}</p>
        ${arcade?"<p>擂台挑战　"+(route+Number(won))+" / 4"+(next?"　下一个对手 · "+STYLES[(opponent()+1)%5].name:"")+"</p>":""}
        <div class="dialogActions">${button("home","返回擂台","","","alt")}
            ${next?button("next","下一战","","","gold"):button("retry","再来一场","","","gold")}</div>`);
}
function action(name,id) {
    if(settings.audio) unlock();
    if(name!=="start" && name!=="audio") sound("ui");
    switch(name) {
        case "start": if(state==="ready") begin(); break;
        case "close":
            if(menu==="result") restart();
            else if(menu==="pauseGuide") {
                closePanel();
                pauseGame();
            }
            else closePanel();
            break;
        case "home": restart(); break;
        case "next": restart(route+1,true); break;
        case "retry": restart(0,true); break;
        case "pause": pauseGame(); break;
        case "mode":
            preview={...settings,styles:[...settings.styles]};
            chooseMode(); break;
        case "pickMode": preview.mode=id; chooseMode(); break;
        case "difficulty": preview.difficulty=Number(id); chooseMode(); break;
        case "select":
            if(state!=="ready") return;
            preview={...settings,styles:[...settings.styles]};
            focusSide=settings.mode==="arcade"?0:Number(id||0);
            chooseFighter(); break;
        case "side": focusSide=Number(id); chooseFighter(); break;
        case "pick": preview.styles[focusSide]=Number(id); chooseFighter(); break;
        case "apply":
            Object.assign(settings,preview);
            save(); restart(); break;
        case "guide": guide(); break;
        case "audio":
            settings.audio=!settings.audio;
            if(settings.audio) { unlock(); sound("ui"); }
            updateAudio(); save(); break;
        case "screen":
            if(document.fullscreenElement) document.exitFullscreen().catch(()=>{});
            else document.documentElement.requestFullscreen().catch(()=>{});
            break;
    }
}
function frame(now) {
    const dt=Math.max(0,Math.min(.1,(now-last)/1000));
    last=now;
    if(!panel.open && !document.hidden) {
        if(state==="fight") {
            for(let i=0;i<2;i++) if((expiry[i]-=dt)<=0) messages[i]="";
            if(announced>0 && (announced-=dt)<=0) announcer.textContent="";
            step(game,command.read(),dt);
            for(const e of game.events) event(e);
            updateHUD();
            if(game.phase==="over" && (endTime+=dt)>1.88) result();
        }
        view.render(game,dt);
    }
    requestAnimationFrame(frame);
}
function init() {
    try {
        view=createView($("#scene"),$("#sky"));
        reset();
    } catch(error) {
        $("#status").textContent="3D 擂台无法载入。请开启浏览器硬件加速并使用支持 WebGL 的浏览器。";
        console.error(error);
        return;
    }
    $("#fallback").hidden=true;
    updateAudio();
    $('[data-act="screen"]').hidden=!document.fullscreenEnabled;
    document.addEventListener("fullscreenchange",()=>{
        $('[data-act="screen"] use').setAttribute("href",document.fullscreenElement?"#contract":"#expand");
    });
    document.addEventListener("click",e=>{
        const target=e.target.closest("[data-act]");
        if(target) action(target.dataset.act,target.dataset.id);
    });
    panel.addEventListener("cancel",e=>{e.preventDefault();action("close");});
    panel.addEventListener("click",e=>{ if(e.target===panel && menu!=="result") action("close"); });
    window.addEventListener("keydown",e=>{
        if(e.ctrlKey||e.metaKey||e.altKey||panel.open) return;
        if(e.code==="Escape"||e.code==="KeyP") {
            e.preventDefault();
            if(!e.repeat) pauseGame();
            return;
        }
        if(e.code==="Enter" && e.target.closest("button") && e.target.matches(":focus-visible") &&
            (state==="ready" || game.mode!=="versus")) return;
        if(state==="ready" && e.code==="Enter") {
            e.preventDefault(); begin();
        } else if(command.down(e.code)) {
            e.preventDefault();
            if(state==="ready") begin();
        }
    });
    window.addEventListener("blur",()=>{command.release();pauseGame();});
    document.addEventListener("visibilitychange",()=>{if(document.hidden) pauseGame();});
    requestAnimationFrame(frame);
}
init();
