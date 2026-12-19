import {
    CARDS, FOES, newGame, intent, blockedReason, play, endTurn,
    nextHp, choose, retry, validSave,
} from "./game.mjs";

const $ = (selector) => document.querySelector(selector);
const icon = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const dialog = $("dialog");
const saveKey = "jojosoul.expedition.v1";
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

function stats(name, hp, max, block) {
    return `<div class="stats-line">${icon("heart")}${name}
        <b>${hp}<small> / ${max}</small></b></div>
        <div class="track"><i style="width:${100 * hp / max}%"></i></div>
        ${block ? `<span class="block" aria-label="格挡 ${block}">${icon("shield")}${block}</span>` : ""}`;
}

// Artwork is a nine-tile atlas. The middle row is slightly shorter.
function art(id) {
    const x = [.55, 50, 99.45][id % 3];
    const y = [7, 49, 92][Math.floor(id / 3)];
    return `<i class="illustration" style="--tile-x:${x}%;--tile-y:${y}%"></i>`;
}

function card(id, index, reward = false) {
    const { cost, name, desc } = CARDS[id];
    const reason = reward ? "" : blockedReason(state, id);
    const action = reward ? "choose" : "play";
    const price = !reward && cost > state.energy ? " unaffordable" : "";
    return `<button class="card${price}" data-id="${id}" data-action="${action}" data-index="${index}"
        aria-disabled="${!!reason}" aria-label="${name}，${cost} 能量，${desc} ${reason}" title="${reason}">
        <span class="face">${art(id)}
            <span class="details"><b class="name">${name}</b>
                <span class="desc">${desc.replace(/\d+/g, "<b>$&</b>")}</span>
            </span>
        </span>
        <b class="cost">${cost}</b>
        ${reward ? "" : `<span class="hotkey">${index + 1}</span>`}
    </button>`;
}

function render() {
    const foe = FOES[state.stage];
    $(".arena").dataset.stage = state.stage;
    $("#area").textContent = foe.area;
    $("#route").innerHTML = FOES.map((_, i) => {
        const active = i <= state.stage ? "active" : "";
        return i === FOES.length - 1
            ? `<svg class="${active}"><use href="#skull"/></svg>`
            : `<i class="${active}"></i>`;
    }).join("<span></span>");
    $("#hero").innerHTML = stats("星行者", state.hp, state.maxHp, state.block);
    $("#foe").innerHTML = stats(foe.name, state.enemyHp, foe.hp, state.enemyBlock);
    const { label, damage, block } = intent(state);
    $("#intent").innerHTML = `${label}${icon("sword")}<b>${damage}</b>` +
        (block ? `${icon("shield")}<b class="guard">${block}</b>` : "");
    $("#intent").ariaLabel = `${label}，攻击 ${damage}，护盾 ${block}，查看敌方意图`;
    $("#turn").innerHTML = `第 <b>${state.turn}</b> 回合`;
    for (const id of ["draw", "discard"]) $("#" + id).textContent = state[id].length;
    $("#energy").textContent = state.energy;
    $("#hand").innerHTML = state.hand.map((id, i) => card(id, i)).join("") ||
        "<span>手牌已用完，请结束回合</span>";
    $("#end").classList.toggle("ready", state.phase === "battle" &&
        !state.hand.some(id => !blockedReason(state, id)));
    if (state.phase !== "battle") showResult();
}

