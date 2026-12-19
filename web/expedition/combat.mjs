// 元素和技能的顺序也是存档、战斗快捷键使用的编号。
export const ELEMENTS = ["火焰", "水流", "大地", "暗影", "闪光"];

// 遗物以掉落地区的编号标识。只有战前能更换，战斗过程中效果始终与预告一致。
export const RELICS = {
    5: { name: "霜心石", info: "成功打断反击时，恢复 6% 最大生命", icon: 1 },
    6: { name: "残影刃", info: "连用同一元素保留 75% 伤害", icon: 3 },
    7: { name: "雷鸣角", info: "生命不超过 40% 时，元素伤害提高 30%", icon: 4 },
    12: { name: "潮甲片", info: "本回合未施法时，受到的反击伤害减少 20%", icon: 7 },
    15: { name: "逆潮鳞", info: "切换元素时无视护甲并增伤 10%，首击无效", icon: 8 },
};

export const SKILLS = [
    { name: "火球术", cooldown: 3, power: [120, 160, 200] },
    { name: "治疗术", cooldown: 4, power: [18, 25, 32] },
    { name: "护盾", cooldown: 3, power: [50, 65, 80] },
    { name: "元素爆发", cooldown: 5, power: [40, 60, 80] },
    { name: "时间减缓", cooldown: 6, power: [10, 20, 30] },
];

export function skillText(id, level) {
    const power = SKILLS[id].power[level - 1];
    return [
        `造成攻击力 ${power}% 的伤害，无视抗性与护甲`,
        `恢复最大生命的 ${power}%`,
        `本回合受到的伤害减少 ${power}%`,
        `接下来两次元素攻击伤害提高 ${power}%`,
        `敌人本回合无法行动，元素攻击伤害提高 ${power}%`,
    ][id];
}

// counter 为可打断蓄力的元素，未打断时附带效果与攻击一同结算。
function move(label, power, counter = null, effect = "") {
    return { label, power, counter: counter === null ? null : ELEMENTS.indexOf(counter), effect };
}

const effects = {
    armor: "下回合敌方护甲减伤 50%",
    exposed: "下回合敌方攻击提高 50%",
    drain: "敌人按实际伤害吸血",
};

