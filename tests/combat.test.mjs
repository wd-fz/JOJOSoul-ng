import assert from "node:assert/strict";
import test from "node:test";
import {
    ELEMENTS, FOES, SKILLS, attack, cast, intent, makeBattle, preview,
    skillLock, skillText, statuses, validBattle,
} from "../web/expedition/combat.mjs";

const recruit = () => ({
    hp: 100, maxHp: 100, atk: 12, def: 0, bonus: 0, skills: [1, 0, 0, 0, 0],
});

const veteran = () => ({
    hp: 220, maxHp: 220, atk: 40, def: 5, bonus: 20, skills: [3, 3, 3, 3, 3],
});

const copy = (obj) => JSON.parse(JSON.stringify(obj));

test("十六个区域均有可行的打断招式，难度系数独立影响生命与攻击", () => {
    assert.equal(FOES.length, 16);
    assert.deepEqual(ELEMENTS, ["火焰", "水流", "大地", "暗影", "闪光"]);
    for (const [stage, foe] of FOES.entries()) {
        const b = makeBattle(stage, 1.5, 1.25);
        assert.equal(b.maxHp, Math.round(foe.hp * 1.5));
        assert.equal(b.atk, Math.round(foe.atk * 1.25));
        assert.equal(validBattle(copy(b)), true);
        for (const form of [foe, ...(foe.forms ?? [])]) {
            assert.equal(form.multipliers.length, ELEMENTS.length);
            const charges = form.moves.filter((m) => m.counter !== null);
            assert.ok(charges.length);
            for (const move of charges) assert.ok(form.multipliers[move.counter] > 0);
        }
    }
});

test("首战可用技能起手，第二回合以大地打断，四回合取胜", () => {
    const b = makeBattle(0);
    const hero = recruit();
    assert.equal(intent(b).damage, 9);
    assert.ok(cast(b, hero, 0));
    assert.equal(b.turn, 1);
    assert.equal(hero.hp, hero.maxHp);
    assert.equal(b.hp, b.maxHp - 14);
    attack(b, hero, 0);
    assert.equal(intent(b).counter, 2);
    assert.equal(intent(b).damage, 18);
    assert.match(preview(b, hero, 2).hint, /打断/);
    assert.match(attack(b, hero, 2).join(), /打断/);
    assert.equal(hero.hp, 91);
    attack(b, hero, 4);
    assert.equal(b.exposed, true);
    assert.equal(skillLock(b, hero, 0), "");
    assert.equal(b.turn, 4);
    const hp = hero.hp;
    attack(b, hero, 0);
    assert.equal(b.hp, 0);
    assert.equal(hero.hp, hp);
    assert.equal(attack(b, hero, 2), false);
    assert.equal(cast(b, hero, 0), false);
});

test("护甲与元素适应各减半一次，切换元素后解除适应", () => {
    const hero = recruit();
    const b = makeBattle(1);
    assert.equal(preview(b, hero, 0).damage, 24);
    attack(b, hero, 0);
    assert.equal(b.armor, true);
    assert.equal(preview(b, hero, 0).damage, 6);
    assert.match(preview(b, hero, 0).hint, /减半/);
    assert.equal(preview(b, hero, 3).damage, 9);
    attack(b, hero, 3);
    assert.equal(b.armor, false);
    assert.equal(preview(b, hero, 0).damage, 24);
});

test("负倍率会给敌人回血但不溢出，火球术无视吸收且击杀不受反击", () => {
    const hero = recruit();
    const b = makeBattle(4);
    b.hp -= 10;
    const fire = preview(b, hero, 0);
    assert.equal(fire.damage, -24);
    assert.equal(fire.multiplier, -2);
    assert.match(attack(b, hero, 0).join(), /恢复 10/);
    assert.equal(b.hp, b.maxHp);
    b.hp = 10;
    hero.hp = 1;
    cast(b, hero, 0);
    assert.equal(b.hp, 0);
    assert.equal(hero.hp, 1);
});

