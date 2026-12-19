import { ELEMENTS, SKILLS } from "./combat.mjs";

// 按 FOES 的顺序编排。两条旅途都从断桥下漂走的那盏灯开始。
export const NOTES = [
    "桥断的那晚，狼从河里叼回了守桥人的斗篷。每逢暮色，它还会朝下游那盏漂远的灯长嚎。",
    "树心里嵌着一块旧路牌。每年春天，树妖都会把指向王城的那一端扳回丛林深处。",
    "他从不碰洞口的野蔷薇。替他守墓的人已经老去三代，花下那封信却年年换上新蜡。",
    "蘑菇伞下躲着最后一窝沼雀。它吞下整片湿地的毒水，直到连自己也认不出倒影。",
    "巨像胸口的炉膛曾为王城铸钟。钟声停后，它仍每隔三次心跳，就朝黑暗里挥下一锤。",
    "巨人把每个迷路者的名字刻在冰壁背面。春天来得太迟，最早的那一行已被冻成蓝宝石。",
    "遗迹里只有一串脚印，墙上却映着两个人。刺客每晚都要赶在天亮前，杀死自己的影子。",
    "山顶那根焦黑的桅杆从海上飞来。每逢雷鸣，风里还夹着水手们收帆的号子。",
    "他用盾护着神殿中最后一粒火种。走近才看清，那团青焰正映出千里之外的一座灯塔。",
    "书中夹着十二张一模一样的落日。术士翻过最后一页，第一张纸上的墨迹便又湿了。",
    "每个赶往王座的人都在门前交出一段记忆。护卫把它们穿成羽翼，如今重得再也飞不起来。",
    "骑士认得守桥人斗篷上的针脚。黑雾漫进头盔以前，他曾答应妹妹，在桥头等她一起看日出。",
    "一盏河灯搁浅在港口，巨蟹把它当成了自己的月亮。退潮时，整条街都跟着它的脚步亮起来。",
    "船长的航海日志只缺归港那页。沉船过了七十年，每晚点名时，甲板上依然无人缺席。",
    "女巫把溺水者最后一口气封进珊瑚。潮水漫过圣所，便有千百个声音一同喊出故乡的名字。",
    "海龙盘起身躯，替眼下那片平静的海挡了百年风浪。鳞片之间，藏着船长亲手画下的归航图。",
];

// 只统计已结算的动作。使用次数不随回合数增加存档体积。
export function freshTrack() {
    return { elements: ELEMENTS.map(() => 0), skills: SKILLS.map(() => 0), finish: "" };
}

function counts(values, length) {
    return Array.isArray(values) && values.length === length &&
        values.every(n => Number.isSafeInteger(n) && n >= 0);
}

export function validTrack(track) {
    if (!track || !counts(track.elements, ELEMENTS.length) || !counts(track.skills, SKILLS.length)) {
        return false;
    }
    if (track.finish === "attack") return track.elements.some(Boolean);
    if (track.finish === "cast") return track.skills[0] > 0;
    return track.finish === "";
}

export function trackAction(s, action, id) {
    // 正在进行的旧版战斗缺少前几回合记录，等下一场再启用悬赏。
    if (!s.track || (action !== "attack" && action !== "cast")) return;
    const uses = action === "attack" ? s.track.elements : s.track.skills;
    uses[id]++;
    if (!s.battle.hp) s.track.finish = action;
}

function bounty(stage, name, goal, gold, check) {
    return {
        stage, name, goal, gold,
        met(s) {
            return s.battle.stage === stage && s.battle.hp === 0 &&
                Boolean(s.track?.finish) && check(s.track, s);
        },
    };
}

function finalElement(track, s, id) {
    return track.finish === "attack" && s.battle.lastElement === id;
}

// 下标写入存档，新增悬赏请追加在末尾。
export const BOUNTIES = [
    bounty(0, "修桥人的委托", "用大地完成最后一击", 35,
        (t, s) => finalElement(t, s, 2)),
    bounty(1, "林中禁火", "全程不用火焰和火球术", 40,
        t => !t.elements[0] && !t.skills[0]),
    bounty(2, "长夜破晓", "只用一次闪光，并以它完成最后一击", 45,
        (t, s) => t.elements[4] === 1 && finalElement(t, s, 4)),
    bounty(4, "淬火工匠", "只用水流攻击，全程不施法", 55,
        t => !t.skills.some(Boolean) && t.elements[1] > 0 && t.elements.filter(Boolean).length === 1),
    bounty(5, "雪线重逢", "装备霜心石，用火焰完成最后一击", 60,
        (t, s) => s.hero.relic === 5 && finalElement(t, s, 0)),
    bounty(6, "盲斗", "不使用闪光，在 6 回合内获胜", 70,
        (t, s) => !t.elements[4] && s.battle.turn <= 6),
    bounty(8, "借火", "用过护盾和元素爆发，再用火球术完成最后一击", 80,
        t => t.skills[2] > 0 && t.skills[3] > 0 && t.finish === "cast"),
    bounty(11, "赶在黎明前", "不使用时间减缓、药水或纯氧，8 回合内获胜", 120,
        (t, s) => !t.skills[4] && !s.potionUsed && s.battle.turn <= 8),
    bounty(12, "三色信号", "使用至少 3 种不同的元素攻击", 45,
        t => t.elements.filter(Boolean).length >= 3),
    bounty(13, "船长的回声", "装备潮甲片，恰好用 2 种元素攻击", 65,
        (t, s) => s.hero.relic === 12 && t.elements.filter(Boolean).length === 2),
    bounty(14, "五重奏", "在同一场战斗中施放全部 5 种技能", 90,
        t => t.skills.every(Boolean)),
    bounty(15, "横渡风眼", "用齐 5 种元素，全程不用治疗术和药水", 125,
        (t, s) => t.elements.every(Boolean) && !t.skills[1] && !s.potionUsed),
];
