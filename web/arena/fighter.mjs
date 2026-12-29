import * as THREE from "./three.mjs";

// Local space runs along the line of attack (+X), with +Z toward the camera.
// Measurements are metres. The skeleton is reflected for a southpaw stance.
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const up = vec(0, 1, 0);
const front = vec(0, 0, 1);
const { PI, sin, cos, min, max, abs } = Math;
const { lerp } = THREE.MathUtils;
const smooth = (t, a, b) => THREE.MathUtils.smoothstep(t, a, b);
const arc = (t, a, b, c, d) => smooth(t, a, b) * (1 - smooth(t, c, d));
const sides = [1, -1];
const ink = 0x101121, black = 0x090a14, gold = 0xf5b454;
const ivory = 0xffedcb;

const costumes = [
    // Skin, hair, cloth, leather, plate, trim, sash, charged inlays
    [0xffb38c, 0xe4f6ff, 0x182344, 0x212239, 0x304365, 0xb8ecff, 0x00bbef, 0x53faff],
    [0xcf6a44, 0x22192a, 0x2b1b29, 0x461525, 0x992332, gold, 0xee1729, 0xff811d],
    [0xb56844, 0x281f1e, 0x232733, 0x583729, 0x805138, gold, 0xc86817, 0xffda51],
    [0xffc998, 0x24386c, 0x103868, 0x233860, 0x57b6ce, 0xfde186, 0x41eee5, 0x8affec],
    [0xe59e79, 0x3f285e, 0x241d3f, 0x321c54, 0x63269f, 0xdba6ff, 0xa734f3, 0xf793ff],
].map(([skin, hair, cloth, leather, armor, trim, sash, glow]) =>
    ({skin, hair, cloth, leather, armor, trim, sash, glow}));

// Painted shadow bands keep the silhouette legible on both sides of the ring.
// The rim is warm at the top and picks up the fighter's element at the sides.
function celMaterial(palette) {
    return new THREE.ShaderMaterial({
        uniforms: {
            flash: {value: 0},
            power: {value: 0},
            accent: {value: new THREE.Color(palette.glow)},
        },
        side: THREE.DoubleSide,
        vertexShader: `
            attribute vec4 pigment;
            varying vec4 paint;
            varying vec3 N;
            varying vec3 V;
            void main() {
                vec4 p = modelViewMatrix * vec4(position,1.);
                paint = pigment;
                V = -p.xyz;
                N = normalMatrix * normal;
                gl_Position = projectionMatrix * p;
            }
        `,
        fragmentShader: `
            varying vec4 paint;
            varying vec3 N;
            varying vec3 V;
            uniform vec3 accent;
            uniform float power;
            uniform float flash;
            void main() {
                vec3 n = normalize(N);
                if(!gl_FrontFacing) n = -n;
                float sun = dot(n, vec3(.32,.85,.41));
                float edge = 1. - max(0., dot(n, normalize(V)));
                vec3 light = mix(vec3(.37,.37,.56), vec3(1.05,.97,.91),
                    smoothstep(-.12,.10,sun)) + .28 * max(sun,0.);
                vec3 base = paint.rgb * light;
                float rim = smoothstep(.49,.94,edge);
                vec3 sunset = vec3(1.,.54,.22);
                float top = max(n.y,0.);
                base += (rim * (.14 + top * .85) + smoothstep(.86,.99,n.y) * .15)
                    * mix(accent,sunset, .25 + top*.75);
                base = mix(base, paint.rgb * (1.8 + power), paint.a);
                base += (rim * .45 + .08) * power * accent;
                gl_FragColor = vec4(mix(base,vec3(1.,.9,.78),flash),1.);
                #include <colorspace_fragment>
            }
        `,
    });
}

