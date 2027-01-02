// 战斗逻辑统一以 60 帧判定。坐标以场地为准，x 向右，z 朝镜头，y 为脚底高度。
const FPS = 60;
const BOX_X = 6.5, BOX_Z = 2.75, BODY = 1.05;
const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
const meter = n => clamp(n, 0, 100);
const keys = ["ultimate", "special", "dash", "jump", "heavy", "light"];

export const STYLES = [
    {
        name: "岚", element: "闪光", special: "奔雷拳", ultimate: "天雷贯星",
        description: "突进一拳，快速拉近距离", finisher: "极速雷光直击远处对手",
    },
    {
        name: "赤鬼", element: "火焰", special: "焚心火", ultimate: "赤焰焚天",
        description: "打出高速火球，击退远处对手", finisher: "巨型火球造成高额伤害",
    },
    {
        name: "岩魁", element: "大地", special: "震岳", ultimate: "山崩地裂",
        description: "霸体蓄力，震击地面重创防御", finisher: "冲击波击穿普通格挡",
    },
    {
        name: "澪", element: "水流", special: "逆潮", ultimate: "沧海龙吟",
        description: "水波命中时回复 6 点生命", finisher: "命中回复 12 点生命",
    },
    {
        name: "夜刃", element: "暗影", special: "影袭", ultimate: "长夜无明",
        description: "借暗影闪避攻击，突进追击", finisher: "暗影转向追踪对手走位",
    },
];

// startup 为生效帧，frames 包括前摇、判定和收招。reach 为两人中心最大距离。
const jabs = [
    { startup: 6, frames: 18, reach: 1.48, lunge: .22, damage: 4, drain: 13, stun: 13, push: 1.7 },
    { startup: 6, frames: 18, reach: 1.53, lunge: .25, damage: 5, drain: 15, stun: 15, push: 2 },
    { startup: 9, frames: 36, reach: 1.68, lunge: .38, damage: 8, drain: 20, stun: 21, push: 7 },
];
const heavy = { startup: 16, frames: 40, reach: 1.88, lunge: .45, damage: 11, drain: 42, stun: 24, push: 8 };
const specials = [
    { startup: 12, frames: 30, reach: 1.62, lunge: 2.65, damage: 13, drain: 31, stun: 24, push: 6 },
    { startup: 18, frames: 45, speed: 10, radius: .34, damage: 14, drain: 34, stun: 20, push: 8 },
    { startup: 20, frames: 50, reach: 2.6, lunge: .35, damage: 16, drain: 78, stun: 26, push: 6 },
    { startup: 14, frames: 35, speed: 7, radius: .42, damage: 10, drain: 24, stun: 21, push: 4, heal: 6 },
    { startup: 12, frames: 30, reach: 1.54, lunge: 2.45, damage: 11, drain: 24, stun: 25, push: 4 },
];
const ultimates = [
    { speed: 18, radius: .66, damage: 26, drain: 75, push: 10 },
    { speed: 10, radius: 1.05, damage: 32, drain: 84, push: 12 },
    { speed: 9, radius: .86, damage: 22, drain: 100, push: 7 },
    { speed: 12, radius: .8, damage: 21, drain: 60, push: 8, heal: 12 },
    { speed: 11, radius: .56, damage: 23, drain: 70, push: 8, tracking: true },
].map(move => ({ ...move, startup: 24, frames: 60, stun: 39, ultimate: true }));

function fighter(player, style, training) {
    const fx = player ? -1 : 1;
    return {
        player, style, x: -1.8 * fx, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fx, fz: 0,
        hp: 100, guard: 100, energy: training && !player ? 100 : 25,
        action: "idle", t: 0, duration: 0, progress: 0, chain: 0, combo: 0,
        specialCD: 0, dashCD: 0, frame: 0, frames: 0, move: null,
        connected: false, spent: false, previous: {}, pending: "", buffer: 0,
        guardDelay: 0, guardLock: 0, parryWindow: 0, lastHit: 0, comboTime: 0,
    };
}

function resetRound(m) {
    m.fighters = m.styles.map((style, i) => fighter(i, style, m.mode === "training"));
    m.phase = "fight";
    m.round++;
    m.time = 90;
    m.winner = -1;
    m.shots = [];
    m.cpu = { wait: [84, 62, 35][m.difficulty], input: {} };
}

export function createMatch({ mode = "cpu", difficulty = 1, styles = [0, 1], seed = 11939 } = {}) {
    const m = {
        mode, difficulty, styles: [...styles], seed: seed >>> 0, wins: [0, 0],
        round: 0, hitstop: 0, delay: 0, ticks: 0, shotID: 0, events: [],
    };
    resetRound(m);
    return m;
}

