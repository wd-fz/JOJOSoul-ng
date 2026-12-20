import { FOES, SKILLS, RELICS, makeBattle, validBattle, attack, cast } from "./combat.mjs";
import { BOUNTIES, freshTrack, validTrack, trackAction } from "./journal.mjs";

export const MODES = [
    { name: "无限金币", hp: 1, atk: 1, free: true },
    { name: "简单", hp: .8, atk: .75 },
    { name: "普通", hp: 1, atk: 1 },
    { name: "坤难", hp: 1.22, atk: 1.2 },
    { name: "炼狱", hp: 1.5, atk: 1.45 },
    { name: "地狱", hp: 1.75, atk: 1.7 },
];
export const FINAL = 11;
export const HARBOR = 12;
export const DRAGON = 15;
export const ISLANDS = [
    { level: 2, story: "河灯停在巨蟹的钳间。拾起灯下的铜钥匙，循着雾中的钟声驶往沉船湾。" },
    { level: 5, story: "铜钥匙打开了船长的旧箱。航海日志的最后一页被撕走了，书脊里卡着一枝会唱歌的珊瑚。" },
    { level: 7, story: "女巫放开了困在珊瑚里的歌声。循着水手们的合唱，河灯漂进风暴中央。" },
    { level: 10, story: "海龙展开鳞片，露出失落的归航图。你把河灯挂在桅杆上，七十年后，幽帆终于驶回灯塔港。" },
];
export const DEPTHS = [
    { name: "近海", hp: 1, atk: 1 },
    { name: "暗流", hp: 1.32, atk: 1.18 },
    { name: "极渊", hp: 1.65, atk: 1.38 },
];
export const SUPPLIES = [
    { name: "靠岸休整", info: "恢复 35% 最大生命", heal: .35 },
    { name: "舰炮齐射", info: "下个敌人的生命减少 20%", hp: .8 },
    { name: "布设渔网", info: "下个敌人的攻击降低 25%", atk: .75 },
];
export const TURN_LIMIT = 12;
export const MAX_LEVEL = 30;
export const OXYGEN_SITES = [3, 5, 6, 7, 9];
export const SHOP = [
    { name: "长剑", info: "攻击力 +3", base: 100, step: 45, cap: 5 },
    { name: "战铠", info: "生命上限 +12，防御 +2", base: 100, step: 35, cap: 5 },
    { name: "魔法袍", info: "元素伤害 +8%", base: 160, step: 40, cap: 4 },
    { name: "药水", info: "恢复 40% 生命，每场限用一次", base: 50, cap: 5 },
];

export const ACHIEVEMENTS = [
    ["初次胜利", "击败第一个敌人", 50, s => s.kills > 0],
    ["怪物猎人", "累计赢得 10 场战斗", 150, s => s.kills >= 10],
    ["元素大师", "购买魔法袍", 80, s => s.gear[2] > 0],
    ["技能专家", "将一门技能升到 3 级", 100, s => s.hero.skills.includes(3)],
    ["技能收藏家", "掌握全部五门技能", 100, s => s.hero.skills.every(Boolean)],
    ["雪山征服者", "击败冰霜巨人", 80, s => s.wins[5]],
    ["遗迹之光", "击败暗影刺客", 80, s => s.wins[6]],
    ["风暴掌控者", "击败雷电元素", 80, s => s.wins[7]],
    ["神殿英雄", "击败青焰守卫", 120, s => s.wins[8]],
    ["等级大师", "达到 10 级", 150, s => s.level >= 10],
    ["世界拯救者", "在王座前赢得最终战", 300, s => s.wins[FINAL]],
    ["逆转时刻", "在最终战触发隐藏结局", 500, s => s.secret],
    ["踏遍大陆", "征服大陆十二个区域", 300, s => s.wins.slice(0, HARBOR).every(Boolean)],
    ["无尽勇者", "连续击败 5 波敌人", 250, s => s.best >= 5],
    ["初次出海", "击败潮甲巨蟹", 55, s => s.wins[HARBOR]],
    ["七十年后的归航", "找回海龙守护的归航图", 180, s => s.wins[DRAGON]],
    ["受人之托", "完成 4 项悬赏", 100, s => s.bounties.length >= 4],
    ["赏金猎人", "完成全部悬赏", 350, s => s.bounties.length === BOUNTIES.length],
    ["破浪者", "完成近海连战", 200, s => s.crossings[0]],
    ["深海领航员", "完成极渊连战", 500, s => s.crossings[2]],
];

