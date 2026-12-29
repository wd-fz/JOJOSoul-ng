import * as T from "./three.mjs";
import { createStage, glowMap, COLORS } from "./stage.mjs";
import { createFighter } from "./fighter.mjs";

const vec = (x=0, y=0, z=0) => new T.Vector3(x,y,z);
const { sin, cos, max, min, abs, random, PI, exp } = Math;
const glow = glowMap();
const ring = new T.RingGeometry(.91, 1, 48);
const plane = new T.PlaneGeometry();
const ball = new T.IcosahedronGeometry(1, 1);
const flat = {depthWrite:false, transparent:true, side:T.DoubleSide};
const add = {...flat, blending:T.AdditiveBlending};

function shadow() {
    const shade = new T.Mesh(plane, new T.MeshBasicMaterial({...flat, map:glow, color:0x070516}));
    shade.rotation.x = -PI / 2;
    return shade;
}

function aura(color, amount) {
    return new T.Sprite(new T.SpriteMaterial({...add, map:glow, color, opacity:amount}));
}

function makePlayer(f, scene) {
    const model = createFighter(f.style, f.player);
    const color = COLORS[f.style];
    const shade = [shadow(), shadow(), shadow()];
    const fists = model.hands.map(() => aura(color, .45));
    const halo = aura(color, .65);
    const shield = new T.Mesh(ball, new T.MeshBasicMaterial({...add,color,opacity:.22,wireframe:true}));
    const group = new T.Group();
    group.add(model.root, ...shade, ...fists, halo, shield);
    scene.add(group);
    const foot = vec();
    function update(p, t, dt) {
        model.update(p,t,dt);
        model.root.updateMatrixWorld();
        shade[0].position.set(p.x,.005,p.z);
        shade[0].scale.set(2.8,.99,1);
        shade[0].material.opacity = .94 - p.y * .33;
        const powered = p.action === "special" || p.action === "ultimate";
        const living = p.action !== "ko";
        halo.visible = living && (powered || p.action === "dash" || p.energy >= 100);
        halo.scale.setScalar(powered ? 3 : 2);
        halo.position.set(p.x,p.y + .93,p.z - .32);
        halo.material.opacity = powered ? .92 : .45;
        shield.visible = p.action === "block" || p.action === "parry";
        shield.position.set(p.x + p.fx * .22, p.y + .95,p.z + p.fz * .22);
        shield.scale.set(.61,.98,.61);
        fists.forEach((sprite,i) => {
            const footShadow = shade[i+1];
            model.feet[i].getWorldPosition(foot);
            footShadow.position.set(foot.x,.009,foot.z);
            footShadow.scale.set(1.17,.62,1);
            footShadow.material.opacity = max(0,1.28 - foot.y * 1.4);
            sprite.visible = living;
            model.hands[i].getWorldPosition(sprite.position);
            sprite.scale.setScalar((powered ? 1 : .5) + .073*sin(11*t+i*5));
            sprite.material.opacity = powered || p.action === "light" ? .94 : .55;
        });
    }
    return {update, fists, model, dispose() {
        scene.remove(group);
        model.dispose();
        for (const obj of [...shade, ...fists, halo, shield]) obj.material.dispose();
    }};
}