// Build one vertex-coloured mesh per moving bone, including all its trim.
class Sculpt {
    constructor(palette) {
        this.palette = palette;
        this.positions = [];
        this.colors = [];
    }
    paint(color, shade = 1) {
        const {r, g, b} = new THREE.Color(color);
        this.rgba = [r * shade, g * shade, b * shade, +(color === this.palette.glow)];
    }
    tri(a, b, c) {
        this.positions.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);
        this.colors.push(...this.rgba,...this.rgba,...this.rgba);
    }
    quad(a, b, c, d) {
        this.tri(a,b,c);
        this.tri(a,c,d);
    }
    bridge(first, second) {
        for (let i = 0; i < first.length; i++) {
            const j = (i + 1) % first.length;
            this.quad(first[i],first[j],second[j],second[i]);
        }
    }
    // A row is [elevation, half-width, half-depth, lateral offset, depth offset].
    loft(color, rows, n = 10, shade = 1) {
        this.paint(color,shade);
        let last;
        for (const [y,w,d = w,x = 0,z = 0] of rows) {
            const ring = Array.from({length:n}, (_,i) => {
                const t = 2 * PI * i / n;
                return vec(x + w * sin(t), y, z + d * cos(t));
            });
            if (last) this.bridge(last,ring);
            else for (let i = 2; i < n; i++) this.tri(ring[0],ring[i],ring[i-1]);
            last = ring;
        }
        for (let i = 2; i < n; i++) this.tri(last[0],last[i-1],last[i]);
    }
    oval(color, center, [w,h,d], roll = 0, shade = 1, n = 8) {
        this.paint(color,shade);
        let last;
        for (const a of [-1.46,-.86,-.29,.29,.86,1.46]) {
            const ring = Array.from({length:n}, (_,i) => {
                const t = 2 * PI * i / n;
                const x = w*cos(a)*sin(t), y = h*sin(a);
                return vec(x*cos(roll)-y*sin(roll), y*cos(roll)+x*sin(roll), d*cos(a)*cos(t))
                    .add(center);
            });
            if (last) this.bridge(last,ring);
            last = ring;
        }
    }
    // Curved, tapered ridges for locks of hair, blade-like crests and tusks.
    spike(color, a, b, c, r, shade = 1, taper = .73, n = 5) {
        const axis = c.clone().sub(a).normalize();
        const u = vec().crossVectors(axis,abs(axis.z) > .88 ? up : front).normalize();
        const v = vec().crossVectors(u,axis);
        const ring = (point, width) => Array.from({length:n}, (_,i) => {
            const t = 2*PI*i/n;
            return point.clone().addScaledVector(u,cos(t)*width).addScaledVector(v,sin(t)*width);
        });
        this.paint(color,shade);
        const mid = ring(b,r*taper);
        this.bridge(ring(a,r),mid);
        for (let i = 0; i < n; i++) this.tri(mid[i],mid[(i+1)%n],c);
    }
    patch(color, coords, shade = 1) {
        this.paint(color,shade);
        const points = coords.map(x => vec(...x));
        for (let i = 2; i < points.length; i++) this.tri(points[0],points[i-1],points[i]);
    }
    // A convex diamond plate on the outward face of a bone.
    gem(color, x, y, z, w, h, raise = .02) {
        this.paint(color);
        const ring = [vec(x+w,y,z), vec(x,y+h,z), vec(x-w,y,z), vec(x,y-h,z)];
        const tip = vec(x,y,z+raise);
        for (let i = 0; i < 4; i++) this.tri(ring[i],ring[(i+1)%4],tip);
        const depth = min(.07,w*.75);
        this.paint(color,.5);
        this.bridge(ring,ring.map(v=>vec(v.x,v.y,v.z-Math.sign(raise)*depth)));
    }
    mesh(material) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position",new THREE.Float32BufferAttribute(this.positions,3));
        geometry.setAttribute("pigment",new THREE.Float32BufferAttribute(this.colors,4));
        geometry.computeVertexNormals();
        return new THREE.Mesh(geometry,material);
    }
}

