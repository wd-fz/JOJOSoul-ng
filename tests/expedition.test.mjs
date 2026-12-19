import test from "node:test";
import assert from "node:assert/strict";
import {
    CARDS, FOES, newGame, play, endTurn, intent, choose, retry, validSave,
} from "../web/expedition/game.mjs";

const copy = (state) => JSON.parse(JSON.stringify(state));

function use(state, id) {
    assert.equal(play(state, state.hand.indexOf(id)), true, CARDS[id].name);
    assert.equal(validSave(copy(state)), true);
}

function firstReward(seed = 1) {
    const state = newGame(seed);
    for (const id of [4, 2, 0]) use(state, id);
    endTurn(state);
    for (const id of [0, 2]) use(state, id);
    endTurn(state);
    use(state, 0);
    assert.equal(state.phase, "reward");
    return state;
}

test("开局固定，非法出牌与跨阶段操作不改变状态", () => {
    const state = newGame(42);
    assert.deepEqual(state.hand, [0, 1, 2, 3, 4]);
    assert.deepEqual(intent(state), { label: "撕咬", damage: 9, block: 0 });
    assert.deepEqual(state, newGame(42));
    for (const index of [-1, 1.5, 5, "1", 3]) {
        assert.equal(play(state, index), false);
    }
    assert.equal(retry(state), false);
    assert.equal(choose(state, 5), false);
    assert.deepEqual(state, newGame(42));
    use(state, 2);
    use(state, 0);
    const before = copy(state);
    assert.equal(play(state, state.hand.indexOf(1)), false);
    assert.deepEqual(state, before);
    use(state, 4);
    assert.equal(state.energy, 0);
    assert.deepEqual(state.discard, [2, 0, 4]);
    assert.equal(state.enemyHp, FOES[0].hp - 29);
});

test("削弱先于格挡结算，回合结束重抽，敌盾下回合过期", () => {
    const state = newGame(0);
    use(state, 2);
    use(state, 1);
    assert.equal(intent(state).damage, 3);
    assert.equal(state.block, 9);
    assert.equal(endTurn(state), true);
    assert.equal(state.hp, state.maxHp);
    assert.equal(state.turn, 2);
    assert.equal(state.block, 0);
    assert.equal(state.weak, 0);
    assert.equal(state.energy, state.maxEnergy);
    assert.equal(state.hand.length, 5);
    assert.equal(state.draw.length, 0);
    assert.equal(state.discard.length, 5);

    use(state, 2);
    assert.equal(intent(state).damage, 0);
    assert.equal(intent(state).block, 5);
    endTurn(state);
    assert.equal(state.enemyBlock, 5);
    assert.equal(state.discard.length, 0);
    const hp = state.enemyHp;
    use(state, 0);
    assert.equal(state.enemyHp, hp - 4);
    assert.equal(state.enemyBlock, 0);

    const fresh = newGame(0);
    endTurn(fresh);
    endTurn(fresh);
    assert.equal(fresh.enemyBlock, 5);
    endTurn(fresh);
    assert.equal(fresh.enemyBlock, 0);
});

test("星芒绕过护盾，治疗不溢出，胜利后不会受到反击", () => {
    const state = newGame(2);
    state.enemyBlock = 5;
    state.hp -= 1;
    use(state, 3);
    assert.equal(state.hp, state.maxHp);
    use(state, 4);
    assert.equal(state.enemyHp, FOES[0].hp - 5);
    assert.equal(state.enemyBlock, 5);

    const won = firstReward();
    const snapshot = copy(won);
    assert.equal(new Set(won.rewards).size, 3);
    assert.equal(endTurn(won), false);
    assert.equal(play(won, 0), false);
    assert.equal(choose(won, 0), false);
    assert.deepEqual(won, snapshot);
});

test("战利品入牌组，按生命上限和保底生命休整，时砂不能超充", () => {
    for (const [hp, expected] of [[67, 70], [30, 50], [1, 45]]) {
        const state = firstReward(4);
        state.hp = hp;
        assert.equal(choose(state, 8), true);
        assert.equal(choose(state, 8), false);
        assert.equal(state.hp, expected);
        assert.equal(state.entryHp, expected);
        assert.equal(state.deck.length, 11);
        assert.equal(state.deck.at(-1), 8);
        assert.equal(state.stage, 1);
        assert.deepEqual(state.rewards, []);
        assert.equal(play(state, state.hand.indexOf(8)), false);
        use(state, 0);
        use(state, 8);
        assert.equal(state.energy, state.maxEnergy);
    }
});