function effects(scene) {
    const dummy = new T.Object3D(), spark = new T.OctahedronGeometry();
    const streak = new T.InstancedMesh(spark, new T.MeshBasicMaterial(), 360);
    streak.frustumCulled = false;
    const bits = [], flashes = [], shots = new Map();
    scene.add(streak);
    function burst(position, color, count, scale, upward = false) {
        for (let j = 0; j < count; j++) {
            const a = random()*PI*2, speed = scale*(1 + random()*4);
            const v = vec(cos(a),upward ? .66+random()*2 : sin(a),random()-.44).multiplyScalar(speed);
            const p = position.clone().addScaledVector(v,.02);
            bits.push({p,v,color:new T.Color(j%3 ? color : 0xfff5bc),life:.14+random()*.32,
                radius: (.007+random()*.02)*min(1,scale+.4)});
        }
    }
    function flash(position, color, radius, ground) {
        const circle = new T.Mesh(ring,new T.MeshBasicMaterial({...add,color}));
        circle.position.copy(position);
        if (ground) circle.rotation.x = -PI/2;
        const light = aura(color, .97);
        light.position.copy(position);
        light.position.z += .2;
        scene.add(circle, light);
        flashes.push({circle,light,radius,t:0});
    }
    function event(e,f) {
        const pos = vec(e.x,e.y,e.z);
        const color = COLORS[f.style];
        if (["hit","block","break","parry","ko"].includes(e.type)) {
            const impact = e.type === "block" || e.type === "parry" ? 0x85fbff : 0xff9224;
            pos.z += .29;
            pos.x -= f.fx * .22;
            burst(pos,impact,e.damage >= 10 ? 40 : 23,1.48);
            flash(pos,impact,e.damage >= 10 ? .99 : .63);
        } else if (["dash","land","jump","special","ultimate"].includes(e.type)) {
            pos.y = f.y+.05;
            burst(pos,color,13,.59,true);
            flash(pos,color,e.type === "ultimate" ? 2.7 : 1.15,true);
        }
    }
    function projectile(s) {
        const group = new T.Group();
        const c = COLORS[s.style];
        const star = new T.Mesh(ball,new T.MeshBasicMaterial({color:0xffface}));
        star.scale.setScalar(.47);
        const shell = new T.Mesh(ball,new T.MeshBasicMaterial({...add,color:c,opacity:.86}));
        const light = aura(c,1);
        light.scale.setScalar(6);
        group.add(star,shell,light);
        for (const k of [-1,1]) {
            const arc = new T.Mesh(ring,new T.MeshBasicMaterial({...add,color:c}));
            arc.rotation.set(.65*k,.81*k,0);
            arc.scale.setScalar(1.21);
            group.add(arc);
        }
        group.scale.setScalar(s.radius);
        scene.add(group);
        shots.set(s.id, group);
        return group;
    }
    function clear(obj) {
        scene.remove(obj);
        obj.traverse(m => m.material?.dispose());
    }
    function reset() {
        for (const {circle,light} of flashes) { clear(circle); clear(light); }
        for (const shot of shots.values()) clear(shot);
        shots.clear();
        bits.length = flashes.length = 0;
    }
    function update(m, players, t, dt, reduced) {
        for (const [id, shot] of shots) {
            if (!m.shots.some(s => s.id === id)) {
                clear(shot);
                shots.delete(id);
            }
        }
        for (const s of m.shots) {
            const obj = shots.get(s.id) || projectile(s);
            obj.position.set(s.x,s.y,s.z);
            obj.rotation.z = t*10;
            burst(obj.position,COLORS[s.style],s.ultimate?10:4,.74);
        }
        m.fighters.forEach((f,i) => {
            if (f.action === "ko" || !dt) return;
            const attack = ["light","heavy","special","ultimate"].includes(f.action);
            const charge = f.action === "ultimate" || f.action === "special";
            const pos = vec();
            for (const punch of players[i].fists) {
                if (attack || (!reduced && random() < dt*9)) {
                    burst(punch.position,COLORS[f.style],charge ? 4 : 1,charge ? .6 : .18,true);
                }
            }
            if (f.action === "heavy") {
                players[i].model.feet[1].getWorldPosition(pos);
                burst(pos,COLORS[f.style],3,.42);
            }
            if (f.action === "special" && f.style === 2 && f.frame === f.move.startup) {
                flash(vec(f.x,.07,f.z),COLORS[2],2.6,true);
            }
        });
        for (let i=flashes.length-1;i>=0;i--) {
            const s = flashes[i];
            s.t += dt;
            const life = max(0, 1-s.t/.32);
            if (!life) {
                clear(s.circle); clear(s.light);
                flashes.splice(i,1);
            } else {
                s.circle.scale.setScalar(s.radius*(1-life*life));
                s.light.scale.setScalar(s.radius*(3+life));
                s.circle.material.opacity = .82*life;
                s.light.material.opacity = life*life;
            }
        }
        if (bits.length > 360) bits.splice(0,bits.length-360);
        let n = 0;
        for (let i = bits.length-1;i>=0;i--) {
            const b = bits[i];
            b.life -= dt;
            if (b.life <= 0 || b.p.y < 0) {
                bits.splice(i,1); continue;
            }
            b.v.y -= dt*3.2;
            b.p.addScaledVector(b.v,dt);
            dummy.position.copy(b.p);
            dummy.rotation.z = Math.atan2(b.v.y,b.v.x);
            dummy.scale.set(.019*b.v.length()+.01,b.radius,b.radius).multiplyScalar(min(1,b.life*7));
            dummy.updateMatrix();
            streak.setMatrixAt(n,dummy.matrix);
            streak.setColorAt(n++,b.color);
        }
        streak.count = n;
        streak.instanceMatrix.needsUpdate = true;
        if (n) streak.instanceColor.needsUpdate = true;
    }
    return {event,update,reset};
}

