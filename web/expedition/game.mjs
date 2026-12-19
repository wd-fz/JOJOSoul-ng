// 卡牌 ID 同时用于插画和存档。效果与牌面说明共用同一份数值。
const rules = [
    { name: "烈焰斩", cost: 1, damage: 9 },
    { name: "寒钢盾", cost: 1, block: 9 },
    { name: "紫电", cost: 2, damage: 15, weak: 6 },
    { name: "森之息", cost: 1, heal: 7 },
    { name: "星芒", cost: 0, damage: 5, pierce: true },
    { name: "陨火", cost: 2, damage: 26 },
    { name: "霜晶", cost: 1, damage: 5, block: 9 },
    { name: "暗涡", cost: 2, damage: 14, heal: 7 },
    { name: "时砂", cost: 0, energy: 1 },
];

export const CARDS = rules.map((card) => {
    const lines = [];
    if (card.damage) lines.push(`造成 ${card.damage} 点伤害`);
    if (card.block) lines.push(`获得 ${card.block} 点格挡`);
    if (card.weak) lines.push(`本回合敌攻 −${card.weak}`);
    if (card.heal) lines.push(`恢复 ${card.heal} 点生命`);
    if (card.pierce) lines.push("无视敌方护盾");
    if (card.energy) lines.push(`恢复 ${card.energy} 点能量`, "不超过上限");
    return { name: card.name, cost: card.cost, desc: lines.join("\n") };
});

function move(label, damage, block = 0) {
    return { label, damage, block };
}

export const FOES = [
    {
        name: "幽影狼", area: "暮色断桥", hp: 56,
        moves: [move("撕咬", 9), move("潜伏", 5, 5), move("扑杀", 14)],
    },
    {
        name: "青焰守卫", area: "青藤遗迹", hp: 65,
        moves: [move("架盾", 7, 9), move("焰刃", 19), move("盾击", 12, 4)],
    },
    {
        name: "猩红术士", area: "绯红书库", hp: 82,
        moves: [move("血咒", 17), move("结界", 6, 12), move("焚书", 22)],
    },
    {
        name: "熔岩巨像", area: "熔岩废墟", hp: 96,
        moves: [move("震地", 17, 6), move("岩甲", 12, 10), move("崩裂", 26)],
    },
    {
        name: "蚀月骑士", area: "月蚀王座", hp: 120,
        moves: [move("月刃", 21), move("夜幕", 13, 14), move("断月", 29), move("突刺", 20)],
    },
];

const starter = [0, 1, 2, 3, 4, 0, 0, 1, 1, 2];
const maxHp = 70;
const maxEnergy = 3;
const minEntryHp = 45;
const restHeal = 20;
const handSize = 5;
const logLimit = 30;

function record(state, message) {
    state.log.push(message);
    if (state.log.length > logLimit) state.log.shift();
}