function emit(m, type, actor, target, damage = 0) {
    const at = type === "parry" ? actor : target || actor;
    m.events.push({
        type, player: actor?.player ?? -1, target: target?.player ?? -1, damage,
        x: at?.x ?? 0, y: (at?.y ?? 0) + 1.15, z: at?.z ?? 0, combo: actor?.combo ?? 0,
    });
}

function pose(f, action, frames = 0, move = null, chain = 0) {
    f.action = action;
    f.frame = f.t = f.progress = 0;
    f.duration = frames / FPS;
    f.frames = frames;
    f.move = move;
    f.connected = f.spent = false;
    f.chain = chain;
}

function animate(f) {
    f.frame++;
    f.t = f.frame / FPS;
    if (f.frames) f.progress = Math.min(1, f.frame / f.frames);
}

// 短按也能被低帧率或命中停顿后的第一个可行动帧读取。
function sample(f, input) {
    const pressed = keys.find(k => input[k] && !f.previous[k]);
    if (pressed) {
        f.pending = pressed;
        f.buffer = 9;
    }
    if (input.block && !f.previous.block) f.parryWindow = 6;
    f.previous = { ...input };
}

function start(m, f, action, chain, dx, dz) {
    f.pending = "";
    f.buffer = 0;
    if (action === "jump") {
        pose(f, action, 38);
        f.vy = 9;
        f.vx = dx * 4.7;
        f.vz = dz * 4.7;
    } else if (action === "dash") {
        pose(f, action, 12);
        const norm = Math.hypot(dx, dz);
        f.vx = (norm ? dx / norm : f.fx) * 10;
        f.vz = (norm ? dz / norm : f.fz) * 10;
        f.dashCD = .6;
    } else {
        if (action === "ultimate") f.energy = 0;
        if (action === "special") f.specialCD = 3.5;
        const move = { light: jabs[chain - 1], heavy, special: specials[f.style], ultimate: ultimates[f.style] }[action];
        pose(f, action, move.frames, move, chain);
    }
    emit(m, action, f);
}

function control(m, f, input) {
    const length = Math.max(1, Math.hypot(input.x || 0, input.z || 0));
    const dx = (input.x || 0) / length, dz = (input.z || 0) / length;
    let command = f.pending || (input.heavy ? "heavy" : input.light ? "light" : "");
    if ((command === "special" && f.specialCD > 0) || (command === "ultimate" && f.energy < 100) ||
        (command === "dash" && f.dashCD > 0)) command = "";

    if (f.frames && f.frame >= f.frames) {
        // 破防的硬直结束后恢复部分防御，避免防御值停在 0 被连续破防。
        if (!f.guard && ["hit", "stun"].includes(f.action)) f.guard = 50;
        pose(f, "idle");
    }
    if (f.move) {
        // 轻拳命中后可取消收招，空挥和被防住则保留破绽。
        if (f.action !== "light" || !f.connected || f.frame < f.move.startup + 4 || f.chain >= 3 ||
            !["light", "heavy", "special", "ultimate"].includes(command)) return;
    } else if (f.action === "block" && f.guardLock) return;
    else if (!["idle", "walk", "block", "jump"].includes(f.action)) return;

    const aerial = f.y > 0 || f.vy > 0;
    if (!aerial && input.block && !f.move) {
        if (f.action !== "block") {
            pose(f, "block");
            f.vx = f.vz = 0;
        }
        return;
    }
    if (aerial && (command === "dash" || command === "jump" ||
        (command === "special" && !specials[f.style].speed))) command = "";
    if (command) {
        start(m, f, command, command === "light" ? f.chain + 1 : 0, dx, dz);
    } else if (aerial) {
        if (f.action !== "jump") pose(f, "jump", 38);
        f.vx += (dx * 4.7 - f.vx) * .085;
        f.vz += (dz * 4.7 - f.vz) * .085;
    } else {
        const action = dx || dz ? "walk" : "idle";
        if (f.action !== action) pose(f, action);
        f.vx = dx * 4.1;
        f.vz = dz * 4.1;
    }
}

function face(f, other) {
    if (f.frame < f.frames && (f.move || f.action === "dash")) return;
    const d = Math.hypot(other.x - f.x, other.z - f.z);
    if (d < .001) return;
    f.fx = (other.x - f.x) / d;
    f.fz = (other.z - f.z) / d;
}

