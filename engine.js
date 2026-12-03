'use strict';
// ============================================================================
//  GuardTower — Engine (estado, regras, loop e entrada)
// ============================================================================
const CFG = gameData.config;
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
let DPR = 1;

const G = {
    estado: 'carregando',      // carregando | menu | jogando | pausado | derrota | vitoria
    mapaId: 'bairro', mapa: null, fundo: null,
    dificuldade: localStorage.getItem('guardTower.dificuldade') || 'normal',
    torres: [], torrePorCelula: {},
    inimigos: [], guardas: [], viaturas: [], projeteis: [], raios: [], particulas: [], textos: [], corpos: [],
    dinheiro: 0, vida: 0, vidaMax: 0, onda: 0, pontos: 0, abates: 0,
    velocidade: 1, tempo: 0,
    fila: [], tempoOnda: 0, contagem: null, bonusPendente: 0,
    construir: null, selecionada: null, hover: null,
    cd: { viatura: 0, panico: 0 },
    shake: 0, flashBase: 0, flashPanico: 0, alarmeNivel: 0, alarmeAtivo: false,
    som: localStorage.getItem('guardTower.som') !== '0',
    idSeq: 1,
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const totalOndas = () => gameData.ondas.length;
const nivelTorre = (t) => gameData.torres[t.tipo].niveis[t.nivel];
const dificuldadeAtual = () => gameData.dificuldades[G.dificuldade] || gameData.dificuldades.normal;

// ============================================================================
//  SOM (sintetizado com WebAudio — sem arquivos)
// ============================================================================
const Som = (() => {
    let ac = null;
    const ultimo = {};
    const intervaloMin = { tiro: 0.06, drone: 0.06, moeda: 0.06, zap: 0.1, dano: 0.15, guarda: 0.3, alarme: 3 };
    function audio() {
        if (!ac) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            ac = new AC();
        }
        if (ac.state === 'suspended') ac.resume();
        return ac;
    }
    function tom(freq, dur, tipo = 'square', vol = 0.05, freqFim = null, atraso = 0) {
        const a = audio(); if (!a) return;
        const t0 = a.currentTime + atraso;
        const o = a.createOscillator(), g = a.createGain();
        o.type = tipo; o.frequency.setValueAtTime(freq, t0);
        if (freqFim) o.frequency.exponentialRampToValueAtTime(freqFim, t0 + dur);
        g.gain.setValueAtTime(vol, t0);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g).connect(a.destination);
        o.start(t0); o.stop(t0 + dur + 0.02);
    }
    function ruido(dur, vol) {
        const a = audio(); if (!a) return;
        const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
        const s = a.createBufferSource(), g = a.createGain();
        s.buffer = buf; g.gain.value = vol;
        s.connect(g).connect(a.destination); s.start();
    }
    const sons = {
        tiro: () => tom(820, 0.06, 'square', 0.02, 260),
        drone: () => tom(1500, 0.04, 'square', 0.012, 800),
        zap: () => { ruido(0.12, 0.04); tom(140, 0.14, 'sawtooth', 0.025, 60); },
        moeda: () => { tom(988, 0.06, 'square', 0.018); tom(1319, 0.1, 'square', 0.018, null, 0.06); },
        dano: () => tom(180, 0.3, 'sawtooth', 0.06, 50),
        construir: () => { tom(523, 0.08, 'triangle', 0.06); tom(784, 0.12, 'triangle', 0.06, null, 0.08); },
        melhorar: () => [523, 659, 784, 1047].forEach((f, i) => tom(f, 0.1, 'triangle', 0.05, null, i * 0.06)),
        vender: () => { tom(784, 0.08, 'triangle', 0.05); tom(523, 0.12, 'triangle', 0.05, null, 0.08); },
        erro: () => tom(180, 0.15, 'square', 0.035, 140),
        onda: () => [440, 554, 659].forEach((f, i) => tom(f, 0.16, 'triangle', 0.05, null, i * 0.12)),
        alarme: () => { for (let i = 0; i < 4; i++) tom(i % 2 ? 660 : 880, 0.13, 'square', 0.025, null, i * 0.14); },
        sirene: () => { tom(650, 0.6, 'sawtooth', 0.025, 1100); tom(1100, 0.6, 'sawtooth', 0.025, 650, 0.6); },
        panico: () => { ruido(0.4, 0.06); tom(1200, 0.5, 'square', 0.03, 300); },
        guarda: () => tom(600, 0.1, 'triangle', 0.04, 900),
        vitoria: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tom(f, 0.18, 'triangle', 0.06, null, i * 0.13)),
        derrota: () => [392, 330, 262, 196].forEach((f, i) => tom(f, 0.3, 'sawtooth', 0.04, null, i * 0.22)),
    };
    function tocar(nome) {
        if (!G.som || !sons[nome]) return;
        const agora = performance.now() / 1000;
        if (ultimo[nome] && agora - ultimo[nome] < (intervaloMin[nome] || 0.03)) return;
        ultimo[nome] = agora;
        try { sons[nome](); } catch (_) { /* áudio indisponível */ }
    }
    return { tocar, destravar: audio };
})();