export function createView(canvas, sky) {
    const renderer = new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:"high-performance"});
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(33,1,.1,65);
    const foliage = createStage(scene,glow);
    const fx = effects(scene);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const focus = vec(), desired = vec(), look = vec();
    let players = [], time = 0, shake = 0, quality = 1, sample = 0, frames = 0;
    function resize() {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        camera.aspect = w/h;
        camera.updateProjectionMatrix();
        const ratio = min(1.75,devicePixelRatio,Math.sqrt(2400000/(w*h))) *
            max(quality,min(1,Math.sqrt(280000/(w*h))));
        renderer.setSize(Math.round(w*ratio),Math.round(h*ratio),false);
    }
    new ResizeObserver(resize).observe(canvas);
    resize();
    function reset(m) {
        players.forEach(p => p.dispose());
        players = m.fighters.map(f => makePlayer(f, scene));
        shake = 0;
        fx.reset();
        render(m,0,true);
    }
    function event(e,m) {
        if (e.player < 0) return;
        fx.event(e,m.fighters[e.player]);
        if (e.type === "hit" || e.type === "break") shake = e.damage > 10 ? .11 : .05;
        if (e.type === "ko" || e.type === "ultimate") shake = .15;
    }
    function render(m,dt,instant=false) {
        time += dt;
        const [a,b] = m.fighters;
        const dz = abs(b.z-a.z), dx = abs(b.x-a.x), jump = max(a.y,b.y);
        // Keep the near fighter inside frame on the depth axis as well as X.
        const z = (a.z+b.z)*.5;
        const x = (a.x+b.x)*.5;
        const rise = max(0,1.85-dx)*min(dz,.95);
        const tall = camera.aspect < 1;
        const h = max(3.57+min(1,dx/3.6)*.38+jump*.78, (dx+(tall ? 2.12 : 2.55))/camera.aspect);
        const distance = h/(2*Math.tan(PI*33/360)) + dz*.49;
        const y = (tall ? 1.16 : 1.09) + jump*.42;
        const follow = instant ? 1 : 1-exp(-dt*11);
        focus.lerp(look.set(x,y,z),follow);
        desired.set(x, y + .51 + rise*1.18 + (tall ? .6 : 0), z+distance);
        camera.position.lerp(desired,follow);
        if (!reduce.matches && shake > .001) {
            camera.position.x += shake*(random()-.5);
            camera.position.y += shake*(random()-.5);
        }
        shake *= exp(-15*dt);
        camera.lookAt(focus);
        sky.style.transform = "translateX(" + (-focus.x*.45) + "%)";
        players.forEach((p,i) => p.update(m.fighters[i],time,dt));
        fx.update(m,players,time,dt,reduce.matches);
        foliage(reduce.matches ? 0 : time);
        renderer.render(scene,camera);
        // Reduce pixel cost on software WebGL and low-power devices.
        if (dt && quality > .54 && document.body.dataset.state==="fight") {
            sample += dt;
            if (++frames >= 45) {
                if (sample > 1.72) {
                    quality *= .8;
                    resize();
                }
                frames = sample = 0;
            }
        }
    }
    return {reset,render,event};
}