export const FOES = [
    {
        name: "幽影狼", area: "暮色断桥", hp: 84, atk: 9,
        multipliers: [1.8, 1, 0.8, 0.5, 1.5],
        moves: [
            move("撕咬", 1),
            move("飞扑", 2, "大地"),
            move("裂爪", 0.8, null, "exposed"),
        ],
    },
    {
        name: "树妖", area: "丛林", hp: 120, atk: 11,
        multipliers: [2, 0.5, 0.5, 1.5, 1.1],
        moves: [
            move("树皮硬化", 0.6, null, "armor"),
            move("藤鞭", 1.2),
            move("汲取", 1.5, "暗影", "drain"),
        ],
    },
    {
        name: "吸血鬼", area: "山洞", hp: 158, atk: 14,
        multipliers: [1.3, 0.5, 0.5, 1.5, 2.1],
        moves: [
            move("血牙", 1, null, "drain"),
            move("蝠群", 0.8, null, "exposed"),
            move("夜狩", 1.6, "闪光", "drain"),
        ],
    },
    {
        name: "沼泽怪", area: "腐化之地", hp: 190, atk: 16,
        multipliers: [0.3, 1.5, 2.5, 1.5, 0.1],
        moves: [
            move("泥沼", 0.9, null, "exposed"),
            move("毒潮", 1.6, "水流"),
            move("吞噬", 1, null, "drain"),
        ],
    },
    {
        name: "熔岩巨像", area: "熔岩地下城", hp: 240, atk: 20,
        multipliers: [-2, 2.5, 1.5, 0.5, 0.1],
        moves: [
            move("震地", 1.1),
            move("岩甲", 0.7, null, "armor"),
            move("火山喷发", 2.2, "水流"),
        ],
    },
    {
        name: "冰霜巨人", area: "雪山", hp: 300, atk: 24,
        multipliers: [3, -1.5, 0.8, 1.2, 0.5],
        moves: [
            move("冰锤", 1.2),
            move("雪崩", 1.8, "大地", "exposed"),
            move("冰壁", 0.8, null, "armor"),
        ],
    },
    {
        name: "暗影刺客", area: "暗影遗迹", hp: 320, atk: 28,
        multipliers: [0.5, 0.5, 0.5, -2, 3],
        moves: [
            move("标记", 0.6, null, "exposed"),
            move("背刺", 1.5, "闪光"),
            move("双刃", 1.3),
        ],
    },
    {
        name: "雷电元素", area: "风暴高地", hp: 375, atk: 30,
        multipliers: [1, 2, 0.3, 1.5, -1.8],
        moves: [
            move("连锁闪电", 1.2),
            move("雷暴", 1.9, "大地"),
            move("电离", 0.8, null, "exposed"),
            move("电弧", 1),
        ],
    },
    {
        name: "青焰守卫", area: "古代神殿", hp: 450, atk: 33,
        multipliers: [-1, 1.8, 2, 0.5, 1.2],
        moves: [
            move("架盾", 0.8, null, "armor"),
            move("焰刃", 1.4),
            move("重盾冲锋", 1.8, "暗影", "armor"),
        ],
    },
    {
        name: "猩红术士", area: "时空裂隙", hp: 530, atk: 36,
        multipliers: [0.8, 1.5, 0.8, -2.5, 2.3],
        moves: [
            move("血咒", 1, null, "drain"),
            move("禁书", 1.2, "火焰", "exposed"),
            move("时空扭曲", 1.2),
            move("血祭", 1.6, "闪光", "drain"),
        ],
    },
    {
        name: "神圣护卫", area: "天国前哨", hp: 640, atk: 40,
        multipliers: [1.2, 1.2, 1.2, 0.1, 2.5],
        moves: [
            move("裁决", 1.2),
            move("圣盾", 0.9, null, "armor"),
            move("天罚", 2.1, "大地"),
            move("光枪", 1.1),
        ],
    },
    {
        name: "蚀月骑士", area: "月蚀王座", hp: 1080, atk: 44,
        form: "初蚀", multipliers: [1.6, 1.2, 0.8, -1, 1.8],
        moves: [
            move("月刃", 1),
            move("冲锋", 1.8, "大地"),
            move("银甲", 0.9, null, "armor"),
        ],
        // 从最低血量向上匹配。转阶段会改变元素相性和招式循环。
        forms: [
            {
                form: "月全蚀", threshold: 33, multipliers: [0.7, 1.5, 1, -2, 2.3],
                moves: [
                    move("断月", 1.6),
                    move("黑潮", 2.2, "闪光", "drain"),
                    move("月陨", 1.4, null, "exposed"),
                ],
            },
            {
                form: "半蚀", threshold: 66, multipliers: [-1.5, 2, 1.6, 1.2, 0.4],
                moves: [
                    move("燃月", 1.3),
                    move("蚀心", 1, null, "drain"),
                    move("熔甲", 2, "水流", "exposed"),
                ],
            },
        ],
    },
    {
        name: "潮甲巨蟹", area: "灯塔港", hp: 145, atk: 13,
        trait: "退潮怕火，涨潮吸水。用闪光打断巨钳，避开易伤。",
        multipliers: [2.2, 0.6, 1, 1.2, 1.4],
        tide: { turns: 1, multipliers: [0.5, -1, 2.5, 1, 1.4] },
        moves: [
            move("缩壳", 0.7, null, "armor"),
            move("巨钳", 1.8, "闪光", "exposed"),
        ],
    },
    {
        name: "幽帆船长", area: "沉船湾", hp: 285, atk: 23,
        trait: "吸收上次用过的元素。用水流打断鬼火炮，水流被吸收时改用闪光。",
        multipliers: [1.7, 1.5, 0.7, 0.5, 2.2],
        echo: true,
        moves: [
            move("钩索", 0.7, null, "exposed"),
            move("鬼火炮", 1.7, "水流", "drain"),
            move("弯刀", 1.2),
        ],
    },
    {
        name: "珊瑚女巫", area: "珊瑚圣所", hp: 420, atk: 30,
        trait: "每回合施法可击碎当轮护甲。退潮弱暗影，涨潮弱火焰。",
        multipliers: [1.4, -1, 1, 2.3, 0.5],
        tide: { turns: 1, multipliers: [2.3, 0.6, 1.4, -1, 1.2] },
        spellWard: true,
        moves: [
            move("夺魂歌", 0.9, null, "drain"),
            move("荆冠", 2, "大地", "exposed"),
            move("碎晶", 1.3),
            move("迷雾", 1.7, "闪光", "drain"),
        ],
    },
    {
        name: "深渊海龙", area: "风暴之眼", hp: 780, atk: 39,
        trait: "潮汐每两回合交替，半血后每回合交替。打断龙息可阻止吸血。",
        form: "潜渊", multipliers: [2.2, -1.5, 1, 0.6, 1.5],
        tide: { turns: 2, multipliers: [-1.5, 0.6, 2.2, 1.5, 1] },
        moves: [
            move("摆尾", 1.1),
            move("龙息", 1.8, "闪光", "drain"),
            move("鳞盾", 0.8, null, "armor"),
            move("漩涡", 1.9, "暗影", "exposed"),
        ],
        forms: [{
            form: "狂澜", threshold: 50, multipliers: [1, 2.4, 1.3, -2, 1.6],
            tide: { turns: 1, multipliers: [1.4, -2, 1.3, 2.4, 0.7] },
            moves: [
                move("裂海", 1.2, null, "exposed"),
                move("龙息", 2, "大地", "drain"),
                move("撕咬", 1.4),
                move("覆舟", 2.1, "火焰"),
            ],
        }],
    },
];