function sculptHead(s, style) {
    const {skin,hair,armor,sash,glow,trim,cloth} = s.palette;
    const oni = style === 1, monk = style === 2, water = style === 3, shade = style === 4;
    s.loft(skin,[[.017,.049,.076,0,.071],[.065,.106,.117,0,.033],
        [.144,.149,.139,0,.016],[.215,.159,.151],[.276,.142,.131],[.337,.062,.064]],12);
    s.spike(skin,vec(0,.152,.14),vec(0,.128,.176),vec(0,.105,.154),.021);
    for (const i of sides) {
        s.oval(skin,vec(i*.15,.128,-.004),[.024,.05,.029],-.15*i);
        s.oval(trim,vec(i*.164,.099,.004),[.012,.015,.01]);
        // Eye shapes follow the curve of the face.
        const stripe = (color,points) => s.patch(color,points.map(([x,y,z])=>[x*i,y,z]));
        stripe(ink,[[.012,.162,.173],[.13,.2,.11],[.098,.139,.142],[.047,.137,.171]]);
        stripe(oni || shade ? glow : 0xfdfbff,[[.02,.159,.177],[.114,.18,.13],
            [.089,.146,.15],[.043,.145,.173]]);
        if (!oni && !shade) {
            stripe(black,[[.034,.167,.178],[.062,.169,.171],[.058,.146,.173],[.04,.146,.177]]);
            stripe(glow,[[.038,.162,.18],[.054,.166,.176],[.05,.148,.178],[.042,.147,.18]]);
        }
        stripe(oni ? gold : ink,[[.006,.156,.18],[.124,.194,.123],
            [.108,.207,.132],[.024,.175,.178]]);
        stripe(sash,[[.104,.139,.14],[.156,.177,.064],
            [.153,.158,.066],[.099,.116,.132]]);
    }
    if (water || monk) {
        s.patch(ink,[[-.04,.08,.153],[0,.069,.157],[.046,.083,.152]]);
        if (monk) {
            s.loft(hair,[[-.024,.047,.078,0,.068],[.032,.097,.099,0,.058],[.059,.112,.099,0,.038]]);
            s.gem(gold,0,.016,.162,.016,.032);
        }
    } else {
        const mask = oni ? 0xb9201b : black;
        s.loft(mask,[[.002,.062,.07,0,.073],[.04,.111,.11,0,.05],
            [.107,.153,.146,0,.027],[.135,.157,.154,0,.01]],12);
        s.spike(mask,vec(0,.063,.151),vec(0,.122,.182),vec(0,.16,.16),.044);
        for (const i of sides) {
            s.patch(oni ? gold : armor,[[0,.019,.158],[.067*i,.072,.173],
                [.161*i,.118,.034],[.076*i,.034,.139]]);
            s.patch(glow,[[.051*i,.09,.171],[.153*i,.136,.075],[.117*i,.104,.123]]);
            if (oni) {
                s.patch(black,[[0,.073,.193],[.122*i,.091,.128],[.087*i,.04,.15],[0,.036,.172]]);
                s.spike(ivory,vec(.082*i,.049,.158),vec(.103*i,.08,.185),
                    vec(.119*i,.14,.19),.019);
                for (let j = 0; j < 3; j++) {
                    const p = vec(i*(.011+j*.022),.078,.195-j*.009);
                    s.spike(ivory,p,p.clone().add(vec(0,-.013,0)),p.clone().add(vec(0,-.029,0)),.011);
                }
            }
        }
    }
    if (shade) {
        s.loft(cloth,[[.025,.21,.161,0,-.041],[.242,.203,.201,0,-.036],
            [.36,.158,.171,0,-.046],[.426,.081,.09,0,-.085],[.468,.021,.029,0,-.162]]);
        for (const i of sides) {
            s.spike(armor,vec(i*.176,.105,.039),vec(.148*i,.243,.137),vec(0,.276,.201),.049);
            s.spike(glow,vec(i*.19,.068,.07),vec(.144*i,.225,.154),vec(0,.226,.208),.011);
        }
        s.gem(trim,0,.271,.203,.036,.05);
        return;
    }
    s.oval(hair,vec(0,.236,-.034),[.18,.155,.179]);
    s.loft(monk ? gold : oni ? sash : ink,
        [[.187,.165,.165],[.223,.183,.173],[.246,.18,.169]],12);
    s.gem(monk ? ink : trim,0,.214,.176,.047,.032);
    s.gem(glow,0,.214,.2,.024,.017);
    if (monk || water) {
        // A bound topknot and a swept-back crest.
        const tip = monk ? .405 : .447;
        s.oval(hair,vec(0,tip,-.118),[.093,.082,.086]);
        s.loft(trim,[[.345,.069,.059,0,-.111],[.378,.067,.062,0,-.121]]);
        for (const i of sides) {
            s.spike(hair,vec(i*.121,.266,.01),vec(i*.162,.143,.049),
                vec(i*.171,water ? -.034 : .066,.078),.054);
            if (monk) s.spike(gold,vec(0,.239,.16),vec(i*.103,.271,.17),
                vec(i*.214,.384,.115),.031);
        }
        if (water) {
            for (let j = -1; j <= 1; j++) s.spike(hair,vec(j*.035,.425,-.16),
                vec(j*.047,.361,-.34),vec(j*.105,.01,-.41+j*.085),.064);
            s.spike(hair,vec(-.04,.331,.104),vec(.066,.278,.192),vec(.172,.077,.116),.083);
        }
        return;
    }
    // Three staggered tiers of individually swept locks, longer at the crown.
    for (let j = -3; j <= 3; j++) {
        const h = .545 - abs(j)*.036 + sin(j*4)*.036;
        s.spike(hair,vec(j*.032,.283,.021),vec(j*.054,.369,-.018),
            vec(j*.082-.044,h,-.2+.059*cos(j)),.079,.91+j*.043);
        s.spike(hair,vec(j*.031,.223,-.106),vec(j*.061,.301,-.158),
            vec(j*.093,.39-.044*abs(j),-.339+.052*abs(j)),.082,.74);
    }
    for (const i of sides) {
        for (let j = 0; j < 3; j++) {
            s.spike(hair,vec(i*.112,.249-j*.04,-.043),vec(i*.163,.258-j*.049,-.135),
                vec(i*.199,.262-j*.081,-.304+j*.034),.063,.62+j*.085);
        }
        s.spike(hair,vec(i*.09,.31,.07),vec(i*.148,.259,.123),vec(i*.169,.084,.089),.059);
        s.spike(hair,vec(i*.018,.332,.074),vec(i*.095,.349,.138),vec(i*.22,.113,.143),.073);
        if (oni) {
            const base = vec(i*.126,.227,.12);
            s.spike(0x781a24,base,vec(i*.181,.31,.165),vec(i*.2,.397,.181),.055);
            s.spike(gold,vec(i*.172,.292,.152),vec(i*.206,.381,.173),
                vec(i*.181,.482,.202),.044);
        }
    }
    s.spike(hair,vec(-.03,.299,.078),vec(.019,.287,.166),vec(.04,.179,.211),.074,1.08);
    s.spike(hair,vec(.095,.294,.086),vec(.105,.268,.128),vec(.104,.161,.153),.06,.8);
}

