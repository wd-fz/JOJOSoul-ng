import {
    MODES, SHOP, ACHIEVEMENTS, FINAL, TURN_LIMIT, MAX_LEVEL, OXYGEN_SITES,
    newGame, act, validSave, travel, endless, locked, loot, encounter,
    offer, buy, learn, equip, needed,
} from "./game.mjs";
import { FOES, ELEMENTS, SKILLS, RELICS, skillText, intent, preview, statuses, skillLock } from "./combat.mjs";

const $ = (selector) => document.querySelector(selector);
const icon = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const dialog = $("dialog");
const saveKey = "jojosoul.expedition.v2";
const soundKey = "jojosoul.sfx";
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let sound = true;
let saveAvailable = true;
let toastTimer;
let state = restore();

function restore() {
    try {
        sound = localStorage.getItem(soundKey) !== "off";
        const raw = localStorage.getItem(saveKey);
        if (raw) {
            const data = JSON.parse(raw);
            if (validSave(data)) return data;
            toast("进度数据异常，已开始新远征");
        }
    } catch (error) {
        if (error instanceof SyntaxError) toast("进度无法读取，已开始新远征");
        else saveAvailable = false;
    }
    return newGame();
}

function save() {
    try {
        localStorage.setItem(saveKey, JSON.stringify(state));
        saveAvailable = true;
    } catch {
        if (saveAvailable) toast("浏览器无法保存进度");
        saveAvailable = false;
    }
}

// Keep tabs on the same expedition. A sound preference must never write a run.
window.addEventListener("storage", (event) => {
    if (event.key === soundKey) {
        sound = event.newValue !== "off";
        updateSound();
    } else if (event.key === saveKey && event.newValue) {
        state = restore();
        dialog.close();
        render();
    }
});

function toast(message) {
    clearTimeout(toastTimer);
    const note = $("#toast");
    note.textContent = message;
    note.hidden = false;
    toastTimer = setTimeout(() => note.hidden = true, 1800);
}

// Short synthesized cues keep the offline build independent of media codecs.
let audio;
function chime(...notes) {
    if (!sound || !window.AudioContext) return;
    try {
        audio ??= new AudioContext();
        if (audio.state === "suspended") audio.resume();
        notes.forEach((frequency, i) => {
            const oscillator = audio.createOscillator();
            const volume = audio.createGain();
            const t = audio.currentTime + i * .07;
            oscillator.type = "triangle";
            oscillator.frequency.value = frequency;
            volume.gain.setValueAtTime(.001, t);
            volume.gain.exponentialRampToValueAtTime(.15, t + .01);
            volume.gain.exponentialRampToValueAtTime(.001, t + .23);
            oscillator.connect(volume).connect(audio.destination);
            oscillator.start(t);
            oscillator.stop(t + .24);
        });
    } catch {
        sound = false;
        updateSound();
    }
}

function updateSound() {
    const toggle = $('[data-action="sound"]');
    toggle.innerHTML = icon(sound ? "sound" : "mute");
    toggle.setAttribute("aria-pressed", sound);
    toggle.title = sound ? "关闭音效" : "开启音效";
}

const keys = "QWERT";
const emblem = id => `<i class="emblem" aria-hidden="true" style="--x:${id % 5 * 25}%;--y:${Math.floor(id / 5) * 50}%"></i>`;
const coins = () => MODES[state.mode].free ? "∞" : state.gold;

function stats(side, name, target) {
    const node = $("#" + side);
    node.innerHTML = `<div class="stats-line">${icon("heart")}<span></span>
        <b>${target.hp}<small> / ${target.maxHp}</small></b></div>
        <div class="track"><i style="width:${100 * target.hp / target.maxHp}%"></i></div>`;
    node.querySelector("span").textContent = name;
}

// 预览实际扣血和回复量，不能超过当前生命或已损失的生命。
function forecast(id) {
    const { hero, battle: b } = state;
    const hit = preview(b, hero, id);
    const amount = hit.damage < 0 ? Math.min(-hit.damage, b.maxHp - b.hp) : Math.min(hit.damage, b.hp);
    return { ...hit, amount };
}

