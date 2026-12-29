import * as T from "./three.mjs";

export const COLORS = [0x21e7ff, 0xff4b12, 0xffb72e, 0x27ffce, 0xc057ff];

function surface(w, h, paint) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    paint(canvas.getContext("2d"));
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    return texture;
}

export function glowMap() {
    return surface(128, 128, c => {
        const glow = c.createRadialGradient(64, 64, 0, 64, 64, 64);
        for (const [at, alpha] of [[0, 1], [.13, .79], [.29, .42], [.6, .09], [1, 0]]) {
            glow.addColorStop(at, "rgba(255,255,255," + alpha + ")");
        }
        c.fillStyle = glow;
        c.fillRect(0, 0, 128, 128);
    });
}

// Baked timber grain and brass inlay share one surface. All floor marks
// stay in world space as the camera tracks the fighters.
function boards() {
    let state = 621;
    const rand = () => (state = state * 16807 % 2147483647) / 2147483647;
    const texture = surface(3072, 1536, c => {
        c.fillStyle = "#1f1121";
        c.fillRect(0, 0, 3072, 1536);
        for (let y = 0; y < 1536; y += 56) {
            for (let x = -rand() * 650; x < 3072;) {
                const w = Math.round(530 + rand() * 450);
                const color = 34 + rand() * 8;
                const grain = c.createLinearGradient(x, y, x, y + 54);
                grain.addColorStop(0, "hsl(14, 38%, " + color + "%)");
                grain.addColorStop(.3, "hsl(11, 38%, " + (color - 7) + "%)");
                grain.addColorStop(1, "hsl(5, 23%, " + (color - 10) + "%)");
                c.fillStyle = grain;
                c.fillRect(x + 2, y + 1, w - 3, 53);
                for (let i = 0; i < 125; i++) {
                    c.fillStyle = rand() > .55 ? "#ffd89427" : "#140d332c";
                    c.fillRect(x + rand() * (w - 131), y + rand() * 52, 9 + rand() * 120, rand() * 1.7);
                }
                for (const dx of [12, w - 12]) {
                    c.fillStyle = "#26192c";
                    c.beginPath();
                    c.arc(x + dx, y + 27, 3, 0, 7);
                    c.fill();
                }
                c.fillStyle = "#ffb96d86";
                c.fillRect(x, y + 52, w, 1.4);
                x += w;
            }
        }
        c.translate(1536, 768);
        c.fillStyle = c.strokeStyle = "#ffca75ac";
        for (const sign of [-1, 1]) {
            for (const [gap, size] of [[358, 4], [368, 1]]) {
                c.fillRect(-845, gap * sign, 1690, size);
                c.fillRect(3 * gap * sign - 224 * sign, -358, size, 716);
            }
        }
        for (const [radius, line] of [[15, 4], [48, 2], [107, 2], [122, 5], [278, 2], [293, 6], [324, 3]]) {
            c.lineWidth = line;
            c.beginPath();
            c.arc(0, 0, radius, 0, Math.PI * 2);
            c.stroke();
        }
        for (let i = 0; i < 48; i++) {
            c.rotate(Math.PI / 24);
            c.beginPath();
            c.moveTo(-8, 317);
            c.lineTo(0, 300);
            c.lineTo(8, 317);
            c.fill();
            if (i % 6) continue;
            c.beginPath();
            c.moveTo(0, 79);
            c.lineTo(30, 166);
            c.lineTo(0, 265);
            c.lineTo(-30, 166);
            c.closePath();
            c.stroke();
            c.fillRect(-2, 44, 4, 170);
        }
        c.resetTransform();
        const sunset = c.createLinearGradient(0, 350, 0, 1060);
        sunset.addColorStop(0, "#ff995b62");
        sunset.addColorStop(.6, "#923a4411");
        sunset.addColorStop(1, "#0b09189f");
        c.fillStyle = sunset;
        c.fillRect(0, 0, 3072, 1536);
    });
    texture.anisotropy = 4;
    return texture;
}

