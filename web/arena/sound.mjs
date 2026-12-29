// Short synthesised impacts. Audio starts only after a user gesture.
let ctx, noise, output;
export function unlock() {
    if (!window.AudioContext) return;
    try {
        if (!ctx) {
            ctx = new AudioContext();
            output = ctx.createGain();
            output.gain.value = .46;
            output.connect(ctx.destination);
            noise = ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
            const samples = noise.getChannelData(0);
            for (let i=0;i<samples.length;i++) samples[i] = Math.random()*2-1;
        }
        if (ctx.state === "suspended") ctx.resume().catch(()=>{});
    } catch { ctx = null; }
}
function voice(from,to,volume,duration,noiseBand=false) {
    const source = noiseBand ? ctx.createBufferSource() : ctx.createOscillator();
    const level = ctx.createGain();
    const filter = noiseBand ? ctx.createBiquadFilter() : source;
    const t = ctx.currentTime;
    if (noiseBand) {
        source.buffer = noise;
        filter.type = "bandpass";
        source.connect(filter);
    }
    filter.frequency.setValueAtTime(from,t);
    filter.frequency.exponentialRampToValueAtTime(to,t+duration*.8);
    filter.connect(level);
    level.gain.setValueAtTime(.001,t);
    level.gain.linearRampToValueAtTime(volume,t+.006);
    level.gain.exponentialRampToValueAtTime(.001,t+duration);
    level.connect(output);
    source.start(t);
    source.stop(t+duration);
}
export function effect(id) {
    if (!ctx) return;
    switch(id) {
        case "ui": voice(760,310,.14,.068); break;
        case "jump": case "dash": case "light": case "heavy":
            voice(550,2600,id==="light"?.25:.45,id==="heavy"?.24:.16,true); break;
        case "land": voice(130,49,.26,.14); break;
        case "hit": case "break":
            voice(178,33,.88,.31);
            voice(4700,250,.89,.23,true);
            if (id==="break") voice(2160,419,.26,.39); break;
        case "block": case "parry":
            voice(130,65,.61,.21); voice(4850,900,.52,.25,true);
            voice(id==="parry"?1450:880,715,.18,id==="parry"?.53:.19); break;
        case "ultimate": case "special":
            voice(50,290,.61,.46);
            voice(300,3600,.71,.48,true);
            if (id==="ultimate") voice(110,36,.87,.85); break;
        case "round": case "ko":
            voice(216,41,.9,.61); voice(2800,160,.72,.63,true); break;
    }
}