const integer = (n, lo = 0, hi = Number.MAX_SAFE_INTEGER) =>
    Number.isSafeInteger(n) && n >= lo && n <= hi;

function record(s, ...lines) {
    s.log.push(...lines);
    s.log = s.log.slice(-60);
}

export function needed(level) {
    return 80 + 20 * (level - 1);
}

function attributes(level, [sword, armor, robe]) {
    return {
        maxHp: 100 + (level - 1) * 8 + armor * 12,
        atk: 12 + (level - 1) * 2 + sword * 3,
        def: armor * 2,
        bonus: robe * 8,
    };
}

export function newGame(mode = 2, name = "星行者") {
    if (!integer(mode, 0, MODES.length - 1)) throw new RangeError("未知难度");
    const s = {
        mode, name: name.trim().slice(0, 8) || "星行者",
        level: 1, exp: 0, gold: 100, points: 1, gear: [0, 0, 0],
        potions: 2, oxygen: mode === 5 ? 1 : 0, kills: 0,
        wins: FOES.map(() => 0), badges: [], wave: 0, best: 0, secret: false,
        bounties: [], crossings: DEPTHS.map(() => 0),
        hero: { hp: 100, ...attributes(1, [0, 0, 0]), skills: [1, 0, 0, 0, 0], relic: null },
        log: [],
    };
    prepare(s, 0);
    return s;
}

// 区域解锁检查实际击败的敌人，重复挑战同一区域不会解锁其他支线。
export function locked(s, stage) {
    if (stage >= HARBOR) {
        const { level } = ISLANDS[stage - HARBOR];
        if (stage > HARBOR && !s.wins[stage - 1]) return "击败" + FOES[stage - 1].name;
        return s.level < level ? `达到 ${level} 级` : "";
    }
    const required = { 3: 1, 4: 2, 6: 3, 7: 4, 9: 8, 10: 8, 11: 9 }[stage];
    if (required != null && !s.wins[required]) return "击败" + FOES[required].name;
    if (stage === 5 && s.level < 5) return "达到 5 级";
    if (stage === 8) {
        if (s.level < 7) return "达到 7 级";
        if (s.wins.slice(5, 8).filter(Boolean).length < 2) return "雪山、遗迹、高地三选二通关";
    }
    if (stage === 10 && s.level < 9) return "达到 9 级";
    if (stage === FINAL && !s.wins[10]) return "击败神圣护卫";
    return "";
}

export function encounter(mode, stage, wave = 0, voyage = null) {
    const { hp, atk } = MODES[mode];
    if (voyage) {
        const depth = DEPTHS[voyage.tier];
        const supply = SUPPLIES[voyage.choice];
        const leg = stage - HARBOR;
        const foe = FOES[stage];
        return makeBattle(stage,
            hp * (710 + 140 * leg) * depth.hp * (supply?.hp ?? 1) / foe.hp,
            atk * (34 + 4 * leg) * depth.atk * (supply?.atk ?? 1) / foe.atk);
    }
    if (!wave) return makeBattle(stage, hp, atk);
    const foe = FOES[stage];
    return makeBattle(stage, hp * (550 + wave * 95) / foe.hp, atk * (33 + wave * 4) / foe.atk);
}

export function loot(s, stage, wave = 0) {
    const first = !wave && !s.wins[stage];
    const level = stage >= HARBOR ? ISLANDS[stage - HARBOR].level : stage + 1;
    const base = 90 + (level - 1) * 15;
    return {
        gold: wave ? 110 + wave * 10 : first ? base : Math.floor(base / 2),
        exp: wave ? 140 + wave * 10 : first ? needed(level) : needed(level) / 2,
        oxygen: first && OXYGEN_SITES.includes(stage) ? 1 : 0,
        first,
    };
}

function prepare(s, stage, wave = 0, voyage = null) {
    const { hero } = s;
    s.wave = wave;
    s.voyage = voyage;
    s.track = wave || voyage ? null : freshTrack();
    s.phase = "ready";
    s.result = null;
    s.battle = encounter(s.mode, stage, wave, voyage);
    if (!voyage || stage === HARBOR) {
        s.potionUsed = false;
        hero.hp = wave > 1 ? Math.min(hero.maxHp, hero.hp + Math.ceil(hero.maxHp / 5)) : hero.maxHp;
    }
    const prefix = voyage ? DEPTHS[voyage.tier].name + "连战 · " : wave ? "无尽第 " + wave + " 波 · " : "";
    record(s, `${prefix}${FOES[stage].area} · 遭遇${FOES[stage].name}`);
}