// ============================================================================
//  MAPA
// ============================================================================
function montarMapa(id) {
    const def = gameData.mapas[id];
    const grid = def.grid.map(l => [...l]);
    const linhas = grid.length, cols = grid[0].length;
    let L = null, C = null;
    const slots = [];
    for (let y = 0; y < linhas; y++) for (let x = 0; x < cols; x++) {
        const ch = grid[y][x];
        if (ch === 'L') L = { x, y };
        else if (ch === 'C') C = { x, y };
        else if (ch === '+') slots.push({ x, y });
    }
    const ehRua = (x, y) => y >= 0 && y < linhas && x >= 0 && x < cols && '#LC'.includes(grid[y][x]);

    // caminho mais curto L -> C pelas ruas (BFS)
    const chave = (p) => p.x + ',' + p.y;
    const anterior = { [chave(L)]: null };
    const fila = [L];
    while (fila.length) {
        const p = fila.shift();
        if (p.x === C.x && p.y === C.y) break;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const n = { x: p.x + dx, y: p.y + dy };
            if (ehRua(n.x, n.y) && !(chave(n) in anterior)) { anterior[chave(n)] = p; fila.push(n); }
        }
    }
    if (!(chave(C) in anterior)) throw new Error(`Mapa "${id}" sem caminho entre L e C`);
    const caminho = [];
    for (let p = C; p; p = anterior[chave(p)]) caminho.unshift(p);
    const pontos = caminho.map(p => ({ x: p.x * TC + TC / 2, y: p.y * TC + TC / 2 }));

    return {
        id, def, grid, linhas, cols, L, C, slots, ehRua, caminho, pontos,
        comprimento: (pontos.length - 1) * TC,
        largura: cols * TC, altura: linhas * TC,
    };
}

function carregarMapa(id) {
    G.mapaId = id;
    G.mapa = montarMapa(id);
    DPR = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(G.mapa.largura * DPR);
    canvas.height = Math.round(G.mapa.altura * DPR);
    canvas.parentElement.style.setProperty('--proporcao', `${G.mapa.cols} / ${G.mapa.linhas}`);
    G.fundo = criarCanvasFundo(G.mapa, DPR);
}

// posição a uma distância d (px) ao longo do caminho
function posCaminho(d) {
    const p = G.mapa.pontos, n = p.length;
    const i = clamp(Math.floor(d / TC), 0, n - 2);
    const t = clamp((d - i * TC) / TC, 0, 1);
    const a = p[i], b = p[i + 1];
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx: Math.sign(b.x - a.x), dy: Math.sign(b.y - a.y) };
}

function posicionar(ent, sentido) {
    const p = posCaminho(ent.d);
    const off = ent.off || 0;
    ent.x = p.x - p.dy * off;
    ent.y = p.y + p.dx * off;
    const dx = p.dx * sentido;
    if (dx < 0) ent.olhaEsq = true; else if (dx > 0) ent.olhaEsq = false;
    ent.ang = Math.atan2(p.dy * sentido, p.dx * sentido);
}

// ============================================================================
//  PARTIDA
// ============================================================================
function novoJogo(mapaId) {
    carregarMapa(mapaId);
    Object.assign(G, {
        torres: [], torrePorCelula: {},
        inimigos: [], guardas: [], viaturas: [], projeteis: [], raios: [], particulas: [], textos: [], corpos: [],
        dinheiro: Math.round(CFG.dinheiroInicial * dificuldadeAtual().dinheiro), vida: CFG.vidaBase, vidaMax: CFG.vidaBase,
        onda: 0, pontos: 0, abates: 0, tempo: 0,
        fila: [], tempoOnda: 0, contagem: null, bonusPendente: 0,
        construir: null, selecionada: null,
        cd: { viatura: 0, panico: 0 },
        shake: 0, flashBase: 0, flashPanico: 0, alarmeNivel: 0, alarmeAtivo: false,
        estado: 'jogando',
    });
    UI.aoIniciarPartida();
}

function alternarPausa() {
    if (G.estado === 'jogando') { G.estado = 'pausado'; UI.mostrarPausa(); }
    else if (G.estado === 'pausado') { G.estado = 'jogando'; UI.fecharOverlay(); }
}

