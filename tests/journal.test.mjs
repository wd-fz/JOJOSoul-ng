import assert from "node:assert/strict";
import test from "node:test";
import {
    ELEMENTS, FOES, SKILLS, attack, cast, makeBattle,
} from "../web/expedition/combat.mjs";
import {
    NOTES, BOUNTIES, freshTrack, trackAction, validTrack,
} from "../web/expedition/journal.mjs";

// 14 级、满装备的普通难度角色。每次行动都经过真实的技能、相性和反击结算。
function replay(stage, steps, relic = null) {
    const hero = {
        hp: 264, maxHp: 264, atk: 53, def: 10, bonus: 32, skills: [3, 3, 3, 3, 3], relic,
    };
    const s = { battle: makeBattle(stage), hero, track: freshTrack(), potionUsed: false };
    for (const step of steps.split(" ")) {
        const element = ELEMENTS.indexOf(step);
        const spell = element < 0;
        const id = spell ? SKILLS.findIndex(k => k.name === step) : element;
        assert.ok((spell ? cast : attack)(s.battle, hero, id), FOES[stage].name + " · " + step);
        trackAction(s, spell ? "cast" : "attack", id);
        s.track = JSON.parse(JSON.stringify(s.track));
        assert.ok(validTrack(s.track));
    }
    return s;
}

const completed = s => BOUNTIES.filter(b => b.met(s)).map(b => b.stage);

test("每名敌人有独立图鉴，十二份悬赏均可在普通难度实战完成", () => {
    assert.equal(NOTES.length, FOES.length);
    assert.equal(new Set(NOTES).size, NOTES.length);
    assert.equal(BOUNTIES.length, 12);
    const routes = [
        [0, "水流 大地"],
        [1, "暗影 闪光"],
        [2, "大地 暗影 闪光"],
        [4, "水流 水流"],
        [5, "火焰 暗影 火焰", 5],
        [6, "火球术 大地 元素爆发 水流 时间减缓 火焰 火球术"],
        [8, "护盾 大地 元素爆发 水流 暗影 水流 火球术"],
        [11, "元素爆发 闪光 大地 火球术 水流 大地 水流 火球术 闪光 水流"],
        [12, "水流 火焰 闪光"],
        [13, "闪光 水流 闪光", 12],
        [14, "护盾 闪光 治疗术 大地 元素爆发 闪光 时间减缓 闪光 火球术 暗影"],
        [15, "护盾 大地 闪光 元素爆发 水流 暗影 火球术 火焰 大地 水流"],
    ];
    for (const [stage, steps, relic] of routes) {
        const s = replay(stage, steps, relic);
        assert.ok(s.hero.hp > 0);
        assert.equal(s.battle.hp, 0);
        assert.deepEqual(completed(s), [stage], FOES[stage].name);
    }
});

test("未击败、末击错误、用过禁用技能或缺少遗物均不算完成", () => {
    assert.deepEqual(completed(replay(0, "大地")), []);
    assert.deepEqual(completed(replay(0, "大地 火球术")), []);
    assert.deepEqual(completed(replay(1, "火球术 暗影")), []);
    assert.deepEqual(completed(replay(4, "护盾 水流 水流")), []);
    assert.deepEqual(completed(replay(5, "火焰 暗影 火焰")), []);
    assert.deepEqual(completed(replay(12, "火焰")), []);
    const dragon = replay(15, "护盾 大地 闪光 元素爆发 水流 暗影 火球术 火焰 大地 水流");
    dragon.potionUsed = true;
    assert.deepEqual(completed(dragon), []);
});

test("旧战斗不追补悬赏，损坏记录会被拒绝，纯氧结局不算击杀", () => {
    const fresh = freshTrack();
    assert.ok(validTrack(fresh));
    for (const damaged of [null, {}, { ...fresh, skills: [] }, { ...fresh, finish: "oxygen" },
        { ...fresh, finish: "attack" }, { ...fresh, finish: "cast" },
        { ...fresh, elements: [0, 1, 2, 3, -1] }, { ...fresh, skills: [0, 1, 2.5, 3, 4] }]) {
        assert.equal(validTrack(damaged), false);
    }
    const s = replay(11, "闪光");
    s.battle.hp = 0;
    trackAction(s, "oxygen");
    assert.deepEqual(completed(s), []);
    s.track = null;
    trackAction(s, "attack", 4);
    assert.deepEqual(completed(s), []);
    assert.deepEqual(freshTrack(), fresh);
});