function elementButton(name, id) {
    const { hero, battle: b } = state;
    const { damage, multiplier, hint, amount } = forecast(id);
    const counter = intent(b, hero).counter === id;
    const absorbs = damage < 0;
    const penalty = b.lastElement === id && !absorbs;
    const repeat = hero.relic === 6 ? "75%" : "减半";
    const text = absorbs ? "吸收" : counter ? "打断" : penalty ? repeat : "×" + multiplier;
    const info = absorbs ? `敌人回复 ${amount} 点生命` : `预计造成 ${amount} 点伤害`;
    const title = `${name} ×${multiplier} · ${info}${hint ? " · " + hint : ""}`;
    return `<button data-action="attack" data-id="${id}" aria-label="${title}" title="${title}"
        class="element ${counter ? "counter" : absorbs || penalty ? "weak" : ""}">
        ${emblem(id)}<kbd>${id + 1}</kbd>
        <span>${name} <b>${text}</b></span>
    </button>`;
}

function skillButton(skill, id) {
    const { hero, battle: b } = state;
    const rank = hero.skills[id];
    const reason = skillLock(b, hero, id);
    const label = b.cooldowns[id] ? `冷却 ${b.cooldowns[id]}` :
        rank && b.skillUsed ? "已施法" : reason || keys[id] + " · Lv." + rank;
    const description = rank ? skillText(id, rank) : "点此学习";
    return `<button class="skill ${reason ? "inactive" : ""}" data-id="${id}" data-action="cast"
        title="${skill.name} · ${description}${reason && rank ? " · " + reason : ""}">
        ${emblem(5 + id)}<span>${skill.name}<small>${label}</small></span>
    </button>`;
}

function render() {
    const { hero, battle: b, wave, level, mode, points } = state;
    const foe = FOES[b.stage];
    $(".arena").dataset.stage = b.stage;
    $("#area").textContent = wave ? `无尽 · 第 ${wave} 波` : foe.area;
    $("#gold").textContent = coins();
    $("#level").textContent = "Lv." + level;
    $("#xp").textContent = level === MAX_LEVEL ? "MAX" : `${state.exp} / ${needed(level)} EXP`;
    $(".xpbar i").style.width = (level === MAX_LEVEL ? 100 : state.exp / needed(level) * 100) + "%";
    $("#points").hidden = !points;
    $("#points").textContent = "+" + points;
    const timed = !wave && b.stage === FINAL;
    $("#turn").innerHTML = timed ? `<b>${Math.min(b.turn, TURN_LIMIT)}/${TURN_LIMIT}</b> 回合` : `第 <b>${b.turn}</b> 回合`;
    stats("hero", state.name, hero);
    stats("foe", foe.name, b);
    const move = intent(b, hero);
    $("#intent").innerHTML = `${move.label}${icon("sword")}<b>${move.damage}</b>`;
    $("#intent").classList.toggle("charging", move.counter !== null);
    $("#intent").ariaLabel = `${move.label}，攻击 ${move.damage}，${move.desc}，查看详情`;
    const hints = statuses(b);
    if (move.desc !== "普通攻击" && !b.slow) hints.unshift(move.desc);
    if (hero.relic !== null) hints.push(RELICS[hero.relic].name);
    if (hints.length === 0) hints.push("每回合可先用一次技能，再选元素攻击");
    $("#readout").textContent = hints.join(" · ");
    $("#readout").classList.toggle("alert", move.counter !== null);
    $("#elements").innerHTML = ELEMENTS.map(elementButton).join("");
    $("#skills").innerHTML = SKILLS.map(skillButton).join("");
    $('[data-action="potion"]').innerHTML = `${emblem(13)} × ${state.potions}`;
    $('[data-action="oxygen"]').innerHTML = `${emblem(14)} × ${state.oxygen}`;
    $('[data-action="potion"]').title = state.potionUsed ? "本场已使用" : "恢复 40% 生命";
    $('[data-action="oxygen"]').title = "纯氧 · 查看收集进度";
    $(".profile").title = `${MODES[mode].name}模式 · 攻击 ${hero.atk}　防御 ${hero.def}`;
    if (state.result) showResult();
}

function commit() {
    save();
    render();
    $("#announce").textContent = `${state.log.at(-1)}。生命 ${state.hero.hp}，敌方生命 ${state.battle.hp}`;
}