test("陨火重击、霜晶攻防、暗涡吸血分别按牌面结算", () => {
    for (const [id, damage, block, heal] of [[5, 26, 0, 0], [6, 5, 9, 0], [7, 14, 0, 7]]) {
        const state = firstReward();
        state.hp = 35;
        assert.equal(choose(state, id), true);
        for (let i = 0; i < 2 && !state.hand.includes(id); i++) endTurn(state);
        const before = copy(state);
        use(state, id);
        const loss = Math.max(0, damage - before.enemyBlock);
        assert.equal(state.enemyHp, before.enemyHp - loss);
        assert.equal(state.enemyBlock, Math.max(0, before.enemyBlock - damage));
        assert.equal(state.block, block);
        assert.equal(state.hp, before.hp + heal);
        assert.equal(state.energy, before.energy - CARDS[id].cost);
    }
});

test("战败重试保留关卡和牌组，恢复入场生命，清除战斗状态", () => {
    const state = firstReward();
    state.hp = 30;
    const id = state.rewards[0];
    choose(state, id);
    const before = copy(state);
    for (let i = 0; i < 10 && state.phase === "battle"; i++) endTurn(state);
    assert.equal(state.phase, "lost");
    assert.equal(state.hp, 0);
    assert.equal(validSave(state), true);
    assert.equal(endTurn(state), false);
    assert.equal(retry(state), true);
    assert.equal(state.hp, before.hp);
    assert.equal(state.enemyHp, before.enemyHp);
    assert.deepEqual(state.deck, before.deck);
    assert.equal(state.stage, 1);
    assert.equal(state.turn, 1);
    assert.equal(state.block + state.enemyBlock + state.weak, 0);
    assert.equal(validSave(state), true);
});

test("存档能重现洗牌与奖励，拒绝损坏字段、重复牌和矛盾阶段", () => {
    const state = newGame(10);
    endTurn(state);
    const loaded = copy(state);
    endTurn(loaded);
    endTurn(state);
    assert.deepEqual(state, loaded);
    for (const battle of [state, loaded]) {
        battle.enemyHp = 1;
        const attack = battle.hand.find((id) => [0, 2, 4].includes(id));
        use(battle, attack);
    }
    assert.equal(state.phase, "reward");
    assert.deepEqual(state.rewards, loaded.rewards);
    for (const bad of [
        null, {}, { ...state, stage: 5 }, { ...state, phase: "won" },
        { ...state, hp: NaN }, { ...state, seed: -1 }, { ...state, weak: -1 },
        { ...state, enemyHp: 1 }, { ...state, block: 1.5 }, { ...state, turn: 0 },
        { ...state, hand: null }, { ...state, draw: [] }, { ...state, log: [42] },
        { ...state, discard: [...state.discard, 0] }, { ...state, deck: Array(10).fill(0) },
        { ...firstReward(), rewards: [5, 5, 7] },
    ]) assert.equal(validSave(bad), false);
});

test("从新游戏打通五关，所有阶段都能存读，通关后停止结算", () => {
    const played = new Set();
    for (const seed of [0, 1, 2, 3, 4, 5, 42, 777]) {
        let state = newGame(seed);
        for (let step = 0; step < 300 && state.phase !== "won"; step++) {
            state = copy(state);
            assert.equal(validSave(state), true);
            if (state.phase === "lost") {
                assert.equal(retry(state), true);
                continue;
            }
            if (state.phase === "reward") {
                const priority = seed === 4 ? [8, 5, 6, 7] : [6, 7, 5, 8];
                const card = priority.find((id) => state.rewards.includes(id));
                assert.equal(choose(state, card), true);
                continue;
            }
            assert.equal(state.phase, "battle");
            const guard = intent(state).damage - state.block >= 8 ? [1] : [];
            const moves = [4, 8, 6, 7, 2, ...guard, 5, 0, 3, 1];
            const id = moves.find((card) => play(state, state.hand.indexOf(card)));
            if (id === undefined) endTurn(state);
            else played.add(id);
        }
        assert.equal(state.stage, 4);
        assert.equal(state.phase, "won");
        assert.equal(state.enemyHp, 0);
        assert.deepEqual(state.rewards, []);
        assert.equal(state.deck.length, 14);
        assert.equal(validSave(state), true);
        const before = copy(state);
        assert.equal(play(state, 0), false);
        assert.equal(endTurn(state), false);
        assert.equal(retry(state), false);
        assert.deepEqual(state, before);
    }
    assert.equal(played.size, CARDS.length);
});