export function makeBattle(stage, hpScale = 1, atkScale = 1) {
    const foe = FOES[stage];
    const maxHp = Math.max(1, Math.round(foe.hp * hpScale));
    return {
        stage, turn: 1, hp: maxHp, maxHp,
        atk: Math.max(1, Math.round(foe.atk * atkScale)),
        cooldowns: SKILLS.map(() => 0), skillUsed: false, lastElement: -1,
        guard: 0, slow: 0, burst: 0, burstTurns: 0, armor: false, exposed: false,
    };
}

function form(b) {
    const foe = FOES[b.stage];
    return foe.forms?.find((f) => b.hp * 100 <= b.maxHp * f.threshold) ?? foe;
}

// 潮汐按战斗总回合推进。首领转阶段会改变潮速，读档后可直接重算。
function highTide(b, phase) {
    return phase.tide && Math.floor((b.turn - 1) / phase.tide.turns) % 2 === 1;
}

function affinity(b, phase, id) {
    if (phase.echo && b.lastElement === id) return -1;
    return (highTide(b, phase) ? phase.tide : phase).multipliers[id];
}

function armored(b, phase) {
    return b.armor || (phase.spellWard && !b.skillUsed);
}

export function intent(b, hero) {
    const { moves, echo } = form(b);
    const action = moves[(b.turn - 1) % moves.length];
    if (b.slow) {
        return { label: action.label, damage: 0, counter: null, effect: "", desc: "时间减缓，跳过反击" };
    }
    const counter = echo && action.counter === b.lastElement ? ELEMENTS.indexOf("闪光") : action.counter;
    const raw = Math.round(b.atk * action.power * (b.exposed ? 1.5 : 1));
    const afterDefense = Math.max(0, raw - (hero?.def ?? 0));
    const shell = hero?.relic === 12 && !b.skillUsed;
    const damage = Math.round(afterDefense * (100 - b.guard) / 100 * (shell ? 0.8 : 1));
    const details = [];
    if (counter !== null) details.push(`${ELEMENTS[counter]}可打断`);
    if (action.effect) details.push(effects[action.effect]);
    if (shell) details.push("潮甲片 −20%");
    return { ...action, counter, damage, desc: details.join("，") || "普通攻击" };
}