function execute(action, id) {
    const { hero, battle: b } = state;
    if (action === "cast" && !hero.skills[id]) return skills(id);
    const old = { hp: hero.hp, enemy: b.hp, counter: intent(b, hero).counter };
    $("#toast").hidden = true;
    if (!act(state, action, id)) {
        if (action === "cast") toast(skillLock(b, hero, id));
        if (action === "potion") toast(state.potionUsed ? "本场已使用药水" :
            !state.potions ? "药水不足，可前往商店补充" : "生命已满");
        return;
    }
    commit();
    if (state.phase === "victory") chime(392, 494, 587, 784);
    else if (state.phase === "defeat") chime(294, 220, 147);
    else effects(old, action, id);
}

function popup(side, text, color) {
    const node = document.createElement("span");
    node.className = "float";
    node.ariaHidden = "true";
    node.style.color = color;
    node.textContent = text;
    $(side).append(node);
    const lifetime = node.animate([
        { translate: "0 0", opacity: 1 }, { translate: "0 -40px", opacity: 1, offset: .65 },
        { translate: "0 -55px", opacity: 0 },
    ], { duration: 780, easing: "ease-out" });
    lifetime.onfinish = () => node.remove();
}

function cast(id) {
    const colors = ["#ff8045", "#67beff", "#cb7aff", "#7cf38a", "#ffdc6d",
        "#ff4e24", "#73dbff", "#bc87ff", "#80ffef"];
    const self = [1, 3, 8].includes(id);
    const target = self ? $(".hero") : $(".foe");
    const flash = document.createElement("i");
    flash.ariaHidden = "true";
    flash.className = "spell";
    flash.dataset.spell = id;
    flash.style.color = colors[id];
    if (id === 1) flash.innerHTML = icon("shield");
    target.append(flash);
    const burst = flash.animate([
        { opacity: 0, scale: .6 },
        { opacity: 1, scale: 1, offset: .32 },
        { opacity: 0, scale: 1.2 },
    ], { duration: 380 });
    burst.onfinish = () => flash.remove();
}

function effects(old, action, id) {
    const attack = action === "attack";
    const spell = attack ? [0, 6, 5, 7, 4][id] : action === "potion" ? 3 : [5, 3, 1, 4, 8][id];
    chime(...[[330, 147], [392, 523], [659, 165], [523, 659, 784], [880, 1047],
        [220, 110], [784, 523], [294, 440], [587, 880]][spell]);
    if (motion.matches) return toast(state.log.at(-1));
    cast(spell);
    const damage = old.enemy - state.battle.hp;
    const lost = old.hp - state.hero.hp;
    if (attack) $(".hero .actor").animate([{ translate: "0" }, { translate: "5vw" }, { translate: "0" }], 240);
    if (damage > 0) $(".foe .sprite").animate([{ filter: "brightness(2.5)" }, { filter: "none" }], 260);
    if (damage) popup(".foe", damage > 0 ? "−" + damage : "+" + -damage, damage > 0 ? "#ffe6a9" : "#9affb0");
    if (lost > 0) $(".foe .actor").animate([{ translate: "0" }, { translate: "-4vw" }, { translate: "0" }], 330);
    if (lost) popup(".hero", lost > 0 ? "−" + lost : "+" + -lost, lost > 0 ? "#ffb4aa" : "#96ffb1");
    if (attack && !lost) popup(".hero", old.counter === id ? "打断" : "无伤", "#bcefff");
}

function show(title, html, type = "") {
    $("#title").textContent = title;
    $("#content").innerHTML = html;
    dialog.className = type;
    $(".close").hidden = Boolean(state.result);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector("button:not([hidden]):not([disabled])")?.focus({ preventScroll: true });
}

