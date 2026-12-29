const LABEL = {move:"移动",jump:"跳跃",dash:"闪避",light:"轻击",heavy:"重击",block:"格挡",special:"技能",ultimate:"奥义"};
const solo = ["WASD","Space","Shift","J","K","L","U","I"];
const versus = [
    ["WASD","Space","左 Shift","F","G","H","R","T"],
    ["方向键","Enter","右 Shift","J","K","L","U","I"],
];
export function keysFor(mode) {
    if (mode === "versus") return versus;
    return [solo];
}

export function keyList(layout) {
    return Object.keys(LABEL).map((key,i) =>
        '<span data-command="'+key+'"><kbd>'+layout[i]+'</kbd><small>'+LABEL[key]+'</small></span>'
    ).join("");
}

function bindings(layout, p) {
    const coded = p ? ["Enter","ShiftRight"] : ["Space","ShiftLeft"];
    const directions = p ? ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"] : ["KeyA","KeyD","KeyW","KeyS"];
    return {
        ...Object.fromEntries(directions.map((v,i) => [v,["left","right","up","down"][i]])),
        ...Object.fromEntries(layout.slice(1).map((v,i) => [coded[i] || "Key"+v, Object.keys(LABEL)[i+1]])),
    };
}

export function controls(canUse) {
    const keys = document.querySelector("#keys");
    const actions = document.querySelector("#actions");
    const stick = document.querySelector("#joystick");
    let stickId = null, x=0, z=0, maps;
    const pressed = new Set();
    const touches = new Map();
    const taps = [new Set(), new Set()];
    actions.innerHTML = ["jump","dash","block","light","heavy","special","ultimate"].map(name =>
        '<button data-input="'+name+'">'+LABEL[name]+'</button>').join("");
    const buttons = Array.from(actions.children);

    function releaseStick() {
        x=z=0;
        stickId = null;
        stick.firstChild.style.transform = "";
    }
    function release() {
        releaseStick();
        pressed.clear();
        touches.clear();
        for (const tap of taps) tap.clear();
        for (const el of [...buttons, ...keys.children]) el.classList.remove("pressed");
    }
    function configure(mode) {
        release();
        const layouts = keysFor(mode);
        maps = layouts.map(bindings);
        if (mode === "versus") {
            keys.innerHTML = layouts.map((row,i) => '<span><b>P'+(i+1)+'</b><kbd>'+row[0]+'</kbd> <kbd>'+row.slice(3).join(" ")+'</kbd> <kbd>'+row[1]+'</kbd> <kbd>'+row[2]+'</kbd></span>').join("");
        } else keys.innerHTML = keyList(layouts[0]);
    }
    function down(code) {
        const p = maps.findIndex(map => map[code]);
        if (p < 0) return false;
        if (!pressed.has(code)) taps[p].add(maps[p][code]);
        pressed.add(code);
        return true;
    }
    window.addEventListener("keyup", e => pressed.delete(e.code));
    function padMove(e) {
        if (stickId !== e.pointerId) return;
        const bounds = stick.getBoundingClientRect();
        const dx = e.clientX - bounds.x - bounds.width / 2;
        const dz = e.clientY - bounds.y - bounds.height / 2;
        const range = bounds.width*.31;
        const length = Math.max(range, Math.hypot(dx,dz));
        x = dx/length;
        z = dz/length;
        stick.firstChild.style.transform = "translate("+x*range+"px,"+z*range+"px)";
    }
    stick.onpointerdown = e => {
        if (!canUse() || stickId !== null) return;
        stickId = e.pointerId;
        stick.setPointerCapture(stickId);
        padMove(e);
    };
    stick.onpointermove = padMove;
    stick.onlostpointercapture = e => { if(e.pointerId === stickId) releaseStick(); };
    for (const button of buttons) {
        button.onpointerdown = e => {
            if (!canUse()) return;
            e.preventDefault();
            button.setPointerCapture(e.pointerId);
            taps[0].add(button.dataset.input);
            touches.set(e.pointerId, button.dataset.input);
        };
        button.onlostpointercapture = e => touches.delete(e.pointerId);
    }
    document.querySelector("#pad").oncontextmenu = e => e.preventDefault();
    function read() {
        return maps.map((map,p) => {
            const input = {};
            for (const code of pressed) if (map[code]) input[map[code]] = true;
            for (const name of taps[p]) input[name] = true;
            taps[p].clear();
            if (!p) for (const name of touches.values()) input[name] = true;
            input.x = (input.right?1:0) - (input.left?1:0) || (p?0:x);
            input.z = (input.down?1:0) - (input.up?1:0) || (p?0:z);
            if (!p) {
                for(const b of buttons) b.classList.toggle("pressed",!!input[b.dataset.input]);
                for(const b of keys.children) {
                    const id = b.dataset.command;
                    b.classList.toggle("pressed",id==="move" ? !!(input.x||input.z) : !!input[id]);
                }
            }
            return input;
        });
    }
    return {release,configure,down,read};
}