function moveFighter(m, f) {
    animate(f);
    // 空中出招保留起跳惯性，落地后才可借地面发力踏步。
    if (f.move && !f.y) {
        const speed = f.frame <= f.move.startup && f.move.lunge ? f.move.lunge * FPS / f.move.startup : 0;
        f.vx = speed * f.fx;
        f.vz = speed * f.fz;
    } else if (["hit", "block", "stun"].includes(f.action)) {
        f.vx *= .90;
        f.vz *= .90;
    } else if (f.action === "parry") {
        f.vx = f.vz = 0;
    }
    f.x += f.vx / FPS;
    f.z += f.vz / FPS;
    if (f.y > 0 || f.vy > 0) {
        f.vy -= 28 / FPS;
        f.y = Math.max(0, f.y + f.vy / FPS);
        if (!f.y) {
            f.vy = 0;
            if (f.action === "jump") pose(f, "idle");
            emit(m, "land", f);
        }
    }
}

function bounds(f) {
    f.x = clamp(f.x, -BOX_X, BOX_X);
    f.z = clamp(f.z, -BOX_Z, BOX_Z);
}

function separate(a, b) {
    bounds(a);
    bounds(b);
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d >= BODY || Math.abs(a.y - b.y) > 1.12) return;
    const ux = d ? (a.x - b.x) / d : -a.fx;
    const uz = d ? (a.z - b.z) / d : -a.fz;
    // 靠墙的一方无法后退时，由另一方让出剩余身位。
    const dx = ux * (BODY - d) / 2, dz = uz * (BODY - d) / 2;
    a.x += dx;
    a.z += dz;
    b.x -= dx;
    b.z -= dz;
    bounds(a);
    b.x = a.x - ux * BODY;
    b.z = a.z - uz * BODY;
    bounds(b);
    a.x = b.x + ux * BODY;
    a.z = b.z + uz * BODY;
    bounds(a);
}

function dodging(f) {
    return (f.action === "dash" && f.frame <= 7) ||
        (f.action === "special" && f.style === 4 && f.frame >= 3 && f.frame <= 11);
}

function melee(m, a, b, hits) {
    const move = a.move;
    if (!move || a.spent || a.frame < move.startup || a.frame >= move.startup + 4) return;
    if (move.speed) {
        a.spent = true;
        const height = a.y + 1.18;
        m.shots.push({
            owner: a.player, id: ++m.shotID, style: a.style, ultimate: a.action === "ultimate",
            x: a.x + a.fx * .48, z: a.z + a.fz * .48, y: height,
            fx: a.fx, fz: a.fz, radius: move.radius, move,
            vy: -a.y * move.speed / Math.max(1, Math.hypot(a.x - b.x, a.z - b.z)),
        });
        return;
    }
    const dx = b.x - a.x, dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    if (d > move.reach || dodging(b)) return;
    const quake = move === specials[2];
    if (quake ? b.y > .45 : (b.y - a.y > 1.08 || dx * a.fx + dz * a.fz < d * .62)) return;
    a.spent = true;
    hits.push({ a, b, move, fx: a.fx, fz: a.fz, melee: true });
}

function projectiles(m, hits) {
    m.shots = m.shots.filter(shot => {
        const { move, owner, radius } = shot;
        const b = m.fighters[1 - owner];
        if (move.tracking) {
            // 只追踪前方目标。闪身穿过弹道即可摆脱追踪。
            const dx = b.x - shot.x, dz = b.z - shot.z;
            if (dx * shot.fx + dz * shot.fz > 0) {
                const turn = .12 / Math.hypot(dx, dz);
                const ux = shot.fx + dx * turn, uz = shot.fz + dz * turn;
                const norm = Math.hypot(ux, uz);
                shot.fx = ux / norm;
                shot.fz = uz / norm;
            }
        }
        const { fx, fz } = shot;
        shot.x += fx * move.speed / FPS;
        shot.z += fz * move.speed / FPS;
        shot.y += shot.vy / FPS;
        if (!dodging(b) && Math.hypot(b.x - shot.x, b.z - shot.z) <= radius + .36 &&
            shot.y >= b.y + .18 - radius && shot.y < b.y + 1.98 + radius) {
            hits.push({ a: m.fighters[owner], b, move, fx, fz, melee: false });
            return false;
        }
        return Math.abs(shot.x) < BOX_X + 1 && Math.abs(shot.z) < BOX_Z + 1 && shot.y > 0;
    });
}

