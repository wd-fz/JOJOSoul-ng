import test from "node:test";
import assert from "node:assert/strict";
import {
    MODES, FINAL, newGame, travel, locked, buy, learn, equip, act, loot,
    validSave, endless, MAX_LEVEL,
} from "../web/expedition/game.mjs";
import { intent, ELEMENTS, preview } from "../web/expedition/combat.mjs";

function check(s) {
    assert.ok(validSave(JSON.parse(JSON.stringify(s))), JSON.stringify(s));
}

// 只通过公开操作测试完整的成长路径。蓄力优先打断，能直接击杀则先击杀。
function fight(s, secret = false) {
    const { hero, battle: b } = s;
    for (let i = 0; i < 40 && !s.result; i++) {
        check(s);
        if (secret && act(s, "oxygen")) break;
        const charge = intent(b, hero).counter !== null;
        const priority = [
            ...(hero.hp < hero.maxHp * .66 ? [1] : []),
            ...(charge ? [] : [4]), 3, 0, ...(charge ? [] : [2]),
        ];
        priority.some(id => act(s, "cast", id));
        check(s);
        if (s.result || (secret && act(s, "oxygen"))) break;
        const hits = ELEMENTS.map((_, id) => preview(b, hero, id).damage);
        const best = hits.indexOf(Math.max(...hits));
        const counter = intent(b, hero).counter;
        act(s, "attack", hits[best] >= b.hp ? best : counter ?? best);
    }
    check(s);
    assert.equal(s.phase, "victory", s.log.slice(-8).join("\n"));
}

function campaign(mode = 2) {
    const s = newGame(mode);
    for (let stage = 0; stage <= FINAL; stage++) {
        assert.ok(travel(s, stage), "无法进入区域 " + stage);
        for (const id of [0, 2, 1]) buy(s, id);
        for (const id of [3, 4, 1, 2, 3, 3, 0, 0, 1, 4, 1, 4, 2, 2]) {
            if (s.hero.skills[id] < 3 && s.points) {
                if (!s.hero.skills.every(Boolean) && s.hero.skills[id]) continue;
                learn(s, id);
            }
        }
        if (stage < FINAL) fight(s);
    }
    return s;
}

test("开局自由选区，按实际战绩解锁支线，撤退不发奖励", () => {
    const s = newGame();
    assert.ok(travel(s, 2));
    act(s, "attack", 4);
    assert.ok(travel(s, 1));
    assert.equal(s.kills, 0);
    assert.equal(s.gold, 100);
    for (let i = 0; i < 4; i++) {
        travel(s, 1);
        fight(s);
    }
    assert.equal(locked(s, 3), "");
    assert.ok(locked(s, 4));
    assert.ok(locked(s, 6));
    assert.equal(travel(s, 11), false);
    assert.equal(s.badges.filter(n => n === 0).length, 1);
    assert.equal(loot(s, 1).exp, 50);
});

test("购物与技能点受金币、等级和上限约束，药水每场限用一次", () => {
    const s = newGame();
    assert.ok(buy(s, 0));
    assert.equal(s.hero.atk, 15);
    assert.equal(buy(s, 1), false);
    assert.ok(learn(s, 1));
    assert.equal(learn(s, 2), false);
    assert.equal(act(s, "potion"), false);
    act(s, "attack", 0);
    assert.ok(act(s, "potion"));
    act(s, "attack", 1);
    assert.equal(act(s, "potion"), false);
    assert.equal(s.potions, 1);
    check(s);
    const free = newGame(0);
    assert.ok(buy(free, 1));
    assert.equal(free.gold, 100);
    assert.equal(buy(free, 2), false);
    assert.equal(buy(free, 1), false);
    assert.equal(free.hero.maxHp, 112);
    assert.equal(free.hero.def, 2);
});