const chaveRecorde = (mapaId, dif) => `guardTower.recorde.${mapaId}.${dif || G.dificuldade}`;
function recorde(mapaId, dif) { return +(localStorage.getItem(chaveRecorde(mapaId, dif)) || 0); }

function fimDeJogo(vitoria) {
    G.estado = vitoria ? 'vitoria' : 'derrota';
    if (vitoria) G.pontos += G.vida * 50;
    const anterior = recorde(G.mapaId);
    const novoRecorde = G.pontos > anterior;
    if (novoRecorde) localStorage.setItem(chaveRecorde(G.mapaId), String(G.pontos));
    G.construir = null; G.selecionada = null;
    Som.tocar(vitoria ? 'vitoria' : 'derrota');
    UI.mostrarFim(vitoria, novoRecorde);
}

// ============================================================================
//  ONDAS
// ============================================================================
function podeChamarOnda() {
    return G.estado === 'jogando' && G.fila.length === 0 && G.onda < totalOndas();
}

function bonusAntecipacao() {
    return G.contagem !== null ? Math.floor(G.contagem * CFG.bonusChamadaAntecipada) : 0;
}

function chamarOnda() {
    if (!podeChamarOnda()) return;
    const bonus = bonusAntecipacao();
    if (bonus > 0) {
        G.dinheiro += bonus;
        textoFlutuante(G.mapa.largura / 2, 40, `+$${bonus} por antecipar`, COR.lima, 16);
    }
    const grupos = gameData.ondas[G.onda];
    G.onda++;
    let t = 0.3;
    G.fila = [];
    for (const gr of grupos) {
        t += gr.espera || 0;
        for (let i = 0; i < gr.qtd; i++) { G.fila.push({ t, tipo: gr.tipo }); t += gr.intervalo; }
    }
    G.fila.sort((a, b) => a.t - b.t);
    G.tempoOnda = 0;
    G.contagem = null;
    G.bonusPendente += CFG.bonusOnda(G.onda);
    Som.tocar('onda');
    const tipos = new Set(grupos.map(g => g.tipo));
    if (tipos.has('chefe')) UI.toast('⚠ Chefe da Quadrilha a caminho!', 'perigo');
    else UI.toast(`Onda ${G.onda} a caminho!`);
    if (tipos.has('hacker') && !gameData.ondas.slice(0, G.onda - 1).some(o => o.some(g => g.tipo === 'hacker'))) {
        UI.toast('Hackers são camuflados: use Câmera CFTV para revelá-los!', 'dica', 6000);
    }
}

function atualizarOnda(dt) {
    if (G.fila.length) {
        G.tempoOnda += dt;
        while (G.fila.length && G.fila[0].t <= G.tempoOnda) criarInimigo(G.fila.shift().tipo);
        if (!G.fila.length && G.onda < totalOndas()) G.contagem = CFG.tempoEntreOndas;
    } else if (G.contagem !== null) {
        G.contagem -= dt;
        if (G.contagem <= 0) { G.contagem = null; chamarOnda(); }
    }
    if (!G.fila.length && G.inimigos.length === 0) {
        if (G.bonusPendente > 0) {
            G.dinheiro += G.bonusPendente;
            UI.toast(`Rua limpa! +$${G.bonusPendente}`, 'sucesso');
            Som.tocar('moeda');
            G.bonusPendente = 0;
        }
        if (G.onda >= totalOndas()) fimDeJogo(true);
    }
}

function criarInimigo(tipo) {
    const def = gameData.inimigos[tipo];
    const mult = (1 + CFG.escalaVidaPorOnda * (G.onda - 1)) * (G.mapa.def.multVida || 1) * dificuldadeAtual().vida;
    const vida = Math.round(def.vida * mult);
    const e = {
        id: G.idSeq++, tipo, def, vida, vidaMax: vida,
        d: 0, off: (Math.random() - 0.5) * 0.24 * TC, x: 0, y: 0,
        fase: Math.random() * 6, golpe: 0, atordoado: 0, lento: 0, marca: 0, revelado: false,
        flash: 0, cdAtaque: 0, parado: false, morto: false,
    };
    posicionar(e, 1);
    G.inimigos.push(e);
}

// ============================================================================
//  COMBATE
// ============================================================================
function visivelPara(e, t) {
    if (!e.def.camuflado || e.revelado) return true;
    const def = gameData.torres[t.tipo];
    return !!(def.veCamuflado || nivelTorre(t).veCamuflado);
}

function causarDano(e, dano, fonte) {
    if (e.morto) return;
    const arm = e.def.armadura || 0;
    let d = dano - (fonte === 'cerca' ? arm * 0.5 : arm);
    d = Math.max(dano * 0.25, d) * (1 + e.marca);
    e.vida -= d;
    e.flash = 1;
    if (e.vida <= 0) matarInimigo(e);
}