function torso(s, style) {
    const {skin,cloth,armor,leather,trim,sash,glow} = s.palette;
    const bare = style === 1 || style === 2;
    const chest = bare ? skin : cloth;
    s.loft(chest,[[.008,.182,.125],[.173,.171,.12],[.31,.217,.148],[.448,.282,.156],
        [.543,.267,.143],[.604,.126,.096]],12);
    s.loft(skin,[[.56,.109,.095],[.645,.086,.089],[.72,.092,.077,0,.032]]);
    for (const i of sides) {
        s.oval(chest,vec(i*.122,.443,.105),[.14,.097,.073],.058*i);
        s.oval(chest,vec(i*.157,.377,-.079),[.089,.186,.09],-.36*i,.76);
        if (bare) {
            for (let j=0; j<3; j++) s.oval(skin,vec(i*.069,.144+j*.075,.109+j*.007),
                [.075,.055,.045],.11*i,.89);
            s.patch(leather,[[.025*i,.388,.175],[.186*i,.515,.156],[.126*i,.423,.188]]);
        } else {
            const color = i === 1 ? leather : armor;
            s.patch(color,[[i*.202,.575,.092],[.289*i,.466,.105],
                [-.096*i,.137,.143],[-.174*i,.141,.12]]);
            s.patch(trim,[[i*.207,.577,.098],[-.149*i,.135,.142],
                [-.131*i,.148,.152],[i*.221,.575,.107]]);
            s.patch(sash,[[.01*i,.49,.184],[i*.21,.523,.151],[i*.1,.471,.183]]);
        }
        s.spike(leather,vec(i*.158,.564,.058),vec(i*.087,.429,.154),vec(i*.03,.297,.146),.038,.9);
    }
    // Three folded layers around neck and waist.
    s.loft(sash,[[.516,.14,.183,0,.02],[.58,.231,.162],[.653,.185,.144,0,-.04]],12,.71);
    s.loft(sash,[[.568,.148,.177,0,.02],[.619,.215,.155],[.68,.187,.165,0,-.019]],12);
    s.loft(sash,[[.621,.201,.156],[.671,.217,.167,0,-.006],
        [.721,.144,.143,0,-.04]],12,.87);
    s.gem(trim,0,.521,.205,.054,.06);
    s.gem(glow,0,.522,.226,.026,.035);
    // Back crest becomes visible when the players cross over.
    s.gem(leather,0,.389,-.157,.136,.166,-.019);
    s.gem(trim,0,.389,-.175,.101,.13,-.014);
    s.gem(armor,0,.389,-.188,.084,.108,-.012);
    s.patch(glow,[[0,.47,-.2],[-.053,.368,-.201],[0,.386,-.203]]);
    s.patch(glow,[[0,.313,-.2],[.053,.416,-.201],[0,.399,-.203]]);
    s.loft(leather,[[-.009,.187,.146],[.067,.207,.156],[.178,.177,.138]],12);
    for(const y of [.034,.149]) s.loft(trim,[[y,.205,.15],[y+.011,.2,.15]],12);
    s.loft(sash,[[.028,.198,.148],[.061,.226,.168],[.086,.213,.152],
        [.123,.207,.156],[.136,.196,.139]],12);
    s.gem(ink,0,.087,.179,.078,.072);
    s.gem(trim,0,.087,.194,.07,.058);
    s.gem(armor,0,.087,.213,.05,.041);
    s.gem(glow,0,.087,.232,.024,.033);
}