test("六档难度、战败重试、非法动作与无尽门槛", () => {
    const modes = MODES.map((_, i) => newGame(i));
    for (const s of modes) check(s);
    assert.equal(modes[5].oxygen, 1);
    assert.equal(modes.length, 6);
    const s = modes[5];
    assert.ok(s.battle.hp > modes[2].battle.hp);
    assert.equal(endless(s), false);
    for (let n = 0; n < 10 && !s.result; n++) act(s, "attack", 3);
    assert.equal(s.phase, "defeat");
    check(s);
    assert.equal(act(s, "cast", 0), false);
    assert.ok(travel(s, 0));
    assert.equal(s.hero.hp, s.hero.maxHp);
    for (const id of [-1, null, 50, 1.5]) {
        const initial = structuredClone(s);
        for (const f of [travel, buy, learn]) assert.equal(f(s, id), false);
        assert.equal(act(s, "attack", id), false);
        assert.deepEqual(s, initial);
    }
});

test("普通模式完成十二个地区、两种结局和无尽波次，奖励只结算一次", () => {
    const s = campaign();
    assert.equal(s.oxygen, 5);
    assert.equal(act(s, "oxygen"), false);
    fight(s, true);
    assert.equal(s.secret, true);
    assert.equal(s.oxygen, 0);
    const done = structuredClone(s);
    assert.equal(act(s, "attack", 0), false);
    assert.deepEqual(s, done);
    assert.ok(travel(s, FINAL));
    fight(s);
    assert.equal(s.result.cause, "victory");
    assert.ok(s.wins.every(Boolean));
    assert.ok(endless(s));
    assert.equal(endless(s), false);
    fight(s);
    assert.equal(s.best, 1);
    const prev = s.battle.maxHp;
    assert.ok(endless(s));
    assert.equal(s.wave, 2);
    assert.ok(s.battle.maxHp > prev);
    assert.ok(travel(s, 0));
    assert.equal(s.wave, 0);
    assert.equal(s.best, 1);
    check(s);
});

test("王座倒计时、存档验证与等级上限", () => {
    const s = campaign(1);
    s.battle.turn = 12;
    act(s, "attack", 3);
    assert.equal(s.result.cause, "timeout");
    check(s);
    for (const changes of [null, { mode: 22 }, { wins: [] }, { points: -1 },
        { hero: {} }, { battle: {} }, { log: [null] }, { gear: [20, 0, 0] },
        { level: MAX_LEVEL + 1 }, { phase: "victory" }, { result: null },
        { badges: [0, 0] }, { battle: { ...s.battle, maxHp: 1 } }]) {
        assert.equal(validSave(changes && { ...s, ...changes }), false);
    }
});

test("高难度开局即使不购物、不施法也能靠切换元素通过", () => {
    for (const mode of [3, 4, 5]) {
        const s = newGame(mode);
        for (const element of [0, 2, 0, 4, 2, 0, 4, 2, 0]) {
            if (s.result) break;
            assert.ok(act(s, "attack", element));
        }
        assert.equal(s.phase, "victory");
        check(s);
    }
});

test("地狱难度不重复练级，最后一回合也能常规击败首领", () => {
    const s = campaign(5);
    assert.equal(s.level, 12);
    const spells = [3, 4, 0, 1, 2, 3, 0, 4, 2, 1, 3, 0];
    const elements = [4, 0, 4, 0, 1, 1, 2, 1, 4, 1, 4, 1];
    for (const [i, id] of spells.entries()) {
        assert.ok(act(s, "cast", id));
        if (i === 4) assert.ok(act(s, "potion"));
        check(s);
        assert.ok(act(s, "attack", elements[i]));
        check(s);
    }
    assert.equal(s.result.cause, "victory");
    assert.equal(s.battle.turn, 12);
});

test("遗物由支线首胜解锁，战前可以更换，战斗中不能更改", () => {
    const fresh = newGame();
    assert.equal(equip(fresh, 5), false);
    fresh.hero.relic = 5;
    assert.equal(validSave(fresh), false);
    const s = campaign();
    assert.equal(equip(s, 3), false);
    assert.ok(equip(s, 5));
    assert.ok(equip(s, 6));
    assert.equal(s.hero.relic, 6);
    assert.ok(equip(s, 6));
    assert.equal(s.hero.relic, null);
    assert.ok(equip(s, 7));
    assert.ok(act(s, "cast", 0));
    assert.equal(equip(s, 5), false);
    assert.equal(s.hero.relic, 7);
    check(s);
});