function resolve(m, { a, b, move, fx, fz, melee }) {
    if (b.action === "block" && !b.guardLock && b.parryWindow > 0) {
        pose(b, "parry", 10);
        b.energy = meter(b.energy + 20);
        b.guard = meter(b.guard + 18);
        if (melee) {
            pose(a, "stun", 31);
            a.vx = -fx * 2;
            a.vz = -fz * 2;
        }
        emit(m, "parry", b, a);
        m.hitstop = Math.max(m.hitstop, .1);
        return;
    }
    const guarding = b.action === "block";
    b.guardDelay = 78;
    if (guarding) {
        b.guard = meter(b.guard - move.drain);
        if (b.guard > 0) {
            b.guardLock = 10;
            b.vx = fx * move.push * .55;
            b.vz = fz * move.push * .55;
            a.energy = meter(a.energy + 4);
            b.energy = meter(b.energy + 6);
            emit(m, "block", a, b);
            m.hitstop = Math.max(m.hitstop, .05);
            return;
        }
    }
    const armored = b.move === specials[2] && b.frame >= 4 && b.frame < b.move.startup && !move.ultimate;
    if (melee && a.move === move) a.connected = true;
    const damage = Math.max(1, Math.round(move.damage * Math.max(.6, 1 - a.combo * .075) * (armored ? .5 : 1)));
    b.hp = meter(b.hp - damage);
    if (move.heal && a.hp > 0) a.hp = meter(a.hp + move.heal);
    a.energy = meter(a.energy + (move.ultimate ? 0 : damage + 4));
    b.energy = meter(b.energy + Math.ceil(damage * .9));
    a.combo++;
    a.comboTime = 39;
    b.lastHit = 90;
    if (!armored) {
        pose(b, guarding ? "stun" : "hit", guarding ? 53 : move.stun);
        b.vx = fx * move.push;
        b.vz = fz * move.push;
        if (move.ultimate) b.vy = 5.5;
    }
    emit(m, guarding ? "break" : "hit", a, b, damage);
    m.hitstop = Math.max(m.hitstop, move.ultimate ? .15 : move.damage >= 10 ? .083 : .05);
}

function decay(f) {
    f.specialCD = f.specialCD > 1 / FPS + 1e-8 ? f.specialCD - 1 / FPS : 0;
    f.dashCD = f.dashCD > 1 / FPS + 1e-8 ? f.dashCD - 1 / FPS : 0;
    if (f.parryWindow) f.parryWindow--;
    if (f.guardLock) f.guardLock--;
    if (f.guardDelay) f.guardDelay--;
    else if (f.action !== "block") f.guard = meter(f.guard + .4);
    if (f.comboTime && !--f.comboTime) f.combo = 0;
    if (f.buffer && !--f.buffer) f.pending = "";
    if (f.lastHit) f.lastHit--;
}

// 电脑与玩家使用相同的输入与判定。难度仅影响观察间隔和出招选择。
function random(m) {
    m.seed = (Math.imul(m.seed, 1664525) + 1013904223) >>> 0;
    return m.seed / 0x100000000;
}

function decide(m) {
    const [opponent, self] = m.fighters;
    const d = Math.hypot(self.x - opponent.x, self.z - opponent.z);
    const level = m.difficulty;
    const advance = { x: self.fx, z: self.fz };
    const side = self.fz * self.x - self.fx * self.z >= 0 ? 1 : -1;
    const strafe = { x: -side * self.fz, z: side * self.fx };
    if (random(m) < [.32, .12, .04][level]) return {};
    const threat = (opponent.move && !opponent.spent && (d < 2.5 || opponent.move.speed)) ||
        m.shots.some(s => s.owner === 0 && Math.hypot(s.x - self.x, s.z - self.z) < 3);
    if (threat && random(m) < [.18, .46, .82][level]) {
        return random(m) < .25 && !self.dashCD ? { ...strafe, dash: true } : { block: true };
    }
    if (self.energy === 100 && d < 5.3 && random(m) < .57) return { ultimate: true };
    if (!self.specialCD && random(m) < [.18, .32, .50][level]) {
        const tech = specials[self.style];
        if (tech.speed || d < tech.reach + tech.lunge) return { special: true };
    }
    if (d > 2.28) {
        if (d > 3.25 && !self.dashCD && random(m) < .18 + level * .1) return { ...advance, dash: true };
        return random(m) < .14 ? strafe : advance;
    }
    if (d > 1.62) return random(m) < .48 ? { heavy: true } : advance;
    if (random(m) < .13) return opponent.action === "block" ? { heavy: true } : { block: true };
    return random(m) < .57 ? { light: true } : { heavy: true };
}