function matarInimigo(e) {
    e.morto = true;
    G.corpos.push({ tipo: e.tipo, id: e.id, x: e.x, y: e.y, olhaEsq: e.olhaEsq, escala: e.def.escala, fase: e.fase, vida: 0.75, max: 0.75 });
    const rec = e.def.recompensa;
    G.dinheiro += rec;
    G.pontos += rec * 10 + G.onda * 5;
    G.abates++;
    textoFlutuante(e.x, e.y - TC * 0.5, `+$${rec}`, '#ffe066', e.def.chefe ? 18 : 13);
    explosao(e.x, e.y, e.def.chefe ? 30 : 10, ['#ffe066', '#ffd54a', '#ffffff', e.def.tinta || '#ff7043']);
    if (e.def.chefe) { G.shake = 10; UI.toast('Chefe da Quadrilha neutralizado!', 'sucesso'); }
    Som.tocar('moeda');
}

function danoNaBase(e) {
    e.morto = true;
    G.vida = Math.max(0, G.vida - e.def.danoBase);
    G.shake = Math.max(G.shake, e.def.chefe ? 14 : 7);
    G.flashBase = 1;
    const c = G.mapa.C;
    textoFlutuante(c.x * TC + TC / 2, c.y * TC, `-${e.def.danoBase}`, '#ff5252', 16);
    Som.tocar('dano');
    if (G.vida <= 0) fimDeJogo(false);
}

function escolherAlvo(t, raio) {
    let melhor = null, mv = -Infinity;
    for (const e of G.inimigos) {
        if (e.morto || !visivelPara(e, t)) continue;
        const d = Math.hypot(e.x - t.cx, e.y - t.cy);
        if (d > raio) continue;
        let v;
        switch (t.modo) {
            case 'ultimo': v = -e.d; break;
            case 'forte': v = e.vida; break;
            case 'perto': v = -d; break;
            default: v = e.d;
        }
        if (v > mv) { mv = v; melhor = e; }
    }
    return melhor;
}

function girarPara(t, alvoAng, dt, vel) {
    let diff = alvoAng - t.ang;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    t.ang += clamp(diff, -vel * dt, vel * dt);
}

// auras: CFTV (revela/marca), névoa (lentidão), alarme (despacha guardas)
function atualizarAuras(dt) {
    for (const e of G.inimigos) { e.revelado = false; e.marca = 0; e.lento = 0; }
    let algumAlarme = false;
    for (const t of G.torres) {
        const n = nivelTorre(t), raio = n.alcance * TC;
        if (t.tipo === 'cftv') {
            let alvo = null;
            for (const e of G.inimigos) {
                if (Math.hypot(e.x - t.cx, e.y - t.cy) > raio) continue;
                e.revelado = true;
                e.marca = Math.max(e.marca, n.marca);
                if (!alvo || e.d > alvo.d) alvo = e;
            }
            t.vendo = !!alvo;
            if (alvo) girarPara(t, Math.atan2(alvo.y - t.cy, alvo.x - t.cx), dt, 4);
            else girarPara(t, t.angBase + Math.sin(G.tempo * 0.8 + t.id) * 1.1, dt, 1.5);
        } else if (t.tipo === 'nevoa') {
            for (const e of G.inimigos) {
                if (Math.hypot(e.x - t.cx, e.y - t.cy) <= raio) e.lento = Math.max(e.lento, n.lentidao);
            }
        } else if (t.tipo === 'alarme') {
            const antes = t.disparado;
            t.disparado = G.inimigos.some(e => Math.hypot(e.x - t.cx, e.y - t.cy) <= raio);
            t.timer = Math.min(n.intervalo, t.timer + dt);
            if (t.disparado) {
                algumAlarme = true;
                if (!antes) Som.tocar('alarme');
                const ativos = G.guardas.filter(g => g.alarmeId === t.id).length;
                if (t.timer >= n.intervalo && ativos < CFG.maxGuardasPorAlarme) { criarGuarda(t, n); t.timer = 0; }
            }
        }
    }
    G.alarmeAtivo = algumAlarme;
}

function criarGuarda(t, n) {
    const g = {
        id: G.idSeq++, alarmeId: t.id,
        d: G.mapa.comprimento - TC * 0.3, off: (Math.random() - 0.5) * 0.2 * TC,
        vida: n.guardaVida, vidaMax: n.guardaVida, dano: n.guardaDano,
        cd: 0, vidaUtil: 30, fase: 0, golpe: 0, flash: 0, lutando: false, x: 0, y: 0,
    };
    posicionar(g, -1);
    G.guardas.push(g);
    const c = G.mapa.C;
    textoFlutuante(c.x * TC + TC / 2, c.y * TC - 4, 'Guarda a caminho!', '#8fb3ff', 12);
    Som.tocar('guarda');
}