function upperArm(s, style, lead) {
    const {skin,cloth,leather,armor,sash,glow,trim} = s.palette;
    const flesh = style === 4 ? cloth : skin;
    s.loft(flesh,[[-.038,.069],[.068,.095],[.15,.103],[.318,.094]]);
    s.oval(flesh,vec(0,.258,0),[.129,.146,.123]);
    s.oval(flesh,vec(.016,.144,.018),[.092,.128,.092]);
    if (style === 2 || (style === 1 ? !lead : lead)) {
        s.loft(leather,[[.211,.126],[.258,.146],[.335,.123],[.376,.091]]);
        s.loft(armor,[[.256,.165],[.31,.155],[.371,.127],[.406,.068]]);
        s.loft(trim,[[.256,.169],[.28,.162]]);
        s.gem(glow,0,.313,.152,.038,.05);
        if (style === 1 || style === 2) {
            for(const i of [-1,0,1]) s.spike(trim, vec(i*.072,.363,.015),
                vec(i*.1,.425,.02),vec(i*.145,.5-.027*abs(i),.05),.034);
        }
    } else {
        s.loft(sash,[[.217,.125],[.239,.133],[.262,.133]]);
        s.loft(ink,[[.208,.126],[.219,.132]]);
        s.loft(trim,[[.261,.13],[.269,.127]]);
    }
}

function fist(s, style) {
    const {leather,armor,trim,glow,skin,sash} = s.palette;
    const size = style === 2 ? 1.15 : 1;
    s.loft(ink,[[-.068,.042],[-.033,.083],[.104,.103],[.242,.072],[.34,.082]]);
    s.loft(leather,[[.013,.097],[.052,.112],[.16,.11],[.263,.086]]);
    s.loft(armor,[[.044,.128],[.102,.124],[.209,.096],[.258,.1]],8);
    for(const [y,r] of [[.034,.128],[.201,.106],[.25,.102]])
        s.loft(trim,[[y,r],[y+.015,r]],8);
    s.gem(ink,0,.149,.118,.069,.115,.028);
    s.gem(trim,0,.142,.129,.051,.09);
    s.gem(glow,0,.14,.151,.031,.07);
    s.loft(sash,[[.263,.093],[.283,.085],[.312,.093]]);
    s.loft(glow,[[.28,.091],[.295,.09]]);
    s.oval(ink,vec(0,.354,0),[.108*size,.117*size,.089*size]);
    for(let j = -1.5; j < 2; j++) {
        const x = .048*j, y = .427-.011*abs(j) + .012*j;
        s.oval(armor,vec(x,y-.031,.039),[.032,.07,.06]);
        s.oval(glow,vec(x,y,.065),[.022,.022,.021]);
        s.oval(style === 1 ? skin : leather,vec(x,y,-.029),[.03,.046,.048]);
    }
    s.oval(ink,vec(.077,.365,-.061),[.046,.082,.042],.26);
    s.gem(trim,0,.359,.097,.069,.051);
    s.gem(glow,0,.363,.114,.037,.041);
}

function leg(s, style, thigh) {
    const {cloth,leather,armor,sash,trim,glow} = s.palette;
    if (thigh) {
        s.loft(cloth,[[-.058,.088],[.016,.146],[.08,.168],[.113,.145],
            [.197,.165],[.352,.161],[.435,.149],[.51,.1]],12);
        s.loft(cloth,[[.055,.148],[.124,.164],[.27,.133,0,.017]],10,.75);
        s.loft(cloth,[[.109,.14],[.166,.173],[.241,.154]],10,1.17);
        s.loft(leather,[[.33,.166],[.385,.174],[.42,.158]],12);
        s.loft(sash,[[.37,.173],[.387,.173]],12);
        s.patch(armor,[[0,.39,.175],[-.086,.15,.154],[-.035,.2,.17]]);
        return;
    }
    s.loft(ink,[[-.02,.088],[.087,.079],[.249,.119],[.324,.115],[.396,.139],[.48,.122]]);
    s.loft(armor,[[.078,.091],[.26,.132],[.32,.13],[.389,.146]]);
    for (let j = 0; j < 3; j++) {
        const r = .098 + j*.009;
        s.loft(leather,[[.066+j*.039,r],[.099+j*.039,r+.006]]);
    }
    for (const [y,r] of [[.06,.104],[.176,.116],[.31,.14],[.382,.153]]) {
        s.loft(y === .31 ? sash : trim,[[y,r],[y+.016,r]]);
    }
    s.gem(leather,0,.326,.14,.106,.173,.051);
    s.gem(trim,0,.349,.175,.077,.092);
    s.gem(glow,0,.355,.197,.021,.071);
    s.loft(ink,[[.401,.148],[.439,.141]]);
}

