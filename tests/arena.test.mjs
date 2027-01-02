import test from "node:test";
import assert from "node:assert/strict";
import { createMatch, step, STYLES } from "../web/arena/combat.mjs";

function duel(distance = 1.45, styles = [0, 1]) {
    const m = createMatch({ mode: "versus", styles });
    m.fighters[0].x = -distance / 2;
    m.fighters[1].x = distance / 2;
    return m;
}

function frames(m, n, a = {}, b = {}) {
    return step(m, [a, b], n / 60).events.map(e => e.type);
}

test("场地边界、纵深走位、转向与起跳落地", () => {
    const m = duel(3.6);
    const [a, b] = m.fighters;
    frames(m, 180, { x: -1, z: 1 }, { x: 1, z: -1 });
    assert.deepEqual([a.x, a.z, b.x, b.z], [-6.5, 2.75, 6.5, -2.75]);
    assert.ok(a.fx > 0 && a.fz < 0 && b.fx === -a.fx && b.fz === -a.fz);
    frames(m, 18, { jump: true, x: 1 });
    assert.ok(a.y > 1.3 && a.x > -5.3);
    assert.ok(frames(m, 24, { jump: true, x: 1 }).includes("land"));
    assert.equal(a.y, 0);
    frames(m, 200, { x: 1, z: -1 });
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1);
});

test("冲刺按方向闪避，连按不能绕过冷却", () => {
    const m = duel();
    assert.deepEqual(frames(m, 6, { light: true }, { dash: true, z: 1 }), ["light", "dash"]);
    frames(m, 6);
    const b = m.fighters[1];
    assert.ok(b.z > 1.9 && b.dashCD > 0 && b.hp === 100);
    assert.deepEqual(frames(m, 1, {}, { dash: true }), []);
    frames(m, 27);
    assert.equal(b.dashCD, 0);
    assert.deepEqual(frames(m, 1, {}, { dash: true }), ["dash"]);
});

test("三连拳依次命中，轻拳打断重踢前摇，空挥无法取消收招", () => {
    const m = duel();
    frames(m, 36, { light: true }, { heavy: true });
    const [a, b] = m.fighters;
    assert.deepEqual([a.hp, a.chain, a.combo], [100, 3, 3]);
    assert.ok(b.hp < 90 && b.action === "hit");
    frames(m, 60);
    assert.equal(a.combo, 0);
    const far = duel(4);
    frames(far, 15, { light: true });
    assert.equal(far.fighters[0].chain, 1);
    assert.equal(far.fighters[1].hp, 100);
});

test("高刷新率下的短按和命中停顿中的指令均可缓存", () => {
    const m = duel();
    step(m, [{ light: true }], 1 / 120);
    assert.equal(m.fighters[0].action, "idle");
    step(m, [{}], 1 / 120);
    assert.equal(m.fighters[0].action, "light");
    frames(m, 5);
    assert.ok(m.hitstop > 0);
    const before = m.time;
    frames(m, 1, { heavy: true });
    assert.equal(m.time, before);
    frames(m, 8);
    assert.equal(m.fighters[0].action, "heavy");
});

test("精确格挡可反制，持续防守则会消耗防御值、破防、恢复", () => {
    const m = duel();
    assert.ok(frames(m, 6, { light: true }, { block: true }).includes("parry"));
    assert.equal(m.fighters[0].action, "stun");
    assert.equal(m.fighters[1].energy, 45);
    const n = duel();
    const b = n.fighters[1];
    assert.ok(frames(n, 16, { heavy: true }, { block: true }).includes("block"));
    assert.equal(b.hp, 100);
    assert.ok(b.guard < 100);
    assert.ok(frames(n, 110, { heavy: true }, { block: true }).includes("break"));
    assert.ok(b.hp < 100 && b.guard === 0);
    frames(n, 190);
    assert.ok(b.guard > 0);
});

test("同帧攻击允许双倒，平局加赛，随后两局获胜结束整场", () => {
    const m = duel();
    for (const f of m.fighters) f.hp = 1;
    frames(m, 6, { light: true }, { light: true });
    assert.deepEqual(m.fighters.map(f => f.action), ["ko", "ko"]);
    assert.deepEqual(m.wins, [0, 0]);
    assert.equal(m.winner, -1);
    for (let round = 2; round <= 3; round++) {
        assert.deepEqual(frames(m, 144), ["round"]);
        assert.equal(m.round, round);
        assert.equal(m.time, 90);
        assert.equal(m.fighters[1].hp, 100);
        m.fighters[1].hp = 1;
        frames(m, 12, { special: true });
        assert.equal(m.winner, 0);
    }
    assert.equal(m.phase, "over");
    assert.deepEqual(m.wins, [2, 0]);
    assert.deepEqual(frames(m, 240, { light: true }), []);
    assert.equal(m.fighters[1].progress, 1);
});

test("计时归零时判定剩余生命，未经推进不会自行开场", () => {
    const m = duel();
    step(m, [], 0);
    assert.equal(m.time, 90);
    m.fighters[0].hp--;
    frames(m, 90 * 60);
    assert.equal(m.time, 0);
    assert.equal(m.winner, 1);
    assert.equal(m.phase, "roundEnd");
});