function guardaEmContato(e) {
    for (const g of G.guardas) if (g.vida > 0 && Math.abs(g.d - e.d) < TC * 0.5) return g;
    return null;
}

function atualizarInimigos(dt) {
    const fim = G.mapa.comprimento;
    for (const e of G.inimigos) {
        if (e.morto) continue;
        e.flash = Math.max(0, e.flash - dt * 8);
        e.golpe = Math.max(0, e.golpe - dt * 3);
        if (e.atordoado > 0) { e.atordoado -= dt; e.parado = true; continue; }
        const g = guardaEmContato(e);
        if (g) {
            e.parado = true;
            e.cdAtaque -= dt;
            if (e.cdAtaque <= 0) {
                g.vida -= e.def.danoCorpo; g.flash = 1; e.cdAtaque = 1; e.golpe = 1;
                faiscas(g.x, g.y - TC * 0.3, 3, '#ffffff');
            }
            continue;
        }
        e.parado = false;
        e.fase += dt * e.def.velocidade * (1 - e.lento) * 7.5;
        e.d += e.def.velocidade * TC * (1 - e.lento) * dt;
        if (e.d >= fim) { danoNaBase(e); continue; }
        posicionar(e, 1);
    }
}

function atualizarGuardas(dt) {
    for (const g of G.guardas) {
        g.vidaUtil -= dt;
        g.flash = Math.max(0, g.flash - dt * 5);
        g.golpe = Math.max(0, g.golpe - dt * 3);
        let alvo = null, melhor = Infinity;
        for (const e of G.inimigos) {
            if (e.morto) continue;
            const d = Math.abs(e.d - g.d);
            if (d < TC * 0.5 && d < melhor) { melhor = d; alvo = e; }
        }
        g.lutando = !!alvo;
        if (alvo) {
            g.cd -= dt;
            if (g.cd <= 0) { causarDano(alvo, g.dano, 'guarda'); g.cd = 0.8; g.golpe = 1; faiscas(alvo.x, alvo.y - TC * 0.3, 3, '#d4ff3a'); }
            g.olhaEsq = alvo.x < g.x;
        } else {
            g.fase += dt * 1.3 * 7.5;
            g.d -= 1.3 * TC * dt;
            posicionar(g, -1);
        }
        if (g.vida <= 0) { textoFlutuante(g.x, g.y - TC * 0.5, 'Guarda recuou', '#8fb3ff', 11); fumaca(g.x, g.y, 6); }
        if (g.d <= 0 || g.vidaUtil <= 0) g.vida = 0;
    }
    G.guardas = G.guardas.filter(g => g.vida > 0);
}

function atualizarViaturas(dt) {
    const hab = gameData.habilidades.viatura;
    for (const v of G.viaturas) {
        v.d -= hab.velocidade * TC * dt;
        posicionar(v, -1);
        for (const e of G.inimigos) {
            if (e.morto || v.atingidos.has(e.id) || Math.abs(e.d - v.d) > TC * 0.6) continue;
            v.atingidos.add(e.id);
            causarDano(e, v.dano, 'viatura');
            e.atordoado = Math.max(e.atordoado, 0.6);
            faiscas(e.x, e.y, 6, '#ffffff');
        }
        if (Math.random() < 0.5) fumaca(v.x - Math.cos(v.ang) * TC * 0.5, v.y - Math.sin(v.ang) * TC * 0.5, 1);
    }
    G.viaturas = G.viaturas.filter(v => v.d > 0);
}

function atualizarTorres(dt) {
    for (const t of G.torres) {
        const def = gameData.torres[t.tipo], n = nivelTorre(t), raio = n.alcance * TC;
        t.cd -= dt;
        t.flash = Math.max(0, (t.flash || 0) - dt);
        if (t.tipo === 'drone') {
            atualizarDrone(t, n, raio, dt);
        } else if (t.tipo === 'vigilante') {
            const alvo = escolherAlvo(t, raio);
            if (!alvo) continue;
            girarPara(t, Math.atan2(alvo.y - TC * 0.2 - t.cy, alvo.x - t.cx), dt, 10);
            if (t.cd <= 0) {
                t.cd = 1 / n.cadencia;
                t.ultimoTiro = G.tempo;
                G.projeteis.push({
                    x: t.cx + Math.cos(t.ang) * TC * 0.42, y: t.cy + Math.sin(t.ang) * TC * 0.42,
                    vx: 0, vy: 0, alvo, dano: n.dano, vel: 11 * TC, cor: '#ffe082', tam: 3,
                });
                Som.tocar('tiro');
            }
        } else if (t.tipo === 'cerca' && t.cd <= 0) {
            const alvos = G.inimigos
                .filter(e => !e.morto && Math.hypot(e.x - t.cx, e.y - t.cy) <= raio)
                .sort((a, b) => b.d - a.d)
                .slice(0, n.alvos);
            if (!alvos.length) continue;
            t.cd = 1 / n.cadencia;
            t.flash = 0.15;
            const pts = [{ x: t.cx, y: t.cy }];
            for (const e of alvos) {
                pts.push({ x: e.x, y: e.y - TC * 0.3 });
                causarDano(e, n.dano, 'cerca');
                e.atordoado = Math.max(e.atordoado, n.atordoa);
                faiscas(e.x, e.y - TC * 0.3, 4, '#fff59d');
            }
            G.raios.push({ pontos: raioZigueZague(pts), vida: 0.18, max: 0.18 });
            Som.tocar('zap');
        }
    }
}