export function preview(b, hero, elementId) {
    const phase = form(b);
    const multiplier = affinity(b, phase, elementId);
    const hints = [];
    // 负倍率直接为敌人恢复生命，护甲、连用惩罚与增伤不参与吸收。
    if (multiplier < 0) {
        return { multiplier, damage: Math.round(hero.atk * multiplier), hint: "吸收回血" };
    }
    let damage = hero.atk * multiplier * (100 + hero.bonus) / 100;
    if (b.lastElement === elementId) {
        damage *= hero.relic === 6 ? 0.75 : 0.5;
        hints.push(hero.relic === 6 ? "残影刃 · 保留 75%" : "连用减半");
    }
    if (hero.relic === 15 && b.lastElement >= 0 && b.lastElement !== elementId) {
        damage *= 1.1;
        hints.push("逆潮鳞 · 穿甲 +10%");
    } else if (armored(b, phase)) {
        damage *= 0.5;
        hints.push("护甲减半");
    }
    damage *= (100 + b.burst + b.slow) / 100;
    if (hero.relic === 7 && hero.hp * 5 <= hero.maxHp * 2) {
        damage *= 1.3;
        hints.push("雷鸣角 +30%");
    }
    if (intent(b, hero).counter === elementId) {
        hints.push(hero.relic === 5 ? "打断并回血" : "打断反击");
    }
    return { damage: Math.max(1, Math.round(damage)), multiplier, hint: hints.join(" · ") };
}

export function skillLock(b, hero, id) {
    if (!Number.isInteger(id) || !SKILLS[id]) return "无效技能";
    if (b.hp <= 0 || hero.hp <= 0) return "战斗结束";
    if (!hero.skills[id]) return "未学习";
    if (b.cooldowns[id]) return `冷却 ${b.cooldowns[id]} 回合`;
    if (b.skillUsed) return "本回合已释放技能";
    if (id === 1 && hero.hp >= hero.maxHp) return "生命已满";
    return "";
}

export function cast(b, hero, id) {
    if (skillLock(b, hero, id)) return false;
    const { name, cooldown, power } = SKILLS[id];
    const pct = power[hero.skills[id] - 1];
    b.skillUsed = true;
    b.cooldowns[id] = cooldown;
    if (id === 0) {
        const hit = Math.min(b.hp, Math.round(hero.atk * pct / 100));
        b.hp -= hit;
        return [`${name}造成 ${hit} 点真实伤害`];
    }
    if (id === 1) {
        const heal = Math.min(hero.maxHp - hero.hp, Math.round(hero.maxHp * pct / 100));
        hero.hp += heal;
        return [`${name}恢复 ${heal} 点生命`];
    }
    if (id === 2) b.guard = pct;
    if (id === 3) {
        b.burst = pct;
        b.burstTurns = 2;
    }
    if (id === 4) b.slow = pct;
    return [`${name} · ${skillText(id, hero.skills[id])}`];
}