export function createStage(scene, glow) {
    const floor = new T.Mesh(new T.PlaneGeometry(24, 12),
        new T.MeshPhongMaterial({map: boards(), specular: 0xb96848, shininess: 42}));
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    scene.add(new T.HemisphereLight(0xfff2ef, 0x9c92ae, 1.75));
    const key = new T.DirectionalLight(0xffecd1, 2.05);
    key.position.set(4, 6, 5);
    const sun = new T.DirectionalLight(0xffbc81, 3);
    sun.position.set(0, 3, -8);
    scene.add(key, sun);

    // All static shrine architecture takes a handful of instanced draws.
    const cube = new T.BoxGeometry();
    const cylinder = new T.CylinderGeometry(.5, .5, 1, 12);
    const roof = new T.CylinderGeometry(.13, .72, 1, 4).rotateY(Math.PI / 4);
    const ball = new T.SphereGeometry(.5, 12, 10);
    const dark = 0x211525, red = 0x922428, gold = 0xc07830, ember = 0xffb241;
    const batches = new Map();
    const lamp = new T.MeshBasicMaterial();
    const wood = new T.MeshLambertMaterial();
    function part(geometry, x, y, z, sx, sy, sz, color, angle = 0) {
        const matrix = new T.Matrix4().makeRotationZ(angle);
        matrix.scale(new T.Vector3(sx, sy, sz));
        matrix.setPosition(x, y, z);
        const material = color === ember ? lamp : wood;
        const id = geometry.id + ":" + material.id;
        if (!batches.has(id)) batches.set(id, { geometry, material, items: [] });
        batches.get(id).items.push({matrix, color: new T.Color(color)});
    }
    const lanternGlow = new T.SpriteMaterial({map: glow, color: 0xff5918,
        blending: T.AdditiveBlending, depthWrite: false});
    function light(x, y, z, size) {
        const fire = new T.Sprite(lanternGlow);
        fire.position.set(x, y, z + .19);
        fire.scale.setScalar(size);
        scene.add(fire);
    }
    for (let i = -7; i <= 7; i++) {
        const x = i * 1.6;
        part(cube, x, .24, -3.9, .13, .48, .13, dark);
        part(cube, x, .5, -3.9, .16, .10, .16, gold);
        part(cube, x, .58, -3.9, .21, .07, .21, dark);
        if (i % 2) {
            part(cube, x, .75, -3.9, .19, .28, .19, ember);
            part(cube, x, .76, -3.8, .018, .29, .01, dark);
            part(cube, x, .9, -3.9, .31, .06, .31, dark);
            part(roof, x, 1.01, -3.9, .39, .18, .39, dark);
            part(ball, x, 1.13, -3.9, .06, .11, .06, gold);
            light(x, .75, -3.9, 1.3);
        }
    }
    for (const [y, width, color] of [[.08, .1, red], [.35,.04,dark], [.44,.065,red], [.477,.017,gold]]) {
        part(cube, 0, y, -3.9, 24, width, .11, color);
    }
    for (let i = -55; i <= 55; i++) {
        if (i % 8) part(cube, i * .2, .216, -3.9, .026, .31, .026, dark);
    }

    // Vermilion pillars, suspended lanterns and shrine ropes on the rear edge.
    for (const side of [-1, 1]) {
        for (let col = 0; col < 2; col++) {
            const x = side * (4.45 + col * 4.4), z = -3.6;
            for (const [y, w, h, color] of [[2.3,.38,4.6,red],[.43,.405,.86,dark],
                [.86,.43,.075,gold],[.15,.51,.22,dark],[2.69,.4,.08,gold],[3.85,.44,.29,dark]]) {
                part(cylinder, x, y, z, w, h, w, color);
            }
            part(cube,x,3.57,z,1.56,.14,.17,dark);
            part(cube,x,3.7,z,1.75,.18,.18,red);
            const hanging = x - side * .5;
            part(cylinder,hanging,3.31,z,.017,.6,.017,dark);
            part(ball,hanging,2.91,z,.4,.61,.4,ember);
            for (let k = -4; k <= 4; k++) {
                const w = .41 * Math.sqrt(1 - (k / 5) ** 2);
                part(cylinder,hanging,2.91 + k * .06,z,w,.008,w,red);
            }
            for (const y of [3.19,2.62]) part(cylinder,hanging,y,z,.22,.055,.22,dark);
            part(cylinder,hanging,2.49,z,.045,.22,.045,red);
            light(hanging, 2.93, z, 1.9);
        }
        const sag = t => 3.73 - .74 * (2*t - t*t);
        for (let j = 0; j < 20; j++) {
            const t = j / 20;
            const dy = sag(t + .05) - sag(t);
            const x = side * 4.45 * (.975 - t);
            part(cube,x,sag(t) + dy / 2,-3.75,.24,.022,.024,dark,-side * dy / .22);
            if (j % 4 === 2) {
                for (let k = 0; k < 3; k++) {
                    part(cube,x,sag(t) - .06 - k * .068,-3.75,.061,.1,.014,0xffd8aa,k % 2 ? -.42 : .42);
                }
            }
        }
    }
    for (const {geometry, material, items} of batches.values()) {
        const mesh = new T.InstancedMesh(geometry, material, items.length);
        items.forEach(({matrix, color}, i) => {
            mesh.setMatrixAt(i, matrix);
            mesh.setColorAt(i, color);
        });
        scene.add(mesh);
    }
    const leaf = new T.OctahedronGeometry(1);
    const leaves = new T.InstancedMesh(leaf, new T.MeshBasicMaterial(), 115);
    const temp = new T.Object3D();
    const foliage = Array.from({length: leaves.count}, (_, i) => {
        leaves.setColorAt(i, new T.Color([0xd43118,0xff802b,0xec5223,0xffc552][i % 4]));
        return [Math.random() * 20, Math.random() * 6, Math.random() * 7 - 4.3, .018 + Math.random() * .038];
    });
    leaves.frustumCulled = false;
    scene.add(leaves);
    return time => {
        foliage.forEach(([x,y,z,s],i) => {
            const h = (y + 6 - (time * (.35 + s * 3)) % 6) % 6;
            temp.position.set((x + time * (.65 + s * 5)) % 20 - 10, h + .09 * Math.sin(i + time * 2), z);
            temp.rotation.set(i + time * 4, i * 2 + time * 2, i + Math.sin(time + i));
            temp.scale.set(s, .49*s, .08*s);
            temp.updateMatrix();
            leaves.setMatrixAt(i, temp.matrix);
        });
        leaves.instanceMatrix.needsUpdate = true;
    };
}