test("闪光突进有冷却，暗影突进能穿过轻拳", () => {
    assert.equal(STYLES.length, 5);
    const m = duel(3.6);
    assert.deepEqual(frames(m, 12, { special: true }), ["special", "hit"]);
    assert.ok(m.fighters[0].x > 0);
    frames(m, 60);
    assert.ok(m.fighters[0].specialCD > 0);
    assert.deepEqual(frames(m, 1, { special: true }), []);
    frames(m, 150);
    assert.deepEqual(frames(m, 1, { special: true }), ["special"]);
    const shadow = duel(1.45, [4, 1]);
    frames(shadow, 12, { special: true }, { light: true });
    assert.equal(shadow.fighters[0].hp, 100);
    assert.ok(shadow.fighters[1].hp < 100);
});

test("大地霸体能顶住普通攻击，地震无法命中跳起的目标", () => {
    const m = duel(1.45, [2, 0]);
    frames(m, 30, { special: true }, { light: true });
    assert.equal(m.fighters[0].action, "special");
    assert.ok(m.fighters[1].hp < m.fighters[0].hp);
    const n = duel(1.45, [2, 0]);
    frames(n, 30, { special: true }, { jump: true });
    assert.equal(n.fighters[1].hp, 100);
});

test("远程攻击按发射时的方向飞行，可侧移闪避，水流命中才回复", () => {
    const m = duel(4.5, [1, 0]);
    frames(m, 19, { special: true });
    assert.equal(m.shots.length, 1);
    frames(m, 60, {}, { z: 1 });
    assert.equal(m.fighters[1].hp, 100);
    assert.equal(m.shots.length, 0);
    const n = duel(5, [3, 0]);
    n.fighters[0].hp = 63;
    frames(n, 14, { special: true });
    assert.equal(n.fighters[0].hp, 63);
    frames(n, 60);
    assert.equal(n.fighters[0].hp, 69);
    assert.equal(n.fighters[1].hp, 90);
});

test("奥义需要满能量，训练模式无限能量、无限时间、木桩复原", () => {
    const m = duel(4);
    assert.deepEqual(frames(m, 1, { ultimate: true }), []);
    frames(m, 1);
    m.fighters[0].energy = 100;
    assert.deepEqual(frames(m, 24, { ultimate: true }), ["ultimate"]);
    assert.equal(m.fighters[0].energy, 0);
    assert.ok(m.shots[0].ultimate);
    const practice = createMatch({ mode: "training" });
    frames(practice, 60, { ultimate: true }, { dash: true });
    assert.ok(practice.fighters[1].hp < 80);
    assert.equal(practice.fighters[0].energy, 100);
    frames(practice, 120);
    assert.equal(practice.fighters[1].hp, 100);
    assert.equal(practice.time, 90);
});

test("五种奥义分别具备速度、范围、破防、回复和追踪优势", () => {
    const results = STYLES.map((_, style) => {
        const m = duel(10, [style, 0]);
        const [a, b] = m.fighters;
        a.hp = 60;
        a.energy = 100;
        frames(m, 24, { ultimate: true });
        const shot = m.shots[0];
        const events = frames(m, 90, {}, { block: style === 2, z: style === 4 ? 1 : 0 });
        return { shot, events, a, b };
    });
    const [flash, fire, ground, water, shadow] = results;
    assert.ok(results.slice(1).every(r => r.shot.move.speed < flash.shot.move.speed));
    assert.ok(results.every(r => r.shot.radius <= fire.shot.radius && r.b.hp >= fire.b.hp));
    assert.ok(ground.events.includes("break"));
    assert.equal(water.a.hp, 72);
    assert.ok(shadow.shot.fz > 0 && shadow.b.hp < 100);
});

test("三档电脑都能打完整场，相同种子在不同刷新率下判定一致", () => {
    for (const difficulty of [0, 1, 2]) {
        const m = createMatch({ difficulty, seed: 12 });
        for (let i = 0; i < 120 && m.phase !== "over"; i++) step(m, [], 1);
        assert.deepEqual(m.wins, [0, 2]);
    }
    const play = hz => {
        const m = createMatch({ seed: 54321 });
        for (let i = 0; i < 8 * hz; i++) step(m, [{ heavy: true }], 1 / hz);
        return [m.fighters, m.shots, m.time, m.wins];
    };
    assert.deepEqual(play(30), play(144));
});

test("破防硬直结束后恢复一半防御，不会被连续破防", () => {
    const m = duel();
    const b = m.fighters[1];
    b.guard = 10;
    frames(m, 1, {}, { block: true });
    frames(m, 7, {}, { block: true });
    assert.ok(frames(m, 20, { light: true }, { block: true }).includes("break"));
    assert.equal(b.guard, 0);
    frames(m, 60, {}, { block: true });
    assert.equal(b.action, "block");
    assert.equal(b.guard, 50);
    assert.ok(!frames(m, 20, { x: 1, light: true }, { block: true }).includes("break"));
});

test("一直按住轻击无法压制高手电脑，标准电脑也能取胜", () => {
    const wins = difficulty => {
        let n = 0;
        for (let seed = 1; seed <= 40; seed++) {
            const m = createMatch({ difficulty, seed: seed * 7919, styles: [0, seed % 5] });
            while (m.phase !== "over") {
                const { fx, fz } = m.fighters[0];
                step(m, [{ x: fx, z: fz, light: true }]);
            }
            n += m.winner === 0;
        }
        return n;
    };
    assert.ok(wins(2) <= 8);
    assert.ok(wins(1) <= 32);
});