test("防御、护盾和吸血都按实际损血结算，打断同时取消附加效果", () => {
    const hero = veteran();
    const b = makeBattle(2);
    assert.equal(intent(b, hero).damage, 9);
    cast(b, hero, 2);
    assert.equal(intent(b, hero).damage, 2);
    const hit = preview(b, hero, 1).damage;
    attack(b, hero, 1);
    assert.equal(hero.hp, 218);
    assert.equal(b.hp, b.maxHp - hit + 2);
    assert.equal(b.guard, 0);
    attack(b, hero, 2);
    assert.equal(b.exposed, true);
    const before = copy(hero);
    const expected = preview(b, hero, 4).damage;
    const hp = b.hp;
    attack(b, hero, 4);
    assert.deepEqual(hero, before);
    assert.equal(b.hp, hp - expected);
    assert.equal(b.exposed, false);
});

test("技能有等级、施放上限和冷却，非法操作不会消耗回合或改变对象", () => {
    const b = makeBattle(8);
    const hero = veteran();
    for (const [id, skill] of SKILLS.entries()) {
        for (let level = 1; level <= 3; level++) {
            assert.ok(skillText(id, level).includes(skill.power[level - 1]));
        }
    }
    assert.match(skillLock(b, recruit(), 2), /未学习/);
    assert.match(skillLock(b, hero, 1), /已满/);
    const original = copy([b, hero]);
    for (const invalid of [NaN, -1, 0.5, "0", null, 5]) {
        assert.equal(cast(b, hero, invalid), false);
        assert.equal(attack(b, hero, invalid), false);
    }
    assert.equal(cast(b, hero, 1), false);
    assert.deepEqual([b, hero], original);
    hero.hp--;
    cast(b, hero, 1);
    assert.equal(hero.hp, hero.maxHp);
    assert.equal(cast(b, hero, 0), false);
    for (let turn = 0; turn < SKILLS[1].cooldown; turn++) {
        assert.match(skillLock(b, hero, 1), /冷却/);
        attack(b, hero, 4);
    }
    assert.equal(skillLock(b, hero, 1), "");
});

test("元素爆发只覆盖两击，减缓能取消敌方出招，存读档不改变战果", () => {
    const hero = veteran();
    const b = makeBattle(10);
    cast(b, hero, 3);
    assert.equal(preview(b, hero, 0).damage, 104);
    attack(b, hero, 0);
    assert.equal(b.burstTurns, 1);
    cast(b, hero, 4);
    assert.equal(intent(b, hero).damage, 0);
    assert.equal(preview(b, hero, 1).damage, 121);
    assert.equal(validBattle(copy(b)), true);
    const [loaded, restored] = copy([b, hero]);
    const hp = hero.hp;
    assert.deepEqual(attack(b, hero, 1), attack(loaded, restored, 1));
    assert.deepEqual([b, hero], [loaded, restored]);
    assert.equal(b.armor, false);
    assert.equal(hero.hp, hp);
    assert.equal(b.burst + b.slow, 0);
    assert.equal(preview(b, hero, 0).damage, 58);
});

test("跨越首领阶段时先结算已预告的招式，再切换元素相性和意图", () => {
    const hero = veteran();
    const b = makeBattle(11);
    b.hp = Math.round(b.maxHp * 0.67);
    assert.equal(statuses(b)[0], "初蚀");
    const hit = intent(b, hero).damage;
    attack(b, hero, 1);
    assert.equal(hero.hp, hero.maxHp - hit);
    assert.equal(statuses(b)[0], "半蚀");
    assert.ok(preview(b, hero, 0).damage < 0);
    b.hp = Math.round(b.maxHp * 0.32);
    assert.equal(statuses(b)[0], "月全蚀");
    assert.ok(preview(b, hero, 4).multiplier > 2);
});