export function travel(s, stage) {
    if (!integer(stage, 0, FOES.length - 1) || locked(s, stage)) return false;
    if (s.phase === "battle") record(s, "撤退，本场未获得奖励");
    prepare(s, stage);
    return true;
}

export function canStartRun(s) {
    if (s.voyage && s.phase === "victory" && s.battle.stage < DRAGON) return false;
    return s.phase !== "battle" && !((s.wave || s.voyage) && s.phase === "ready");
}

export function sailingLock(s, tier) {
    if (!s.wins[FINAL] || !s.wins[DRAGON]) return "先击败蚀月骑士和深渊海龙";
    if (tier && !s.crossings[tier - 1]) return "先通过" + DEPTHS[tier - 1].name;
    if (s.voyage && s.phase === "victory" && s.battle.stage < DRAGON) return "正在航行";
    return canStartRun(s) ? "" : "请先结束当前战斗";
}

export function sail(s, tier) {
    if (!integer(tier, 0, DEPTHS.length - 1) || sailingLock(s, tier)) return false;
    prepare(s, HARBOR, 0, { tier, turns: 0, choice: null });
    return true;
}

export function advance(s, choice) {
    if (!s.voyage || s.phase !== "victory" || s.battle.stage >= DRAGON ||
        !integer(choice, 0, SUPPLIES.length - 1)) return false;
    const { hero, voyage, battle } = s;
    const supply = SUPPLIES[choice];
    if (supply.heal) hero.hp = Math.min(hero.maxHp, hero.hp + Math.round(hero.maxHp * supply.heal));
    record(s, supply.name + " · " + supply.info);
    prepare(s, battle.stage + 1, 0, { tier: voyage.tier, turns: voyage.turns + battle.turn, choice });
    return true;
}

export function endless(s) {
    if (!s.wins[FINAL] || !canStartRun(s)) return false;
    const wave = s.phase === "victory" ? s.wave + 1 : 1;
    prepare(s, 3 + ((wave - 1) % 9), wave);
    return true;
}

function award(s) {
    ACHIEVEMENTS.forEach(([name, , bonus, unlocked], id) => {
        if (s.badges.includes(id) || !unlocked(s)) return;
        s.badges.push(id);
        s.gold += bonus;
        record(s, `成就「${name}」 · 金币 +${bonus}`);
    });
}

export function offer(s, id) {
    const item = SHOP[id];
    const rank = id === 3 ? s.potions : s.gear[id];
    const cost = MODES[s.mode].free ? 0 : item.base + rank * (item.step || 0);
    const level = id === 3 ? 1 : rank * 2 + (id === 2 ? 3 : 1);
    let reason = "";
    if (rank >= item.cap) reason = id === 3 ? "背包已满" : "已满级";
    else if (s.level < level) reason = `${level} 级开放`;
    else if (cost > s.gold) reason = "金币不足";
    return { rank, cost, reason };
}

export function buy(s, id) {
    if (!integer(id, 0, SHOP.length - 1) || s.result) return false;
    const { cost, reason } = offer(s, id);
    if (reason) return false;
    s.gold -= cost;
    if (id === 3) s.potions++;
    else {
        const hp = s.hero.maxHp;
        s.gear[id]++;
        Object.assign(s.hero, attributes(s.level, s.gear));
        s.hero.hp += s.hero.maxHp - hp;
    }
    record(s, `购入${SHOP[id].name} · 金币 −${cost}`);
    award(s);
    return true;
}

export function learn(s, id) {
    if (!integer(id, 0, SKILLS.length - 1) || s.result || !s.points || s.hero.skills[id] >= 3) return false;
    s.hero.skills[id]++;
    s.points--;
    record(s, `${SKILLS[id].name}提升至 ${s.hero.skills[id]} 级`);
    award(s);
    return true;
}

function ownsRelic(s, id) {
    return integer(id) && Object.hasOwn(RELICS, id) && s.wins[id] > 0;
}

export function equip(s, id) {
    if (s.phase !== "ready" || !ownsRelic(s, id)) return false;
    const remove = s.hero.relic === id;
    s.hero.relic = remove ? null : id;
    record(s, (remove ? "卸下" : "装备") + RELICS[id].name);
    return true;
}