// Drone: decola do heliponto, patrulha em círculos e, ao achar um alvo,
// voa até ele e fica orbitando enquanto atira (sem sair da "coleira" da base).
const DRONE_ALTURA = 16;            // px acima do chão (só visual)
function atualizarDrone(t, n, raio, dt) {
    if (t.px === undefined) { t.px = t.cx; t.py = t.cy; t.vx = 0; t.vy = 0; t.orbita = Math.random() * 6; }
    const alvo = escolherAlvo(t, raio);
    const coleira = raio * 0.75;
    const velMax = 3.6 * TC;
    let destX, destY;
    if (alvo) {
        t.orbita += dt * 2.2;                       // circula o alvo
        destX = alvo.x + Math.cos(t.orbita) * TC * 1.1;
        destY = alvo.y + Math.sin(t.orbita) * TC * 0.8;
    } else {
        t.orbita += dt * 0.9;                       // patrulha em volta da base
        destX = t.cx + Math.cos(t.orbita) * TC * 0.9;
        destY = t.cy + Math.sin(t.orbita) * TC * 0.6;
    }
    // mantém dentro da coleira
    const ddx = destX - t.cx, ddy = destY - t.cy, dd = Math.hypot(ddx, ddy);
    if (dd > coleira) { destX = t.cx + ddx / dd * coleira; destY = t.cy + ddy / dd * coleira; }
    // direção suave (acelera e freia ao chegar)
    const dx = destX - t.px, dy = destY - t.py, dist = Math.hypot(dx, dy) || 1;
    const vel = Math.min(velMax, dist * 4);
    const k = Math.min(1, dt * 5);
    t.vx += (dx / dist * vel - t.vx) * k;
    t.vy += (dy / dist * vel - t.vy) * k;
    t.px += t.vx * dt; t.py += t.vy * dt;

    if (alvo) girarPara(t, Math.atan2(alvo.y - TC * 0.2 - (t.py - DRONE_ALTURA), alvo.x - t.px), dt, 12);
    else if (Math.hypot(t.vx, t.vy) > 10) girarPara(t, Math.atan2(t.vy, t.vx), dt, 5);

    if (alvo && t.cd <= 0 && Math.hypot(alvo.x - t.px, alvo.y - t.py) <= raio) {
        t.cd = 1 / n.cadencia;
        t.ultimoTiro = G.tempo;
        G.projeteis.push({
            x: t.px + Math.cos(t.ang) * TC * 0.22, y: t.py - DRONE_ALTURA + Math.sin(t.ang) * TC * 0.22,
            vx: 0, vy: 0, alvo, dano: n.dano, vel: 11 * TC, cor: COR.lima, tam: 2,
        });
        Som.tocar('drone');
    }
}

function raioZigueZague(pts) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const passos = 5;
        for (let k = 1; k <= passos; k++) {
            const t = k / passos;
            const j = k === passos ? 0 : 7;
            out.push({ x: a.x + (b.x - a.x) * t + (Math.random() - 0.5) * j, y: a.y + (b.y - a.y) * t + (Math.random() - 0.5) * j });
        }
    }
    return out;
}

function atualizarProjeteis(dt) {
    for (const p of G.projeteis) {
        const tx = p.alvo.x, ty = p.alvo.y - TC * 0.3;
        const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
        if (d <= p.vel * dt) {
            if (!p.alvo.morto) { causarDano(p.alvo, p.dano, 'tiro'); faiscas(tx, ty, 2, p.cor); }
            p.fim = true; continue;
        }
        p.vx = dx / d * p.vel; p.vy = dy / d * p.vel;
        p.x += p.vx * dt; p.y += p.vy * dt;
    }
    G.projeteis = G.projeteis.filter(p => !p.fim);
}

// ============================================================================
//  PARTÍCULAS E TEXTOS
// ============================================================================
function textoFlutuante(x, y, texto, cor, tam) { G.textos.push({ x, y, texto, cor, tam, vida: 1.1 }); }