export function attack(b, hero, elementId) {
    if (b.hp <= 0 || hero.hp <= 0) return false;
    if (!Number.isInteger(elementId) || !ELEMENTS[elementId]) return false;
    // 先锁定预告招式，使本次攻击触发的阶段变化不改变已显示的反击。
    const action = intent(b, hero);
    const { damage } = preview(b, hero, elementId);
    const name = ELEMENTS[elementId];
    const before = b.hp;
    b.hp = Math.min(b.maxHp, Math.max(0, b.hp - damage));
    const log = [damage < 0
        ? `${name}被吸收，敌人恢复 ${b.hp - before} 点生命`
        : `${name}造成 ${before - b.hp} 点伤害`];
    b.lastElement = elementId;
    b.armor = false;
    b.exposed = false;
    if (b.hp === 0) return log;

    if (b.slow) {
        log.push("时间减缓，敌人无法行动");
    } else if (action.counter === elementId) {
        log.push(`${name}打断了${action.label}！`);
        if (hero.relic === 5) {
            const heal = Math.min(hero.maxHp - hero.hp, Math.round(hero.maxHp * .06));
            hero.hp += heal;
            if (heal) log.push(`霜心石恢复 ${heal} 点生命`);
        }
    } else {
        const hit = Math.min(hero.hp, action.damage);
        hero.hp -= hit;
        log.push(`${action.label}造成 ${hit} 点伤害`);
        b.armor = action.effect === "armor";
        b.exposed = action.effect === "exposed";
        if (action.effect === "drain") {
            const heal = Math.min(b.maxHp - b.hp, hit);
            b.hp += heal;
            log.push(`敌人吸取 ${heal} 点生命`);
        }
    }

    b.guard = 0;
    b.slow = 0;
    if (b.burstTurns > 0) {
        b.burstTurns--;
        if (!b.burstTurns) b.burst = 0;
    }
    b.skillUsed = false;
    b.cooldowns = b.cooldowns.map((n) => Math.max(0, n - 1));
    if (hero.hp > 0) b.turn++;
    return log;
}

export function statuses(b) {
    const active = [];
    const current = form(b);
    if (current.form) active.push(current.form);
    if (current.tide) active.push(highTide(b, current) ? "涨潮" : "退潮");
    if (current.echo && b.lastElement >= 0) {
        active.push(`吸收${ELEMENTS[b.lastElement]}`);
    } else if (affinity(b, current, b.lastElement) > 0) {
        active.push(`适应${ELEMENTS[b.lastElement]}`);
    }
    if (armored(b, current)) active.push(current.spellWard ? "敌甲 50% · 施法可破" : "敌方护甲 50%");
    if (b.exposed) active.push("易伤 +50%");
    if (b.guard) active.push(`护盾 −${b.guard}%`);
    if (b.burst) active.push(`爆发 +${b.burst}% · ${b.burstTurns}击`);
    if (b.slow) active.push("时间减缓");
    return active;
}

function integer(value, min, max = Number.MAX_SAFE_INTEGER) {
    return Number.isSafeInteger(value) && value >= min && value <= max;
}

export function validBattle(b) {
    if (!b || !integer(b.stage, 0, FOES.length - 1)) return false;
    if (!integer(b.maxHp, 1) || !integer(b.hp, 0, b.maxHp)) return false;
    if (!integer(b.atk, 1) || !integer(b.turn, 1)) return false;
    if (!integer(b.lastElement, -1, ELEMENTS.length - 1)) return false;
    if (typeof b.skillUsed !== "boolean" || typeof b.armor !== "boolean" ||
        typeof b.exposed !== "boolean" || (b.armor && b.exposed)) return false;
    if (!Array.isArray(b.cooldowns) || b.cooldowns.length !== SKILLS.length) return false;
    if (!SKILLS.every((s, i) => integer(b.cooldowns[i], 0, s.cooldown))) return false;
    for (const [id, power] of [[2, b.guard], [3, b.burst], [4, b.slow]]) {
        if (power !== 0 && !SKILLS[id].power.includes(power)) return false;
    }
    if (!integer(b.burstTurns, 0, 2) || Boolean(b.burstTurns) !== Boolean(b.burst)) return false;
    // 刚释放的技能具有完整冷却。护盾与减缓只持续本回合，爆发多持续一击。
    const castNow = (id) => b.cooldowns[id] === SKILLS[id].cooldown;
    const used = SKILLS.filter((_, id) => castNow(id));
    if (used.length !== Number(b.skillUsed)) return false;
    if (Boolean(b.guard) !== castNow(2) || Boolean(b.slow) !== castNow(4)) return false;
    return b.burstTurns === Math.max(0, 2 - (SKILLS[3].cooldown - b.cooldowns[3]));
}