function voyageLoot(s) {
    const { tier, turns } = s.voyage;
    const complete = s.battle.stage === DRAGON;
    const first = complete && !s.crossings[tier];
    if (complete) {
        const total = turns + s.battle.turn;
        s.crossings[tier] = first ? total : Math.min(s.crossings[tier], total);
        record(s, `${DEPTHS[tier].name}连战通关 · ${total} 回合`);
    }
    return {
        first, oxygen: 0,
        gold: complete ? (first ? 450 : 200) + 140 * tier : 0,
        exp: complete ? 500 + 180 * tier : 0,
    };
}

function finish(s, cause) {
    const { stage } = s.battle;
    const won = cause === "victory" || cause === "secret";
    s.phase = won ? "victory" : "defeat";
    s.result = { cause, level: s.level, badges: s.badges.length };
    if (!won) {
        record(s, cause === "timeout" ? "月蚀降临，时间耗尽" : "战斗失利");
        return;
    }
    const reward = s.voyage ? voyageLoot(s) : loot(s, stage, s.wave);
    Object.assign(s.result, reward);
    if (s.wave) s.best = Math.max(s.best, s.wave);
    else if (!s.voyage) s.wins[stage]++;
    s.kills++;
    s.gold += reward.gold;
    s.oxygen += reward.oxygen;
    s.exp += reward.exp;
    record(s, `击败${FOES[stage].name}` + (reward.gold ? ` · 金币 +${reward.gold} · 经验 +${reward.exp}` : ""));
    if (!s.voyage && reward.first && RELICS[stage]) record(s, "获得遗物 · " + RELICS[stage].name);
    if (!s.wave && !s.voyage && cause === "victory") {
        const id = BOUNTIES.findIndex((task, i) => !s.bounties.includes(i) && task.met(s));
        if (id >= 0) {
            s.result.bounty = id;
            s.bounties.push(id);
            s.gold += BOUNTIES[id].gold;
            record(s, `完成悬赏「${BOUNTIES[id].name}」 · 金币 +${BOUNTIES[id].gold}`);
        }
    }
    while (s.level < MAX_LEVEL && s.exp >= needed(s.level)) {
        s.exp -= needed(s.level);
        s.level++;
        if (s.level < 15) s.points++;
        Object.assign(s.hero, attributes(s.level, s.gear));
        s.hero.hp = s.hero.maxHp;
        record(s, `升至 ${s.level} 级，生命回满`);
    }
    if (s.level === MAX_LEVEL) s.exp = 0;
    award(s);
}

export function act(s, action, id) {
    if (s.result) return false;
    const { battle: b, hero } = s;
    let lines;
    if (action === "attack") lines = attack(b, hero, id);
    else if (action === "cast") lines = cast(b, hero, id);
    else if (action === "potion") {
        if (!s.potions || s.potionUsed || hero.hp === hero.maxHp) return false;
        const amount = Math.min(hero.maxHp - hero.hp, Math.round(hero.maxHp * .4));
        hero.hp += amount;
        s.potions--;
        s.potionUsed = true;
        lines = [`使用药水 · 恢复 ${amount} 点生命`];
    } else if (action === "oxygen") {
        if (s.wave || b.stage !== FINAL || s.oxygen < 5 || b.hp * 100 > b.maxHp * 33) return false;
        s.oxygen -= 5;
        s.secret = true;
        b.hp = 0;
        record(s, "纯氧驱散了月蚀");
        finish(s, "secret");
        return true;
    }
    if (!lines) return false;
    trackAction(s, action, id);
    s.phase = "battle";
    record(s, ...lines);
    if (!b.hp) finish(s, "victory");
    else if (!hero.hp) finish(s, "defeat");
    else if (!s.wave && b.stage === FINAL && b.turn > TURN_LIMIT) finish(s, "timeout");
    return true;
}

function validResult(s) {
    const { result: r, battle, hero, phase } = s;
    if (phase === "battle" || phase === "ready") {
        return r === null && battle.hp > 0 && hero.hp > 0;
    }
    if (!r || !integer(r.level, 1, s.level) || !integer(r.badges, 0, s.badges.length)) return false;
    if (phase === "defeat") {
        if (r.bounty !== undefined) return false;
        return battle.hp > 0 && ((r.cause === "defeat" && hero.hp === 0) ||
            (r.cause === "timeout" && !s.wave && battle.stage === FINAL && battle.turn > TURN_LIMIT));
    }
    if (phase !== "victory" || battle.hp || !hero.hp) return false;
    if (s.voyage && battle.stage === DRAGON &&
        !integer(s.crossings[s.voyage.tier], ISLANDS.length, s.voyage.turns + battle.turn)) return false;
    if (r.bounty !== undefined && (!s.bounties.includes(r.bounty) ||
        BOUNTIES[r.bounty].stage !== battle.stage || s.wave || s.voyage)) return false;
    if (r.cause !== "victory" && !(r.cause === "secret" && s.secret && !s.wave && battle.stage === FINAL)) return false;
    return integer(r.gold) && integer(r.exp) && integer(r.oxygen, 0, 1) && typeof r.first === "boolean";
}