function showResult() {
    const { phase, battle: b, result: r, wave, badges } = state;
    const win = phase === "victory";
    const boss = b.stage === FINAL && !wave;
    const next = win && (wave || boss);
    const earned = badges.slice(r.badges).map(i => ACHIEVEMENTS[i]);
    const heading = r.cause === "secret" ? "隐藏结局 · 新的黎明" :
        r.cause === "timeout" ? "月蚀降临" : win ? boss ? "王座解放" : "战斗胜利" : "战斗失利";
    const message = r.cause === "secret" ? "纯氧驱散黑雾，骑士从长梦中醒来。两人一同走下了王座。" :
        r.cause === "timeout" ? "十二回合已过。试试升级火球术和元素爆发，或在月全蚀时释放 5 瓶纯氧。" :
        !win ? "装备和等级已保留。可以回到其他区域历练。" :
        boss ? "骑士的剑落在石阶上，第一缕晨光越过断桥。" :
        `${wave ? "无尽第 " + wave + " 波" : FOES[b.stage].area} · 击败${FOES[b.stage].name}`;
    show(heading, `<p>${message}</p>
        ${win ? `<p class="results">金币 +${r.gold}　经验 +${r.exp}${r.oxygen ? "　纯氧 +1" : ""}</p>` : ""}
        ${r.first && RELICS[b.stage] ? `<p class="unlock">获得${RELICS[b.stage].name} · 下场出手前可在「技能」中装备</p>` : ""}
        ${state.level > r.level ? `<p>升至 ${state.level} 级 · 可用技能点 ${state.points}</p>` : ""}
        ${earned.map(([name, , gold]) => `<p class="unlock">解锁「${name}」 · 金币 +${gold}</p>`).join("")}
        ${wave ? `<p>无尽纪录 · ${state.best} 波</p>` : ""}
        <div class="options">
            ${next || (wave && !win) ? `<button data-action="endless">${!win ? "从第一波重试" : wave ? "进入下一波" : "挑战无尽模式"}</button>` : ""}
            <button data-action="map">打开世界地图</button>
            ${!wave ? `<button data-action="travel" data-id="${b.stage}">${win ? "再次挑战" : "满血重试"}</button>` : ""}
        </div>`);
}

function world() {
    const { wave, phase, battle, wins, mode } = state;
    const regions = FOES.map((foe, id) => {
        const why = locked(state, id);
        const reward = loot(state, id);
        const hp = encounter(mode, id).hp;
        const status = why || (wins[id] ? "已击败 × " + wins[id] : "可挑战");
        return `<button class="region" data-action="travel" data-id="${id}" data-stage="${id}" ${why ? "disabled" : ""}>
            <i class="landscape"></i><strong>${foe.area}</strong>
            <span>${foe.name} · ${hp} HP</span>
            <small>${status}${reward.oxygen ? " · 纯氧" : ""}${reward.first && RELICS[id] ? " · 遗物" : ""}</small>
        </button>`;
    }).join("");
    const canEndless = wins[FINAL] && phase !== "battle" && !(wave && phase === "ready");
    show("世界地图", `<p class="intro">${MODES[mode].name} · 足迹 ${wins.filter(Boolean).length} / ${FOES.length}　
        ${phase === "battle" ? "离开将放弃当前战斗" : "选定地区后满血出发"}</p>
        <div class="regions">${regions}</div>
        ${canEndless ? `<button class="gold" data-action="endless">${wave && phase === "victory" ? "继续无尽" : "无尽模式"} · 最高 ${state.best} 波</button>` : ""}
        ${state.result ? '<button class="back" data-action="result">返回结算</button>' : ""}`, "map");
    if (!state.result && !wave) dialog.querySelector(`[data-id="${battle.stage}"]`).classList.add("here");
}

function go(stage, confirmed = false) {
    if (!confirmed && (state.phase === "battle" || (state.wave && !state.result))) {
        show("离开当前战场", `<p>本场不会获得奖励，已用药水不会返还。${state.wave ? "当前无尽挑战也会结束。" : ""}</p>
            <div class="options"><button data-action="close">继续战斗</button>
            <button data-action="leave" data-id="${stage}">前往${FOES[stage].area}</button></div>`);
        return;
    }
    if (travel(state, stage)) depart();
}

function depart() {
    dialog.close();
    $("#toast").hidden = true;
    chime(330, 494, 659);
    commit();
}

function shop() {
    const rows = SHOP.map(({ name, info, cap }, id) => {
        const { reason, cost, rank } = offer(state, id);
        return `<div class="row">${emblem(10 + id)}
            <span><strong>${name} · ${rank}/${cap}</strong><small>${info}</small></span>
            <button data-action="buy" data-id="${id}" ${reason ? "disabled" : ""}>
                ${reason && reason !== "金币不足" ? reason : `${icon("coin")} ${cost}`}</button></div>`;
    }).join("");
    show("旅行商店", `<p class="intro">持有金币 ${coins()} · 购买后自动装备</p>${rows}
        <p class="footnote">攻击 ${state.hero.atk}　防御 ${state.hero.def}　元素加成 ${state.hero.bonus}%</p>`);
}