// 只保存伪随机数当前状态，读档后的洗牌与选卡结果便能一致。
function shuffled(state, pile) {
    const copy = pile.slice();
    for (let i = copy.length - 1; i > 0; i--) {
        state.seed = (Math.imul(1664525, state.seed) + 1013904223) >>> 0;
        const j = Math.floor((state.seed / 2 ** 32) * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function drawHand(state) {
    while (state.hand.length < handSize) {
        if (state.draw.length === 0) {
            state.draw = shuffled(state, state.discard);
            state.discard = [];
        }
        state.hand.push(state.draw.pop());
    }
}

function beginBattle(state) {
    const foe = FOES[state.stage];
    const hand = state.stage === 0 ? starter.slice(0, handSize) : [];
    Object.assign(state, {
        phase: "battle", hp: state.entryHp, block: 0, energy: maxEnergy,
        enemyHp: foe.hp, enemyBlock: 0, weak: 0, turn: 1,
        hand, draw: shuffled(state, state.deck.slice(hand.length)),
        discard: [], rewards: [],
    });
    drawHand(state);
    record(state, `${foe.area} · 遭遇${foe.name}`);
}

export function newGame(seed = Math.random() * 2 ** 32) {
    const state = {
        stage: 0, seed: seed >>> 0, entryHp: maxHp,
        maxHp, maxEnergy, deck: starter.slice(), log: [],
    };
    beginBattle(state);
    return state;
}

export function intent(state) {
    const moves = FOES[state.stage].moves;
    const action = moves[(state.turn - 1) % moves.length];
    return { ...action, damage: Math.max(0, action.damage - state.weak) };
}

function rewardPool(deck) {
    return deck.includes(8) ? [5, 6, 7] : [5, 6, 7, 8];
}

function victory(state) {
    record(state, `击败了${FOES[state.stage].name}！`);
    if (state.stage === FOES.length - 1) {
        state.phase = "won";
    } else {
        state.phase = "reward";
        // 时砂仅能获得一次，避免连续抽到满能量时无法使用的牌。
        state.rewards = shuffled(state, rewardPool(state.deck)).slice(0, 3);
    }
}

export function blockedReason(state, id) {
    const card = rules[id];
    if (state.energy < card.cost) return "能量不足";
    if (card.heal && !card.damage && state.hp >= maxHp) return "生命值已满";
    if (card.energy && state.energy >= maxEnergy) return "能量已满";
    return "";
}

export function play(state, index) {
    if (state.phase !== "battle" || !Number.isInteger(index)) return false;
    const id = state.hand[index];
    const card = rules[id];
    if (!card || blockedReason(state, id)) return false;

    state.hand.splice(index, 1);
    state.discard.push(id);
    state.energy -= card.cost;
    const effects = [];

    if (card.damage) {
        const blocked = card.pierce ? 0 : Math.min(state.enemyBlock, card.damage);
        state.enemyBlock -= blocked;
        const hit = Math.min(state.enemyHp, card.damage - blocked);
        state.enemyHp -= hit;
        if (blocked) effects.push(`破盾 ${blocked}`);
        if (hit) effects.push(`伤害 ${hit}`);
    }
    if (card.block) {
        state.block += card.block;
        effects.push(`格挡 +${card.block}`);
    }
    if (card.weak) {
        const before = intent(state).damage;
        state.weak += card.weak;
        effects.push(`敌攻 −${before - intent(state).damage}`);
    }
    if (card.heal) {
        const healed = Math.min(maxHp - state.hp, card.heal);
        state.hp += healed;
        if (healed) effects.push(`生命 +${healed}`);
    }
    if (card.energy) {
        state.energy += card.energy;
        effects.push(`能量 +${card.energy}`);
    }
    record(state, `${card.name} · ${effects.join("，")}`);
    if (state.enemyHp === 0) victory(state);
    return true;
}

export function endTurn(state) {
    if (state.phase !== "battle") return false;
    const { label, damage, block } = intent(state);
    const hit = Math.min(state.hp, Math.max(0, damage - state.block));
    state.hp -= hit;
    state.block = 0;
    state.weak = 0;
    // 旧护盾仅抵挡一个玩家回合，不能囤积。
    state.enemyBlock = block;
    const result = hit ? `受到 ${hit} 点伤害` : "未受伤害";
    record(state, `${label} · ${result}${block ? `，敌盾 +${block}` : ""}`);
    if (state.hp === 0) {
        state.phase = "lost";
        return true;
    }

    state.discard.push(...state.hand);
    state.hand = [];
    state.turn++;
    state.energy = maxEnergy;
    drawHand(state);
    return true;
}

export function nextHp(state) {
    return Math.min(maxHp, Math.max(minEntryHp, state.hp + restHeal));
}

export function choose(state, id) {
    if (state.phase !== "reward" || !state.rewards.includes(id)) return false;
    state.deck.push(id);
    state.entryHp = nextHp(state);
    record(state, `获得${CARDS[id].name} · 生命 +${state.entryHp - state.hp}`);
    state.stage++;
    beginBattle(state);
    return true;
}

export function retry(state) {
    if (state.phase !== "lost") return false;
    beginBattle(state);
    return true;
}

// 读档既检查字段范围，也校验牌组守恒和关卡、胜负状态的一致性。
function integer(value, min, max) {
    return Number.isSafeInteger(value) && value >= min && value <= max;
}

function validPiles({ stage, phase, deck, hand, draw, discard, rewards }) {
    const size = starter.length + stage;
    for (const pile of [deck, hand, draw, discard, rewards]) {
        if (!Array.isArray(pile) || pile.length > size) return false;
        if (!pile.every((id) => integer(id, 0, CARDS.length - 1))) return false;
    }
    if (hand.length > handSize || deck.length !== size) return false;
    if (!starter.every((id, i) => deck[i] === id)) return false;
    if (deck.slice(starter.length).some((id) => id < 5)) return false;
    if (deck.filter((id) => id === 8).length > 1) return false;

    const inPlay = [...hand, ...draw, ...discard].sort();
    if (inPlay.join() !== deck.slice().sort().join()) return false;

    const pool = rewardPool(deck);
    return rewards.length === (phase === "reward" ? 3 : 0) &&
        new Set(rewards).size === rewards.length &&
        rewards.every((id) => pool.includes(id));
}

export function validSave(state) {
    if (!state || !integer(state.stage, 0, FOES.length - 1)) return false;
    const foe = FOES[state.stage];
    const { phase, hp, enemyHp, log } = state;
    if (state.maxHp !== maxHp || state.maxEnergy !== maxEnergy) return false;
    if (!integer(state.seed, 0, 2 ** 32 - 1)) return false;
    if (!integer(state.entryHp, minEntryHp, maxHp)) return false;
    if (!integer(state.turn, 1, Number.MAX_SAFE_INTEGER)) return false;
    if (!integer(hp, 0, maxHp) || !integer(enemyHp, 0, foe.hp)) return false;
    if (!integer(state.energy, 0, maxEnergy)) return false;
    // 每回合最多花 4 能量（含时砂），即 4 张盾或 2 次紫电。
    if (!integer(state.block, 0, 36) || !integer(state.weak, 0, 12)) return false;
    const shieldLimit = Math.max(...foe.moves.map((action) => action.block));
    if (!integer(state.enemyBlock, 0, shieldLimit)) return false;

    if (!["battle", "lost", "reward", "won"].includes(phase)) return false;
    if ((phase === "lost") !== (hp === 0)) return false;
    if ((phase === "reward" || phase === "won") !== (enemyHp === 0)) return false;
    if (phase === "won" && state.stage !== FOES.length - 1) return false;
    if (phase === "reward" && state.stage === FOES.length - 1) return false;

    if (!Array.isArray(log) || log.length > logLimit) return false;
    if (!log.every((line) => typeof line === "string" && line.length <= 100)) return false;
    return validPiles(state);
}