// 初版五元素存档没有海域或悬赏数据。进行中的旧战斗从下一场才开始计算悬赏。
export function readSave(data) {
    if (Array.isArray(data?.wins) && data.wins.length === HARBOR &&
        !["crossings", "bounties", "voyage", "track"].some(key => Object.hasOwn(data, key))) {
        data = {
            ...data, wins: [...data.wins, ...ISLANDS.map(() => 0)],
            bounties: [], crossings: DEPTHS.map(() => 0), voyage: null,
            track: data.phase === "ready" && !data.wave ? freshTrack() : null,
        };
    }
    return validSave(data) ? data : null;
}

function validVoyage(s) {
    const { crossings, voyage, battle, wins } = s;
    if (!Array.isArray(crossings) || crossings.length !== DEPTHS.length ||
        !crossings.every((n, i) => n === 0 || (integer(n, ISLANDS.length) &&
            wins[FINAL] && wins[DRAGON] && (!i || crossings[i - 1])))) return false;
    if (voyage === null) return true;
    if (!voyage || s.wave || !wins[FINAL] || !wins[DRAGON] || battle.stage < HARBOR ||
        !integer(voyage.tier, 0, DEPTHS.length - 1) || (voyage.tier && !crossings[voyage.tier - 1])) return false;
    return battle.stage === HARBOR ? voyage.turns === 0 && voyage.choice === null :
        integer(voyage.turns, battle.stage - HARBOR) && integer(voyage.choice, 0, SUPPLIES.length - 1);
}

export function validSave(s) {
    if (!s || !integer(s.mode, 0, MODES.length - 1) ||
        typeof s.name !== "string" || !s.name.length || s.name.length > 8 ||
        !integer(s.level, 1, MAX_LEVEL) || !integer(s.exp, 0, needed(s.level) - 1) ||
        !integer(s.gold) || !integer(s.points, 0, 14) || !integer(s.potions, 0, 5) ||
        !integer(s.kills) || !integer(s.oxygen, 0, 6) || typeof s.secret !== "boolean" ||
        typeof s.potionUsed !== "boolean" || !integer(s.best) || !integer(s.wave, 0, s.best + 1) ||
        !validBattle(s.battle)) return false;
    const { hero, gear, wins, badges, battle } = s;
    if (!Array.isArray(gear) || gear.length !== 3 ||
        !gear.every((n, i) => integer(n, 0, SHOP[i].cap)) ||
        !Array.isArray(wins) || wins.length !== FOES.length || !wins.every(n => integer(n)) ||
        !validVoyage(s) || (s.track !== null && (s.voyage || s.wave || !validTrack(s.track))) ||
        !Array.isArray(s.bounties) || new Set(s.bounties).size !== s.bounties.length ||
        !s.bounties.every(i => integer(i, 0, BOUNTIES.length - 1) && wins[BOUNTIES[i].stage]) ||
        !Array.isArray(badges) || new Set(badges).size !== badges.length ||
        !badges.every(i => integer(i, 0, ACHIEVEMENTS.length - 1))) return false;
    const stats = attributes(s.level, gear);
    if (!hero || !Object.entries(stats).every(([k, v]) => hero[k] === v) ||
        (hero.relic !== null && !ownsRelic(s, hero.relic)) ||
        !integer(hero.hp, 0, stats.maxHp) || !Array.isArray(hero.skills) ||
        hero.skills.length !== SKILLS.length || !hero.skills.every(n => integer(n, 0, 3)) ||
        hero.skills.reduce((a, b) => a + b, 0) + s.points !== Math.min(15, s.level + 1)) return false;
    if (s.wave ? !wins[FINAL] || battle.stage !== 3 + ((s.wave - 1) % 9) : locked(s, battle.stage)) return false;
    const initial = encounter(s.mode, battle.stage, s.wave, s.voyage);
    if (initial.maxHp !== battle.maxHp || initial.atk !== battle.atk) return false;
    return validResult(s) && Array.isArray(s.log) && s.log.length <= 60 &&
        s.log.every(line => typeof line === "string" && line.length <= 160);
}