function skills(selected) {
    const { hero, points } = state;
    const rows = SKILLS.map((skill, id) => {
        const level = hero.skills[id];
        const max = level >= 3;
        const next = Math.min(3, level + 1);
        return `<div class="row ${id === selected ? "selected" : ""}">${emblem(5 + id)}
            <span><strong>${skill.name} · Lv.${level}</strong>　冷却 ${skill.cooldown} 回合
                <small>${!max && level ? "升级后" : ""}${skillText(id, next)}</small></span>
            <button data-action="learn" data-id="${id}" ${max || !points ? "disabled" : ""}>${max ? "已满级" : level ? "升级" : "学习"}</button></div>`;
    }).join("");
    show("角色与技能", `<p class="intro">Lv.${state.level}　攻击 ${hero.atk}　防御 ${hero.def}　技能点 ${points}</p>
        <button class="relics" data-action="relics">遗物 · ${RELICS[hero.relic]?.name || "未装备"}　›</button>${rows}
        <p class="footnote">每次学习或升级消耗 1 技能点 · 战斗中每回合可先用一个技能</p>`, "wide");
}

function relics() {
    const rows = Object.entries(RELICS).map(([id, relic]) => {
        const active = state.hero.relic === Number(id);
        const owned = state.wins[id] > 0;
        const locked = !owned || state.phase !== "ready";
        return `<div class="row ${active ? "selected" : ""}">${emblem(relic.icon)}
            <span><strong>${relic.name}</strong> · ${FOES[id].area}<small>${relic.info}</small></span>
            <button data-action="equip" data-id="${id}" ${locked ? "disabled" : ""}>
                ${!owned ? "未获得" : locked ? active ? "已装备" : "战斗中" : active ? "卸下" : "装备"}</button></div>`;
    }).join("");
    show("远征遗物", `<p class="intro">在对应地区首胜后获得。每场出手前可选一件。</p>${rows}
        <button class="back" data-action="skills">返回技能</button>`);
}

function badges() {
    const rows = ACHIEVEMENTS.map(([name, desc, gold], id) =>
        `<div class="row ${state.badges.includes(id) ? "earned" : ""}">${icon("trophy")}
        <span><strong>${name}</strong><small>${desc}</small></span>
        <b>${state.badges.includes(id) ? "已领取" : gold + " G"}</b></div>`).join("");
    show("成就 · " + state.badges.length + " / " + ACHIEVEMENTS.length,
        `<p class="intro">累计获胜 ${state.kills} 场 · 达成后自动领取金币</p>${rows}`);
}

function oxygen() {
    const { battle: b, wave } = state;
    const locations = OXYGEN_SITES.map(i => (state.wins[i] ? "✓ " : "") + FOES[i].area).join("、");
    const usable = !wave && b.stage === FINAL && state.oxygen >= 5 && b.hp * 100 <= b.maxHp * 33;
    show("纯氧 · " + state.oxygen, `<p>各地首次获胜时可收集纯氧。</p>
        <p>${locations}</p><p>月蚀王座的敌人生命降至 33% 以下时，使用 5 瓶纯氧能改变结局。</p>
        ${usable ? '<button class="gold" data-action="secret">释放纯氧</button>' : ""}`);
}

function inspect() {
    const { battle: b, hero } = state;
    const move = intent(b, hero);
    const rows = ELEMENTS.map((name, id) => {
        const { multiplier, damage, hint, amount } = forecast(id);
        return `<div class="row">${emblem(id)}<span>${name} ×${multiplier}<small>${hint}</small></span>
            <b>${damage < 0 ? "回血 " : "伤害 "}${amount}</b></div>`;
    }).join("");
    show(FOES[b.stage].name + " · " + move.label,
        `<p class="intro">${move.desc} · 本回合反击 ${move.damage} 点</p>${rows}
        <p class="footnote">已计入当前增益和抗性 · 击杀不受反击</p>`);
}

function settings() {
    const classic = location.protocol.startsWith("http") && !$("#font-license")
        ? '<a href="classic.html">进入经典模式</a>' : "";
    show("游戏设置", `<p>${MODES[state.mode].name}模式 · ${state.kills} 场胜利</p>
        <div class="options">
        <button data-action="help">战斗指南</button>
        <button data-action="create">新游戏 · 选择难度</button>
        ${classic}</div>
        <p class="footnote">${saveAvailable ? "进度自动保存在当前浏览器" : "浏览器存储不可用，关闭页面将丢失进度"}</p>`);
}