function activate(action, value) {
    const old = { ...state };
    if (action === "play") {
        const id = state.hand[value];
        if (!play(state, value)) {
            if (id !== undefined) toast(blockedReason(state, id));
            return;
        }
        chime(...[[330, 147], [392, 523], [659, 165], [523, 659, 784], [880, 1047],
            [220, 110], [784, 523], [294, 440], [587, 880]][id]);
    } else if (action === "end") {
        if (!endTurn(state)) return;
        chime(196, 131);
    } else {
        if (action === "choose" && !choose(state, value)) return;
        if (action === "retry" && !retry(state)) return;
        if (action === "restart") state = newGame();
        dialog.close();
        chime(330, 494, 659);
    }
    $("#toast").hidden = true;
    save();
    render();
    if (action === "play" || action === "end") effects(old, action, old.hand[value]);
    if (state.phase === "reward" || state.phase === "won") chime(392, 494, 587, 784);
    if (state.phase === "lost") chime(294, 220, 147);
    $("#announce").textContent = `${state.log.at(-1)}。能量 ${state.energy}，生命 ${state.hp}，敌方生命 ${state.enemyHp}`;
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
    if (motion.matches) {
        if (state.phase === "battle") toast(state.log.at(-1));
        return;
    }
    if (action === "end") {
        $(".foe .actor").animate([{ translate: "0" }, { translate: "-6vw" }, { translate: "0" }], 320);
        popup(".hero", old.hp === state.hp ? "格挡" : `−${old.hp - state.hp}`, "#ffaea4");
        $("#hand").animate([{ transform: "translateY(12px)", opacity: .2 }, { transform: "none", opacity: 1 }], 240);
    } else {
        cast(id);
        const hit = old.enemyHp - state.enemyHp;
        if (hit || old.enemyBlock > state.enemyBlock) {
            $(".hero .actor").animate([{ translate: "0" }, { translate: "5vw" }, { translate: "0" }], 255);
            $(".foe .sprite").animate([{ filter: "brightness(3)" }, { filter: "none" }], 300);
            popup(".foe", hit ? `−${hit}` : "破盾", "#fff2bc");
        }
        if (old.block < state.block) popup(".hero", `+${state.block - old.block}`, "#99daff");
        if (old.hp < state.hp) popup(".hero", `+${state.hp - old.hp}`, "#7dffbb");
        if (state.energy > old.energy) popup(".hero", "能量 +1", "#badcff");
    }
}

function show(title, content, size = "") {
    $("#title").textContent = title;
    $("#content").innerHTML = content;
    dialog.className = size;
    $(".close").hidden = state.phase !== "battle";
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector("button:not([hidden])")?.focus({ preventScroll: true });
}

function showResult() {
    const foe = FOES[state.stage];
    if (state.phase === "reward") {
        show("战斗胜利", `<p>击败${foe.name}，选择一张卡加入牌组</p>
            <div class="collection">${state.rewards.map((id, i) => card(id, i, true)).join("")}</div>
            <p class="footnote">下一站 · ${FOES[state.stage + 1].area}　生命 ${state.hp} → ${nextHp(state)}</p>`, "reward");
    } else if (state.phase === "lost") {
        show("战斗失利", `<p>第 ${state.turn} 回合，${foe.name}拦住了你的去路。</p>
            <p>保留牌组，恢复至入场时的 ${state.entryHp} 点生命。</p>
            <button class="gold" data-action="retry">重试本关</button>`);
    } else {
        show("星蚀消散", `<p>蚀月骑士放下了剑。黎明的第一缕光越过断桥，照亮了整座城。</p>
            <p class="results">全 ${FOES.length} 关通关 · 牌组 ${state.deck.length} 张 · 剩余生命 ${state.hp}</p>
            <button class="gold" data-action="restart">再次远征</button>`);
    }
}

function pile(which) {
    const ids = state[which];
    const title = { deck: "我的牌组", draw: "抽牌堆", discard: "弃牌堆" }[which];
    const rows = CARDS.map(({ name, cost, desc }, id) => {
        const count = ids.filter(other => id === other).length;
        if (!count) return "";
        return `<div class="row">${art(id)}<strong>${name}<small>${cost} 能量</small></strong>
            <span>${desc}</span><b>× ${count}</b></div>`;
    }).join("");
    const empty = which === "draw" ? "抽牌堆已空，下次抽牌时将洗入弃牌堆。" : "还没有弃牌。";
    show(`${title} · ${ids.length}`, rows || `<p>${empty}</p>`);
}