const GUARD_UP = [.15, .85, .9], PUNISH = [.2, .9, .95];

function cpuInput(m) {
    const [opponent, self] = m.fighters;
    // 收招后留出可反击的窗口。高难度倾向打完整套三连。
    if (self.move && self.frame === 1) {
        const chain = self.chain && self.chain < 3 && random(m) < [.45, .9, .95][m.difficulty];
        m.cpu.input = chain ? { light: true } : {};
        m.cpu.wait = self.frames + [56, 24, 12][m.difficulty];
    }
    if (self.move && self.frame === self.frames && random(m) < [.16, .78, .78][m.difficulty]) {
        m.cpu.input = { block: true };
    }
    // 受击后尝试举盾，防住近身攻击后抢先反击，被推远时改用重击，使重复同一套连招不再稳赢。
    if (self.action === "hit" && self.frame === 0) {
        m.cpu.input = random(m) < GUARD_UP[m.difficulty] ? { block: true } : {};
        m.cpu.wait = self.frames + 18;
    }
    if (self.action === "block" && self.guardLock === 1 && opponent.move && opponent.spent &&
        opponent.frame < opponent.frames && random(m) < PUNISH[m.difficulty]) {
        const d = Math.hypot(self.x - opponent.x, self.z - opponent.z);
        m.cpu.input = d < jabs[0].reach + jabs[0].lunge ? { light: true } : { heavy: true };
        m.cpu.wait = jabs[0].frames;
    }
    if (--m.cpu.wait <= 0) {
        m.cpu.wait = [29, 16, 9][m.difficulty] + Math.floor(random(m) * 6);
        m.cpu.input = decide(m);
    }
    return m.cpu.input;
}

function finish(m) {
    const [a, b] = m.fighters;
    m.winner = a.hp === b.hp ? -1 : a.hp > b.hp ? 0 : 1;
    if (m.winner >= 0) m.wins[m.winner]++;
    for (const f of m.fighters) {
        pose(f, f.player === m.winner ? "win" : f.hp ? "idle" : "ko", 60);
        if (!f.hp) emit(m, "ko", m.fighters[1 - f.player], f);
        f.vx = f.vz = 0;
    }
    m.shots = [];
    m.hitstop = 0;
    m.phase = m.wins.includes(2) ? "over" : "roundEnd";
    m.delay = m.phase === "roundEnd" ? 2.4 : 0;
    emit(m, "end", m.fighters[m.winner]);
}

function tick(m, p1, p2) {
    if (m.phase !== "fight") {
        for (const f of m.fighters) moveFighter(m, f);
        if (m.phase === "roundEnd" && (m.delay -= 1 / FPS) < 1e-8) {
            m.delay = 0;
            resetRound(m);
            emit(m, "round");
        }
        return;
    }
    if (m.hitstop > 1e-8) {
        m.hitstop = Math.max(0, m.hitstop - 1 / FPS);
        return;
    }
    const [a, b] = m.fighters;
    if (m.mode === "cpu") {
        p2 = cpuInput(m);
        sample(b, p2);
    }
    if (m.mode === "training") p2 = {};

    face(a, b);
    face(b, a);
    control(m, a, p1);
    control(m, b, p2);
    moveFighter(m, a);
    moveFighter(m, b);
    separate(a, b);
    // 先收集所有命中再结算，双方同帧出拳可以相杀。
    const hits = [];
    melee(m, a, b, hits);
    melee(m, b, a, hits);
    projectiles(m, hits);
    for (const hit of hits) resolve(m, hit);
    decay(a);
    decay(b);
    if (m.mode === "training") {
        a.energy = 100;
        if (!b.lastHit || !b.hp) b.hp = 100;
    } else {
        m.time = Math.max(0, m.time - 1 / FPS);
        if (m.time < 1e-8) m.time = 0;
        if (!m.time || !a.hp || !b.hp) finish(m);
    }
}

// 每次调用只暴露本次推进期间的新事件。输入为按住状态，短按由 sample 锁存。
export function step(m, [p1 = {}, p2 = {}] = [], dt = 1 / FPS) {
    m.events = [];
    if (m.phase === "fight") {
        sample(m.fighters[0], p1);
        if (m.mode === "versus") sample(m.fighters[1], p2);
    }
    if (!Number.isFinite(dt) || dt <= 0) return m;
    m.ticks += dt * FPS;
    while (m.ticks >= 1 - 1e-8) {
        m.ticks -= 1;
        tick(m, p1, p2);
    }
    return m;
}