test("连续只用同一元素无法取胜，按意图选技能与元素能通过终局", () => {
    for (const id of ELEMENTS.keys()) {
        const b = makeBattle(11);
        const hero = veteran();
        for (let i = 0; i < 30 && b.hp && hero.hp; i++) {
            cast(b, hero, 0);
            attack(b, hero, id);
        }
        assert.equal(hero.hp, 0);
        assert.ok(b.hp > 0);
        assert.equal(attack(b, hero, id), false);
        assert.equal(cast(b, hero, 1), false);
    }
    const b = makeBattle(11);
    const hero = veteran();
    const phases = new Set();
    for (let i = 0; i < 30 && b.hp && hero.hp; i++) {
        phases.add(statuses(b)[0]);
        const charge = intent(b, hero).counter !== null;
        const skills = [
            ...(hero.hp < hero.maxHp * 0.67 ? [1] : []),
            ...(charge ? [] : [4]), 3, 0, ...(charge ? [] : [2]),
        ];
        skills.some((id) => cast(b, hero, id));
        if (!b.hp) break;
        const hits = ELEMENTS.map((_, id) => preview(b, hero, id).damage);
        const best = hits.indexOf(Math.max(...hits));
        const counter = intent(b, hero).counter;
        attack(b, hero, hits[best] >= b.hp ? best : (counter ?? best));
        assert.equal(validBattle(copy(b)), true);
    }
    assert.equal(phases.size, 3);
    assert.ok(hero.hp > 0);
    assert.equal(b.hp, 0);
});

test("战斗存档拒绝未知区域、越界数值、损坏冷却和相互矛盾的状态", () => {
    const b = makeBattle(0);
    assert.equal(validBattle(null), false);
    for (const change of [
        { stage: FOES.length }, { hp: -1 }, { maxHp: 5 }, { atk: "12" }, { turn: 0 },
        { skillUsed: 1 }, { lastElement: 5 }, { cooldowns: [0] },
        { cooldowns: [0, 7, 0, 0, 0] }, { guard: 20 }, { guard: 50, slow: 10 },
        { burst: 40 }, { burstTurns: 1 }, { exposed: true, armor: true },
    ]) assert.equal(validBattle({ ...b, ...change }), false);
});

test("霜心石打断回血、残影刃连用减罚、雷鸣角低血增伤，吸收不变", () => {
    const hero = { ...recruit(), relic: 5 };
    const b = makeBattle(0);
    attack(b, hero, 0);
    attack(b, hero, 2);
    assert.equal(hero.hp, 97);
    hero.relic = 6;
    assert.equal(preview(b, hero, 2).damage, 7);
    hero.relic = 7;
    hero.hp = 41;
    assert.equal(preview(b, hero, 0).damage, 22);
    hero.hp = 40;
    assert.equal(preview(b, hero, 0).damage, 28);
    assert.equal(preview(makeBattle(4), hero, 0).damage, -24);
});

test("巨蟹退潮怕火，涨潮吸水，使用闪光可打断巨钳并避免易伤", () => {
    const b = makeBattle(12);
    const hero = recruit();
    assert.ok(statuses(b).includes("退潮"));
    assert.equal(preview(b, hero, 0).damage, 26);
    attack(b, hero, 0);
    assert.ok(b.armor);
    assert.ok(statuses(b).includes("涨潮"));
    assert.equal(preview(b, hero, 1).damage, -12);
    assert.equal(preview(b, hero, 2).damage, 15);
    assert.equal(intent(b, hero).counter, 4);
    const hp = hero.hp;
    attack(b, hero, 4);
    assert.equal(hero.hp, hp);
    assert.equal(b.exposed, false);
    assert.ok(statuses(b).includes("退潮"));
});

test("船长吸收上次元素，打断方式随之改变且不影响另一个存档", () => {
    const hero = recruit();
    const water = makeBattle(13);
    const fire = makeBattle(13);
    attack(water, hero, 1);
    attack(fire, hero, 0);
    assert.ok(statuses(water).includes("吸收水流"));
    assert.equal(preview(water, hero, 1).damage, -12);
    assert.match(intent(water, hero).desc, /闪光可打断/);
    assert.match(intent(fire, hero).desc, /水流可打断/);
    const hp = hero.hp;
    assert.match(attack(water, hero, 4).join(), /打断了鬼火炮/);
    assert.equal(hero.hp, hp);
    assert.ok(preview(water, hero, 1).damage > 0);
    assert.ok(preview(water, hero, 4).damage < 0);
});