function explosao(x, y, n, cores) {
    for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 90;
        G.particulas.push({ x, y: y - TC * 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, g: 160, vida: 0.6, max: 0.6, cor: cores[i % cores.length], tam: 2 + Math.random() * 2.5, tipo: i % 2 ? 'quad' : 'circ' });
    }
}
function faiscas(x, y, n, cor) {
    for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = 30 + Math.random() * 60;
        G.particulas.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0, vida: 0.25, max: 0.25, cor, tam: 1.6, tipo: 'circ' });
    }
}
function fumaca(x, y, n) {
    for (let i = 0; i < n; i++) {
        G.particulas.push({ x: x + (Math.random() - 0.5) * 8, y: y + (Math.random() - 0.5) * 8, vx: (Math.random() - 0.5) * 15, vy: -10 - Math.random() * 10, g: 0, vida: 0.7, max: 0.7, cor: 'rgba(200,200,200,0.5)', tam: 3 + Math.random() * 2, tipo: 'fumaca' });
    }
}

function atualizarEfeitos(dt) {
    for (const p of G.particulas) { p.vida -= dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    G.particulas = G.particulas.filter(p => p.vida > 0);
    if (G.particulas.length > 600) G.particulas.splice(0, G.particulas.length - 600);
    for (const t of G.textos) { t.vida -= dt; t.y -= 28 * dt; }
    G.textos = G.textos.filter(t => t.vida > 0);
    for (const k of G.corpos) k.vida -= dt;
    G.corpos = G.corpos.filter(k => k.vida > 0);
    for (const r of G.raios) r.vida -= dt;
    G.raios = G.raios.filter(r => r.vida > 0);
    G.shake = Math.max(0, G.shake - dt * 30);
    G.flashBase = Math.max(0, G.flashBase - dt * 3);
    G.flashPanico = Math.max(0, G.flashPanico - dt * 2);
    G.alarmeNivel += ((G.alarmeAtivo ? 1 : 0) - G.alarmeNivel) * Math.min(1, dt * 4);
}

// ============================================================================
//  CONSTRUÇÃO, MELHORIA E VENDA
// ============================================================================
function podeConstruir(x, y) {
    return !!G.mapa && G.mapa.grid[y] && G.mapa.grid[y][x] === '+' && !G.torrePorCelula[x + ',' + y];
}

function construir(tipo, x, y) {
    const def = gameData.torres[tipo], custo = def.niveis[0].custo;
    if (G.dinheiro < custo) { UI.toast('Créditos insuficientes', 'perigo'); Som.tocar('erro'); return false; }
    const cx = x * TC + TC / 2, cy = y * TC + TC / 2;
    // aponta inicialmente para a rua mais próxima
    let angBase = -Math.PI / 2, melhor = Infinity;
    for (const p of G.mapa.pontos) {
        const d = Math.hypot(p.x - cx, p.y - cy);
        if (d < melhor) { melhor = d; angBase = Math.atan2(p.y - cy, p.x - cx); }
    }
    const t = {
        id: G.idSeq++, tipo, nivel: 0, x, y, cx, cy, ang: angBase, angBase,
        cd: 0, gasto: custo, modo: 'primeiro', timer: def.niveis[0].intervalo || 0, flash: 0,
    };
    G.torres.push(t);
    G.torrePorCelula[x + ',' + y] = t;
    G.dinheiro -= custo;
    explosao(cx, cy + TC * 0.3, 12, [COR.lima, COR.marcaClara, '#ffffff']);
    Som.tocar('construir');
    return t;
}

function custoMelhoria(t) {
    const def = gameData.torres[t.tipo];
    return t.nivel < def.niveis.length - 1 ? def.niveis[t.nivel + 1].custo : null;
}

function melhorar(t) {
    const custo = custoMelhoria(t);
    if (custo === null || G.estado !== 'jogando') return;
    if (G.dinheiro < custo) { UI.toast('Créditos insuficientes', 'perigo'); Som.tocar('erro'); return; }
    G.dinheiro -= custo; t.gasto += custo; t.nivel++;
    explosao(t.cx, t.cy + TC * 0.3, 16, [COR.lima, '#ffffff']);
    textoFlutuante(t.cx, t.cy - TC * 0.4, `Nível ${t.nivel + 1}!`, COR.lima, 13);
    Som.tocar('melhorar');
}

function valorVenda(t) { return Math.floor(t.gasto * CFG.reembolsoVenda); }

function vender(t) {
    if (G.estado !== 'jogando') return;
    const v = valorVenda(t);
    G.dinheiro += v;
    G.torres = G.torres.filter(o => o !== t);
    delete G.torrePorCelula[t.x + ',' + t.y];
    G.guardas.forEach(g => { if (g.alarmeId === t.id) g.alarmeId = null; });
    if (G.selecionada === t) G.selecionada = null;
    textoFlutuante(t.cx, t.cy - TC * 0.3, `+$${v}`, '#ffe066', 13);
    fumaca(t.cx, t.cy, 8);
    Som.tocar('vender');
}

// ============================================================================
//  HABILIDADES
// ============================================================================
function usarHabilidade(nome) {
    if (G.estado !== 'jogando') return;
    if (G.cd[nome] > 0) { Som.tocar('erro'); return; }
    const hab = gameData.habilidades[nome];
    if (nome === 'viatura') {
        const v = { d: G.mapa.comprimento, atingidos: new Set(), dano: hab.dano + hab.danoPorOnda * G.onda, x: 0, y: 0, ang: 0 };
        posicionar(v, -1);
        G.viaturas.push(v);
        Som.tocar('sirene');
        UI.toast('Viatura Tática despachada!');
    } else if (nome === 'panico') {
        for (const e of G.inimigos) e.atordoado = Math.max(e.atordoado, hab.duracao);
        G.flashPanico = 1;
        Som.tocar('panico');
        UI.toast('Botão de Pânico acionado: invasores paralisados!');
    }
    G.cd[nome] = hab.recarga;
}

// ============================================================================
//  LOOP
// ============================================================================
function atualizar(dt) {
    G.tempo += dt;
    for (const k in G.cd) G.cd[k] = Math.max(0, G.cd[k] - dt);
    atualizarOnda(dt);
    if (G.estado !== 'jogando') return;
    atualizarAuras(dt);
    atualizarInimigos(dt);
    atualizarGuardas(dt);
    atualizarViaturas(dt);
    atualizarTorres(dt);
    atualizarProjeteis(dt);
    G.inimigos = G.inimigos.filter(e => !e.morto);
    atualizarEfeitos(dt);
}

let ultimoQuadro = 0;
function loop(ts) {
    const dtReal = Math.min(0.05, ultimoQuadro ? (ts - ultimoQuadro) / 1000 : 0);
    ultimoQuadro = ts;
    if (G.estado === 'jogando') {
        let resta = dtReal * G.velocidade;
        while (resta > 1e-6 && G.estado === 'jogando') {
            const passo = Math.min(resta, 1 / 60);
            atualizar(passo);
            resta -= passo;
        }
    } else if (G.estado === 'menu') {
        G.tempo += dtReal;   // anima o cenário atrás do menu
    } else if (G.estado === 'vitoria' || G.estado === 'derrota') {
        atualizarEfeitos(dtReal);
    }
    renderizar();
    UI.quadro();
    requestAnimationFrame(loop);
}

// ============================================================================
//  ENTRADA (mouse no canvas)
// ============================================================================
function celulaDoEvento(ev) {
    const r = canvas.getBoundingClientRect();
    const x = (ev.clientX - r.left) * G.mapa.largura / r.width;
    const y = (ev.clientY - r.top) * G.mapa.altura / r.height;
    return { cx: Math.floor(x / TC), cy: Math.floor(y / TC), x, y };
}

canvas.addEventListener('mousemove', (ev) => {
    if (!G.mapa) return;
    G.hover = celulaDoEvento(ev);
    const k = G.hover.cx + ',' + G.hover.cy;
    canvas.style.cursor = (G.construir && podeConstruir(G.hover.cx, G.hover.cy)) || G.torrePorCelula[k] ? 'pointer' : 'default';
});
canvas.addEventListener('mouseleave', () => { G.hover = null; });

canvas.addEventListener('click', (ev) => {
    if (G.estado !== 'jogando' || !G.mapa) return;
    Som.destravar();
    const { cx, cy } = celulaDoEvento(ev);
    const torre = G.torrePorCelula[cx + ',' + cy];
    if (G.construir) {
        if (podeConstruir(cx, cy)) {
            const t = construir(G.construir, cx, cy);
            if (t && !ev.shiftKey) { G.construir = null; G.selecionada = t; }
        } else if (torre) {
            G.construir = null; G.selecionada = torre;
        } else {
            UI.toast('Instale apenas nos pontos marcados com +', 'dica');
            Som.tocar('erro');
        }
    } else {
        G.selecionada = torre || null;
    }
    UI.atualizarSelecao();
});

canvas.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    G.construir = null; G.selecionada = null;
    UI.atualizarSelecao();
});

// ============================================================================
//  INÍCIO
// ============================================================================
window.addEventListener('DOMContentLoaded', () => {
    carregarMapa(G.mapaId);
    G.estado = 'menu';
    UI.iniciar();
    requestAnimationFrame(loop);
});