function boot(s) {
    const {leather,armor,sash,trim} = s.palette;
    s.loft(black,[[-.104,.108,.204,0,.082],[-.069,.116,.216,0,.081],
        [.001,.104,.201,0,.076],[.044,.096,.109],[.102,.091,.093]],10);
    s.loft(leather,[[-.069,.117,.217,0,.082],[-.038,.118,.218,0,.081]]);
    s.loft(armor,[[-.047,.112,.121,0,.178],[.007,.106,.123,0,.166],
        [.039,.097,.085,0,.131]],10);
    s.loft(trim,[[-.065,.118,.217,0,.085],[-.054,.118,.217,0,.084]]);
    s.loft(sash,[[.024,.109,.129,0,.012],[.083,.103,.107]]);
}

// Solve a two-link chain against a target. A hint sets the bend plane.
// Near full extension, clamp the square root so an elbow cannot flip inside out.
function joint(a, b, lengthA, lengthB, hint) {
    const axis = b.clone().sub(a);
    const d = max(.001,axis.length());
    axis.divideScalar(d);
    const along = (lengthA**2 - lengthB**2 + d*d) / (2*d);
    const bend = hint.addScaledVector(axis,-hint.dot(axis)).normalize();
    return a.clone().addScaledVector(axis,along)
        .addScaledVector(bend,Math.sqrt(max(0,lengthA**2 - along**2)));
}

function align(bone, a, b, length, outward) {
    const y = b.clone().sub(a);
    bone.position.copy(a);
    bone.scale.y = y.length() / length;
    y.normalize();
    const x = vec().crossVectors(y,outward).normalize();
    const z = vec().crossVectors(x,y);
    bone.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));
}

// A free strip with an anchored edge and waves propagating down its length.
function streamer(material, color, length, width, drop, depth, offset) {
    const geo = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(13 * 2 * 3),3);
    const colors = [], indices = [];
    const c = new THREE.Color(color);
    for (let i=0; i<=12; i++) {
        const k = i*2;
        const shade = .92+.22*cos(i*.97);
        colors.push(c.r*shade,c.g*shade,c.b*shade,.18,c.r*.61,c.g*.61,c.b*.61,.12);
        if(i) indices.push(k-2,k-1,k,k,k-1,k+1);
    }
    geo.setAttribute("position",position);
    geo.setAttribute("pigment",new THREE.Float32BufferAttribute(colors,4));
    geo.setIndex(indices);
    const mesh = new THREE.Mesh(geo,material);
    mesh.frustumCulled = false;
    function wave(at, t, force) {
        mesh.position.copy(at);
        for(let i=0;i<=12;i++) {
            const u = i/12, a = offset + 7.6*u - t*4;
            const x = -length*u*(1+force*.2);
            const y = -drop*u + u*(force*.23+.124*sin(a)) + .039*cos(a*.65);
            const z = depth*u+sin(a*.63)*.09*u;
            const w = width * (1-.81*u*u);
            position.setXYZ(2*i,x,y+w,z);
            position.setXYZ(2*i+1,x+.097*u*u,y-w,z+.039*sin(a));
        }
        position.needsUpdate = true;
        geo.computeVertexNormals();
    }
    return {mesh,wave};
}