test("女巫的护甲每轮刷新，任何技能均可击碎且读档不重置", () => {
    const b = makeBattle(14);
    const hero = recruit();
    assert.equal(preview(b, hero, 3).damage, 14);
    assert.match(statuses(b).join(), /施法可破/);
    assert.ok(cast(b, hero, 0));
    assert.equal(preview(copy(b), hero, 3).damage, 28);
    assert.doesNotMatch(statuses(b).join(), /施法可破/);
    attack(b, hero, 3);
    assert.equal(preview(b, hero, 3).damage, -12);
    assert.equal(preview(b, hero, 0).damage, 14);
    assert.ok(validBattle(b));
});

test("海龙半血加快潮汐，跨阶段仍可按原预告打断龙息，读档不改变结果", () => {
    const b = makeBattle(15);
    const hero = veteran();
    assert.deepEqual(statuses(b), ["潜渊", "退潮"]);
    attack(b, hero, 0);
    assert.ok(statuses(b).includes("退潮"));
    b.hp = b.maxHp / 2 + 1;
    const hp = hero.hp;
    const before = copy(b);
    assert.equal(intent(b, hero).counter, 4);
    attack(b, hero, 4);
    assert.equal(hero.hp, hp);
    assert.equal(b.hp, before.hp - preview(before, hero, 4).damage);
    assert.deepEqual(statuses(b).slice(0, 2), ["狂澜", "退潮"]);
    const loaded = copy(b);
    const restored = copy(hero);
    attack(b, hero, 1);
    attack(loaded, restored, 1);
    assert.deepEqual(b, loaded);
    assert.deepEqual(hero, restored);
    assert.ok(statuses(b).includes("涨潮"));
    assert.equal(preview(b, hero, 1).multiplier, -2);
    assert.equal(preview(b, hero, 3).multiplier, 2.4);
});

test("潮甲片只在未施法时抵御反击，逆潮鳞只在切换元素时加成且不阻止吸收", () => {
    const hero = { ...recruit(), relic: 12 };
    const b = makeBattle(1);
    assert.equal(intent(b, hero).damage, 6);
    attack(b, hero, 0);
    assert.equal(hero.hp, 94);
    assert.equal(intent(b, hero).damage, 10);
    cast(b, hero, 0);
    assert.equal(intent(b, hero).damage, 13);
    attack(b, hero, 1);
    assert.equal(hero.hp, 81);

    const scales = { ...recruit(), relic: 15 };
    const tree = makeBattle(1);
    assert.equal(preview(tree, scales, 0).damage, 24);
    attack(tree, scales, 0);
    assert.equal(preview(tree, scales, 0).damage, 6);
    assert.equal(preview(tree, scales, 3).damage, 20);
    const crab = makeBattle(12);
    attack(crab, scales, 0);
    assert.equal(preview(crab, scales, 1).damage, -12);
});

test("各潮汐、阶段和上次元素组合下，蓄力预告都不会要求被吸收的元素", () => {
    const hero = veteran();
    for (const id of [12, 13, 14, 15]) {
        const b = makeBattle(id);
        for (const hp of [b.maxHp, Math.floor(b.maxHp / 2)]) {
            b.hp = hp;
            for (let turn = 1; turn <= 12; turn++) {
                b.turn = turn;
                for (const last of ELEMENTS.keys()) {
                    b.lastElement = last;
                    const { counter } = intent(b, hero);
                    if (counter !== null) {
                        const { damage, hint } = preview(b, hero, counter);
                        assert.ok(damage > 0);
                        assert.match(hint, /打断/);
                    }
                }
            }
        }
    }
});