function create() {
    const modes = MODES.map((m, i) => `<label>
        <input type="radio" name="mode" value="${i}" ${i === state.mode ? "checked" : ""}>
        <span>${m.name}<small>${m.free ? "商店免费" : `敌人生命 ×${m.hp} · 攻击 ×${m.atk}`}</small></span>
    </label>`).join("");
    show("新的远征", `<label>角色名 <input id="name" maxlength="8" placeholder="星行者"></label>
        <div class="modes">${modes}</div>
        <p class="footnote">开始后会替换当前远征进度，经典版存档不受影响。</p>
        <button class="gold" data-action="restart">确认开始</button>`, "wide");
    $("#name").value = state.name;
}

function help() {
    show("战斗指南", `<div class="guide">
        <p><b>元素攻击</b>　点选火、水、地、暗、光之一出手并结束回合。连续用相同元素伤害减半，标记「吸收」会给敌人回血。</p>
        <p><b>看破招式</b>　点敌人头顶的招式查看预计伤害。出现「打断」时用对应元素，能取消这次反击及附加效果。</p>
        <p><b>技能与道具</b>　攻击前可以先用一个技能。药水每场限用一次。点击技能面板学习或强化，14 级时可学满全部技能。</p>
        <p><b>自由探索</b>　各地首胜奖励更高。雪山、暗影遗迹和风暴高地各藏有一件遗物，战前可在「技能」里选一件。十二回合内击败王座守卫，再挑战无尽模式。</p>
        <p><b>快捷键</b>　1–5 攻击，Q W E R T 施法，M 地图，H 药水，? 帮助，Esc 设置或返回。</p>
        </div>`);
}

function history() {
    show("战斗记录", '<ol class="records"></ol>');
    for (const entry of [...state.log].reverse()) {
        const row = document.createElement("li");
        row.textContent = entry;
        $(".records").append(row);
    }
}

function purchase(type, id) {
    const buying = type === "buy";
    if (!(buying ? buy : learn)(state, id)) return;
    chime(494, 659);
    commit();
    const offset = dialog.scrollTop;
    if (buying) shop();
    else skills(id);
    dialog.scrollTop = offset;
    dialog.querySelector(`[data-action="${type}"][data-id="${id}"]`)?.focus({ preventScroll: true });
}

const menus = {
    close: () => dialog.close(),
    map: world, settings, history, intent: inspect, help, skills, shop, badges, oxygen, create, relics,
    equip(id) {
        if (equip(state, id)) {
            commit();
            chime(494, 659);
            relics();
        }
    },
    result: showResult,
    restart() {
        state = newGame(Number($('input[name="mode"]:checked').value), $("#name").value);
        depart();
    },
    sound() {
        sound = !sound;
        chime(494, 659);
        updateSound();
        try {
            localStorage.setItem(soundKey, sound ? "on" : "off");
        } catch {
            toast("本次音效设置仅在此页面生效");
        }
    },
    endless() { if (endless(state)) depart(); },
    secret() { dialog.close(); execute("oxygen"); },
    travel: id => go(id),
    leave: id => go(id, true),
};

document.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button || button.disabled) return;
    if (event.detail > 0) button.blur();
    const { action, id } = button.dataset;
    if (Object.hasOwn(menus, action)) menus[action](Number(id));
    else if (action === "buy" || action === "learn") purchase(action, Number(id));
    else execute(action, Number(id));
});

document.addEventListener("keydown", event => {
    if (dialog.open || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key.toUpperCase();
    if (/^[1-5]$/.test(key)) execute("attack", Number(key) - 1);
    else if (key.length === 1 && keys.includes(key)) execute("cast", keys.indexOf(key));
    else if (key === "M") world();
    else if (key === "H") execute("potion");
    else if (key === "ESCAPE") settings();
    else if (key === "?") help();
});
dialog.addEventListener("cancel", event => {
    if (state.result) {
        event.preventDefault();
        showResult();
    }
});
dialog.addEventListener("click", event => {
    if (!state.result && event.target === dialog) dialog.close();
});

$(".motes").innerHTML = Array.from({ length: 28 }, () =>
    `<i style="left:${Math.random() * 99}%; top:${30 + Math.random() * 45}%; animation-delay:-${Math.random() * 6}s"></i>`
).join("");
updateSound();
render();
if (!saveAvailable) toast("浏览器存储不可用，本局进度仅临时保留");