function route() {
    const stops = FOES.map((foe, i) => {
        const current = state.stage === i;
        const status = current ? "进行中" : i < state.stage ? "已通过" : "未到达";
        return `<div class="row ${current ? "current" : ""}">
            <b>0${i + 1}</b><strong>${foe.area}</strong><span>${foe.name}</span><small>${status}</small></div>`;
    }).join("");
    show("星蚀远征", stops + "<p>穿过五道关卡，在月蚀结束前夺回王座。</p>");
}

function showSettings() {
    const classic = location.protocol.startsWith("http") && !$("#font-license")
        ? '<a href="classic.html">进入经典模式</a>' : "";
    show("游戏设置", `<div class="options">
        <button data-action="help">战斗指南</button>
        <button data-action="confirm">重新开始远征</button>
        ${classic}</div>
        <p class="footnote">${saveAvailable ? "进度自动保存在当前浏览器" : "浏览器存储不可用，关闭页面将丢失进度"}</p>`);
}

function help() {
    show("战斗指南", `<div class="guide">
        <p><b>先看敌人</b>　敌人上方显示下一招的攻击力和护盾。点击招式能看到格挡后的实际伤害。</p>
        <p><b>点击出牌</b>　左上角数字是能量消耗。每回合有 3 点能量，按 1–5 也能使用对应位置的手牌。</p>
        <p><b>结束回合</b>　按下按钮或空格键，敌人出招。格挡只能抵消本回合的伤害，敌人的护盾只保留到下次出招。</p>
        <p><b>构筑牌组</b>　结束回合后弃掉手牌，重抽 5 张。抽牌堆为空时会洗入弃牌堆。赢下一关就能选一张新牌。</p>
        </div>`);
}

function showIntent() {
    const { label, damage, block } = intent(state);
    const foe = FOES[state.stage];
    const incoming = Math.max(0, damage - state.block);
    show(`${foe.name} · ${label}`, `<p>回合结束时，敌人将造成 ${damage} 点伤害${block ? `并获得 ${block} 点护盾` : ""}。</p>
        <p>攻击 ${damage}　格挡 ${state.block}</p>
        <p class="results">${incoming >= state.hp ? "致命一击！" : ""}预计损失 ${Math.min(state.hp, incoming)} 点生命</p>`);
}

function history() {
    show("战斗记录", '<ol class="records"></ol>');
    for (const entry of [...state.log].reverse()) {
        const row = document.createElement("li");
        row.textContent = entry;
        $(".records").append(row);
    }
}

const menus = {
    close: () => dialog.close(),
    map: route, settings: showSettings, history, intent: showIntent, help,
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
    confirm() {
        show("重新开始远征", `<p>当前牌组和关卡进度会被替换。</p>
            <div class="options"><button data-action="close">继续当前远征</button>
            <button data-action="restart">确认重新开始</button></div>`);
    },
};

document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    if (event.detail > 0) button.blur();
    const { action, index, id } = button.dataset;
    if (Object.hasOwn(menus, action)) menus[action]();
    else if (["deck", "draw", "discard"].includes(action)) pile(action);
    else activate(action, Number(action === "choose" ? id : index));
});

document.addEventListener("keydown", (event) => {
    if (dialog.open || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === " " && !event.target.closest("button")) {
        event.preventDefault();
        if (!event.repeat) activate("end");
    } else if (!event.repeat && /^[1-5]$/.test(event.key)) {
        event.target.blur();
        activate("play", Number(event.key) - 1);
    } else if (event.key === "Escape") showSettings();
    else if (event.key === "?") help();
});
dialog.addEventListener("cancel", (event) => {
    if (state.phase !== "battle") event.preventDefault();
});
dialog.addEventListener("click", (event) => {
    if (state.phase === "battle" && event.target === dialog) dialog.close();
});

$(".motes").innerHTML = Array.from({ length: 28 }, () =>
    `<i style="left:${Math.random() * 99}%; top:${30 + Math.random() * 45}%; animation-delay:-${Math.random() * 6}s"></i>`
).join("");
updateSound();
render();
if (!saveAvailable) toast("浏览器存储不可用，本局进度仅临时保留");