export function createFighter(style, side) {
    const root = new THREE.Group();
    const rig = new THREE.Group();
    root.add(rig);
    const palette = costumes[style];
    const material = celMaterial(palette);
    function build(draw) {
        const s = new Sculpt(palette);
        draw(s);
        const bone = s.mesh(material);
        rig.add(bone);
        return bone;
    }
    const body = build(s=>torso(s,style));
    const head = build(s=>sculptHead(s,style));
    const hips = build(s=>s.loft(palette.cloth,[[-.148,.137,.12],
        [-.07,.219,.148],[.042,.21,.147],[.066,.183,.141]],12));
    const upperArms = sides.map(i=>build(s=>upperArm(s,style,i > 0)));
    const forearms = sides.map(()=>build(s=>fist(s,style)));
    const thighs = sides.map(()=>build(s=>leg(s,style,true)));
    const shins = sides.map(()=>build(s=>leg(s,style,false)));
    const feet = sides.map(()=>build(boot));
    const hands = forearms.map(arm=>{
        const hand = new THREE.Object3D();
        arm.add(hand);
        hand.position.y = .413;
        return hand;
    });
    const tails = [
        streamer(material,palette.sash,style === 1 ? .916 : 1.17,.075,.086,-.103,1),
        streamer(material,palette.sash,.81,.044,.35,.168,3),
        streamer(material,palette.sash,.88,.068,.339,.175,2),
        streamer(material,palette.sash,.58,.043,.514,.244,.3),
    ];
    tails.forEach(t=>rig.add(t.mesh));
    const mass = [1,1.11,1.18,.88,.97][style];
    const phase = side ? 1.82 : 0;
    // High guard, compact boxing guard, horse stance, upright, crouched.
    const [height, reach, guardHeight, angle] = [
        [0,0,0,0],[-.038,-.069,.048,.02],[-.069,-.09,-.053,-.11],
        [.043,.035,.012,-.065],[-.088,.047,-.11,.18],
    ][style];
    const mirror = side ? -1 : 1;
    rig.scale.set(mass*(mirror),[1,1.02,1.035,.988,1][style],mass);

    function update(f, time) {
        root.position.set(f.x,f.y,f.z);
        root.rotation.y = Math.atan2(-f.fz*mirror,f.fx*mirror);
        const {action,progress:p,t} = f;
        const special = action === "special";
        const ult = action === "ultimate";
        const strike = action === "light";
        const rush = special && (style === 0 || style === 4);
        const smash = special && style === 2;
        const cast = ult || special && !rush && !smash;
        const heavy = action === "heavy";
        const breath = sin(time*4.85+phase);
        const hurt = action === "hit" || action === "stun";
        const win = action === "win" ? smooth(t,0,.4) : 0;
        const fallen = action === "ko" ? smooth(t,0,.46) : 0;
        const recoil = hurt ? 1-smooth(p,.32,1) : 0;
        const defend = action === "block" || action === "parry" ? .42+.58*smooth(t,0,.075) : 0;
        const release = arc(p,.22,.41,.51,.97);
        const kick = heavy ? release : 0;
        const chamber = heavy ? arc(p,0,.23,.56,.94) : 0;
        const air = min(1, f.y * 3.8);
        const dash = action === "dash" ? arc(p,0,.25,.71,1) : 0;
        const charge = (special || ult) ? arc(p,0,.2,.23,.41) : 0;
        const punch = strike || rush ? arc(p,rush ? .23 : .04,rush ? .4 : .333,.48,.93) : 0;
        const push = cast ? release : 0;
        const slam = smash ? release : 0;
        const hook = rush || f.chain === 2;
        const thrust = hook ? -1 : 1;
        const swing = strike && f.chain === 3 ? .21*punch : 0;
        const pace = time*16 + phase;
        const walk = action === "walk" ? smooth(t,0,.068) : 0;
        const step = sin(pace)*walk;
        const lean = lerp(.168 + angle + .02*breath + punch*.27 + swing + dash*.57 - kick*.61 -
            recoil*.48 - win*.18 + .12*defend + push*.29 - charge*.18 + slam*.87,-.055,fallen);
        const twist = lerp(.727 + .06*breath + step*.18 -
            thrust*.69*punch + .43*chamber + charge*.31 + recoil*.36 - .46*win,1.46,fallen);
        const h = lerp(.887 + height + .021*breath - .09*defend - dash*.18 + chamber*.088 +
            walk*.047*abs(step) + win*.091 - charge*.136 - slam*.332 - .038*punch,.962,fallen);
        const hip = vec(.012 + .02*breath + .151*punch + .099*kick -
            .084*recoil - .098*charge + .116*push + .157*slam,h,0);
        hip.x = lerp(hip.x,-.027,fallen);
        const hipYaw = lerp(.61 + .128*step - .52*chamber - .223*thrust*punch,1.48,fallen);
        hips.position.copy(hip);
        hips.rotation.y = hipYaw;
        body.position.copy(hip);
        body.rotation.set(0,twist,-lean,"ZXY");
        function anchor(x,y,z) {
            return vec(x,y,z).applyQuaternion(body.quaternion).add(hip);
        }
        const neck = anchor(0,.629,.035);
        head.position.copy(neck);
        head.rotation.set(lerp(.055+.04*breath-.28*recoil+.25*defend+.47*slam-.25*win,.17,fallen),
            lerp(1.067 + twist*.12 + recoil*.27,style === 3 ? .352 : .655,fallen),
            -lean*.21-.34*fallen,"ZYX");
        for(let j=0;j<2;j++) {
            const i = sides[j], lead = i === 1;
            const shoulder = anchor(i*.276,.507,.006);
            const guard = lead
                ? vec(.789+reach+.044*breath,h+.518+guardHeight+.046*cos(time*4+phase),-.121)
                : vec(.214+.023*breath,h+.57+guardHeight+.026*breath,.405);
            if (strike || rush) {
                if (i === thrust) {
                    guard.lerp(vec(1.452+swing,h+.61+swing*.46,0),punch);
                } else {
                    guard.lerp(vec(.003,h+.354,-i*.256),punch);
                }
            }
            guard.lerp(vec(.568+i*.029,h+.738,-i*.126),defend);
            guard.lerp(vec(.071,h+.266,-i*.404),charge);
            guard.lerp(vec(.996,h+.302,-i*.101),push);
            guard.lerp(vec(.239,h+1.26,-i*.2),smash ? charge : 0);
            guard.lerp(vec(.817,.136,-i*.152),slam);
            guard.lerp(lead ? vec(.287,h+.719,-.32) : vec(-.54,h+.26,.51),chamber);
            guard.lerp(vec(lead ? .55 : -.52,h+.2,-i*.503),dash);
            guard.lerp(vec(-.226,h+.213,-i*.599),recoil);
            guard.lerp(lead ? vec(.422,h+.286,-.338) : vec(-.317,h+1.206,.267),win);
            guard.lerp(vec(-.094,h-.096,-i*.557),fallen);
            const armHint = vec(-.48,-1,-i*.26);
            armHint.lerp(vec(.02,.04,-i),fallen);
            const extension = guard.clone().sub(shoulder).clampLength(.109,.806);
            guard.copy(shoulder).add(extension);
            const elbow = joint(shoulder,guard,.342,.41,armHint);
            align(upperArms[j],elbow,shoulder,.342,vec(0,0,-i));
            align(forearms[j],elbow,guard,.413,vec(.217,0,-i));
            const hipJoint = vec(i*.114,0,0).applyAxisAngle(up,hipYaw).add(hip);
            const stride = i*.25*step;
            const foot = vec(lead ? .458 : -.456,.104,-i*.154)
                .add(vec(stride*f.vx*.244,walk*max(0,i*cos(pace))*.154,stride*f.vz*.244));
            foot.lerp(vec(lead ? .322 : -.407,lead ? .482 : .173,-i*.191),air);
            foot.lerp(vec(lead ? .268 : -.674,lead ? .164 : .108,-i*.135),dash);
            foot.lerp(vec(lead ? .304 : -.33,.105,-i*.138),win);
            if (!lead) {
                foot.lerp(vec(.412,1.006,.193),chamber);
                foot.lerp(vec(1.148,1.296,.034),kick);
            } else {
                foot.lerp(vec(.102,.104,-.178),chamber);
            }
            foot.lerp(vec(-.078,.103+(.06*i),-.211*i),smooth(fallen,0,.57));
            feet[j].position.copy(foot);
            feet[j].rotation.set(!lead ? -.57*kick : 0,lerp(lead ? 1.399 : .133+1.39*chamber,1.387,fallen),
                -.32*air - .21*walk*max(0,i*cos(pace)),"ZYX");
            const knee = joint(hipJoint,foot,.465,.458,vec(lead ? 1 : .5,.144,-i*.65)
                .lerp(vec(.23,0,-i),fallen));
            const axis = vec(lead ? .937 : .43,0,lead ? -.37 : .895);
            align(thighs[j],knee,hipJoint,.465,axis);
            align(shins[j],foot,knee,.458,axis);
        }
        // KO tips the skeleton over its heels, maintaining ground contact.
        rig.rotation.z = fallen*1.548*mirror;
        const bounce = .211*mass*sin(PI*fallen)*(1-fallen);
        rig.position.set(mirror*.864*fallen,.231*mass*fallen+bounce,0);
        const pressure = dash + .45*punch + .7*push;
        for (let j=0; j<tails.length; j++) {
            const at = j < 2 ? neck.clone().add(vec(-.072,0,-.036)) : anchor(-.117,.084,.078);
            tails[j].wave(at,time+phase*.422,pressure+.55*slam);
            tails[j].mesh.scale.x = max(.109,1-fallen);
        }
        material.uniforms.flash.value = hurt ? .74*(1-smooth(t,.01,.116)) : 0;
        material.uniforms.power.value = (.84*charge+.45*push+.26*punch)
            + (f.energy >= 100 ? .21+.09*sin(7*time) : 0);
    }

    function dispose() {
        rig.traverse(obj=>obj.geometry?.dispose());
        material.dispose();
    }
    return {root,update,dispose,hands,feet};
}
