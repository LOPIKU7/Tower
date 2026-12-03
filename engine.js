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
    inimigos: [], policiais: [], viaturas: [], projeteis: [], raios: [], particulas: [], textos: [], corpos: [],
    custoCam: null, campoCam: null, delegaciaAtiva: 0,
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
//  MAPA E NAVEGAÇÃO
//  As ruas formam uma malha (podem se dividir). Cada personagem anda de
//  célula em célula: ladrões seguem um "campo de custo" até o cliente
//  (câmeras deixam células mais caras), polícia e viatura usam busca em
//  largura até o alvo.
// ============================================================================
const VIZ = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const centroCel = (c) => ({ x: c.x * TC + TC / 2, y: c.y * TC + TC / 2 });
const mesmaCel = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y;

function montarMapa(id) {
    const def = gameData.mapas[id];
    const grid = def.grid.map(l => [...l]);
    const linhas = grid.length, cols = grid[0].length;
    const pos = {}, slots = [], ruas = [];
    for (let y = 0; y < linhas; y++) for (let x = 0; x < cols; x++) {
        const ch = grid[y][x];
        if ('LCBP'.includes(ch)) pos[ch] = { x, y };
        else if (ch === '+') slots.push({ x, y });
    }
    const ehRua = (x, y) => y >= 0 && y < linhas && x >= 0 && x < cols && '#LC'.includes(grid[y][x]);
    for (let y = 0; y < linhas; y++) for (let x = 0; x < cols; x++) if (ehRua(x, y)) ruas.push({ x, y });
    const porta = (p, nome) => {
        if (!p) throw new Error(`Mapa "${id}" sem ${nome}`);
        for (const [dx, dy] of VIZ) if (ehRua(p.x + dx, p.y + dy)) return { x: p.x + dx, y: p.y + dy };
        throw new Error(`Mapa "${id}": ${nome} precisa estar encostado numa rua`);
    };
    const m = {
        id, def, grid, linhas, cols, slots, ruas, ehRua,
        L: pos.L, C: pos.C, B: pos.B, P: pos.P,
        largura: cols * TC, altura: linhas * TC,
    };
    m.portaB = porta(pos.B, 'Central de Segurança (B)');
    m.portaP = porta(pos.P, 'delegacia (P)');
    m.custoBase = new Float64Array(cols * linhas).fill(1);
    m.campoBase = campoDistancia(m, m.C, m.custoBase);
    if (!isFinite(m.campoBase[pos.L.y * cols + pos.L.x])) throw new Error(`Mapa "${id}" sem caminho entre L e C`);
    return m;
}

// Dijkstra a partir do destino. campo[i] = custo para ir da célula i até o destino,
// onde custo[j] é o preço de entrar na célula j.
function campoDistancia(m, destino, custo) {
    const n = m.cols * m.linhas;
    const dist = new Float64Array(n).fill(Infinity);
    const feito = new Uint8Array(n);
    dist[destino.y * m.cols + destino.x] = 0;
    for (;;) {
        let u = -1, melhor = Infinity;
        for (const r of m.ruas) {
            const i = r.y * m.cols + r.x;
            if (!feito[i] && dist[i] < melhor) { melhor = dist[i]; u = i; }
        }
        if (u < 0) break;
        feito[u] = 1;
        const ux = u % m.cols, uy = (u / m.cols) | 0;
        for (const [dx, dy] of VIZ) {
            const vx = ux + dx, vy = uy + dy;
            if (!m.ehRua(vx, vy)) continue;
            const v = vy * m.cols + vx, nd = melhor + custo[u];
            if (nd < dist[v]) dist[v] = nd;
        }
    }
    return dist;
}

// Recalcula o custo das células filmadas e o campo que os ladrões seguem.
function recalcularRotas() {
    const m = G.mapa;
    const custo = new Float64Array(m.cols * m.linhas).fill(1);
    for (const t of G.torres) {
        if (t.tipo !== 'cftv') continue;
        const n = nivelTorre(t), raio = n.alcance * TC;
        for (const r of m.ruas) {
            const c = centroCel(r);
            if (Math.hypot(c.x - t.cx, c.y - t.cy) <= raio) custo[r.y * m.cols + r.x] += n.desvio;
        }
    }
    G.custoCam = custo;
    G.campoCam = campoDistancia(m, m.C, custo);
}

// Busca em largura: menor caminho (lista de células, sem a inicial) de "de" até "para".
function rotaBFS(de, para) {
    const m = G.mapa, n = m.cols * m.linhas;
    if (mesmaCel(de, para)) return [];
    const ant = new Int32Array(n).fill(-1);
    const ini = de.y * m.cols + de.x, fim = para.y * m.cols + para.x;
    ant[ini] = ini;
    const fila = [ini];
    for (let k = 0; k < fila.length; k++) {
        const u = fila[k];
        if (u === fim) break;
        const ux = u % m.cols, uy = (u / m.cols) | 0;
        for (const [dx, dy] of VIZ) {
            const vx = ux + dx, vy = uy + dy;
            if (!m.ehRua(vx, vy)) continue;
            const v = vy * m.cols + vx;
            if (ant[v] === -1) { ant[v] = u; fila.push(v); }
        }
    }
    if (ant[fim] === -1) return [];
    const rota = [];
    for (let u = fim; u !== ini; u = ant[u]) rota.unshift({ x: u % m.cols, y: (u / m.cols) | 0 });
    return rota;
}

// Distâncias (em células) de uma célula até todas as outras.
function distanciasBFS(de) {
    const m = G.mapa, n = m.cols * m.linhas;
    const dist = new Int32Array(n).fill(-1);
    const ini = de.y * m.cols + de.x;
    dist[ini] = 0;
    const fila = [ini];
    for (let k = 0; k < fila.length; k++) {
        const u = fila[k], ux = u % m.cols, uy = (u / m.cols) | 0;
        for (const [dx, dy] of VIZ) {
            const vx = ux + dx, vy = uy + dy;
            if (!m.ehRua(vx, vy)) continue;
            const v = vy * m.cols + vx;
            if (dist[v] === -1) { dist[v] = dist[u] + 1; fila.push(v); }
        }
    }
    return dist;
}

function carregarMapa(id) {
    G.mapaId = id;
    G.mapa = montarMapa(id);
    G.torres = []; G.torrePorCelula = {};
    recalcularRotas();
    DPR = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(G.mapa.largura * DPR);
    canvas.height = Math.round(G.mapa.altura * DPR);
    canvas.parentElement.style.setProperty('--proporcao', `${G.mapa.cols} / ${G.mapa.linhas}`);
    G.fundo = criarCanvasFundo(G.mapa, DPR);
}

// Anda "dist" px rumo a ent.prox; ao chegar numa célula chama escolher(ent)
// para decidir a próxima (null = parar). Retorna true se andou.
function andar(ent, dist, escolher) {
    let andou = false;
    for (let k = 0; k < 6 && dist > 1e-6; k++) {
        if (!ent.prox) {
            ent.prox = escolher(ent);
            if (!ent.prox) break;
        }
        const alvo = centroCel(ent.prox);
        const dx = alvo.x - ent.bx, dy = alvo.y - ent.by, d = Math.hypot(dx, dy);
        if (d > 1e-6) { ent.mdx = dx / d; ent.mdy = dy / d; }
        andou = true;
        if (d > dist) { ent.bx += dx / d * dist; ent.by += dy / d * dist; break; }
        ent.bx = alvo.x; ent.by = alvo.y; dist -= d;
        ent.cel = ent.prox; ent.prox = null;
    }
    posicionar(ent);
    return andou;
}

// posição desenhada = linha central da rua + deslocamento lateral
function posicionar(ent) {
    const off = ent.off || 0, mdx = ent.mdx || 0, mdy = ent.mdy || 0;
    ent.x = ent.bx - mdy * off;
    ent.y = ent.by + mdx * off;
    if (mdx < -0.1) ent.olhaEsq = true; else if (mdx > 0.1) ent.olhaEsq = false;
    ent.ang = Math.atan2(mdy, mdx);
}

// quanto falta (em células) para o invasor chegar ao cliente
function falta(e) {
    const m = G.mapa, c = e.prox || e.cel;
    const resto = e.prox ? Math.hypot(centroCel(c).x - e.bx, centroCel(c).y - e.by) / TC : 0;
    return m.campoBase[c.y * m.cols + c.x] + resto;
}

// ladrões: vão para a vizinha com menor custo até o cliente (empates sorteados)
function proximaCelulaInimigo(e) {
    const m = G.mapa;
    if (mesmaCel(e.cel, m.C)) return null;
    const campo = e.def.camuflado ? m.campoBase : G.campoCam;
    const custo = e.def.camuflado ? m.custoBase : G.custoCam;
    let melhor = Infinity, opcoes = [];
    for (const [dx, dy] of VIZ) {
        const x = e.cel.x + dx, y = e.cel.y + dy;
        if (!m.ehRua(x, y) || (x === m.L.x && y === m.L.y)) continue;
        const i = y * m.cols + x, v = campo[i] + custo[i];
        if (v < melhor - 1e-9) { melhor = v; opcoes = [{ x, y }]; }
        else if (Math.abs(v - melhor) < 1e-9) opcoes.push({ x, y });
    }
    return opcoes.length ? opcoes[Math.floor(Math.random() * opcoes.length)] : null;
}

// ============================================================================
//  PARTIDA
// ============================================================================
function novoJogo(mapaId) {
    carregarMapa(mapaId);
    Object.assign(G, {
        torres: [], torrePorCelula: {},
        inimigos: [], policiais: [], viaturas: [], projeteis: [], raios: [], particulas: [], textos: [], corpos: [],
        dinheiro: Math.round(CFG.dinheiroInicial * dificuldadeAtual().dinheiro), vida: CFG.vidaBase, vidaMax: CFG.vidaBase,
        onda: 0, pontos: 0, abates: 0, tempo: 0,
        fila: [], tempoOnda: 0, contagem: null, bonusPendente: 0,
        construir: null, selecionada: null,
        cd: { viatura: 0, panico: 0 },
        shake: 0, flashBase: 0, flashPanico: 0, alarmeNivel: 0, alarmeAtivo: false, delegaciaAtiva: 0,
        estado: 'jogando',
    });
    recalcularRotas();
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
        UI.toast('Hackers são camuflados: só o Alarme Monitorado consegue detectá-los!', 'dica', 6000);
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
    const m = G.mapa;
    const mult = (1 + CFG.escalaVidaPorOnda * (G.onda - 1)) * (m.def.multVida || 1) * dificuldadeAtual().vida;
    const vida = Math.round(def.vida * mult);
    const ini = centroCel(m.L);
    const e = {
        id: G.idSeq++, tipo, def, vida, vidaMax: vida,
        cel: { ...m.L }, prox: null, bx: ini.x, by: ini.y, mdx: 1, mdy: 0,
        off: (Math.random() - 0.5) * 0.24 * TC, x: ini.x, y: ini.y,
        fase: Math.random() * 6, golpe: 0, atordoado: 0, lento: 0, marca: 0, revelado: false,
        flash: 0, cdAtaque: 0, parado: false, morto: false,
    };
    posicionar(e);
    G.inimigos.push(e);
}

// ============================================================================
//  COMBATE
// ============================================================================
// Hackers camuflados só podem ser alvo quando um Alarme Monitorado os revela.
function visivelPara(e) {
    return !e.def.camuflado || e.revelado;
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

function escolherAlvo(t, raio, ox = t.cx, oy = t.cy) {
    let melhor = null, mv = -Infinity;
    for (const e of G.inimigos) {
        if (e.morto || !visivelPara(e)) continue;
        const d = Math.hypot(e.x - ox, e.y - oy);
        if (d > raio) continue;
        let v;
        switch (t.modo) {
            case 'ultimo': v = falta(e); break;
            case 'forte': v = e.vida; break;
            case 'perto': v = -d; break;
            default: v = -falta(e);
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

// auras: CFTV (marca), névoa (lentidão), alarme (revela hackers e aciona a polícia)
function atualizarAuras(dt) {
    for (const e of G.inimigos) { e.revelado = false; e.marca = 0; e.lento = 0; }
    let algumAlarme = false;
    for (const t of G.torres) {
        if (t.tipo !== 'alarme') continue;
        const raio = nivelTorre(t).alcance * TC;
        for (const e of G.inimigos) if (Math.hypot(e.x - t.cx, e.y - t.cy) <= raio) e.revelado = true;
    }
    for (const t of G.torres) {
        const n = nivelTorre(t), raio = n.alcance * TC;
        if (t.tipo === 'cftv') {
            let alvo = null;
            for (const e of G.inimigos) {
                if (!visivelPara(e) || Math.hypot(e.x - t.cx, e.y - t.cy) > raio) continue;
                e.marca = Math.max(e.marca, n.marca);
                if (!alvo || falta(e) < falta(alvo)) alvo = e;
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
                const ativos = G.policiais.filter(p => p.alarmeId === t.id).length;
                if (t.timer >= n.intervalo && ativos < CFG.maxPoliciaisPorAlarme) { criarPolicial(t, n); t.timer = 0; }
            }
        }
    }
    G.alarmeAtivo = algumAlarme;
}

// ---------------------------------------------------------------- polícia
function criarPolicial(t, n) {
    const m = G.mapa, ini = centroCel(m.P);
    const p = {
        id: G.idSeq++, alarmeId: t.id,
        cel: { ...m.P }, prox: { ...m.portaP }, rota: [], bx: ini.x, by: ini.y, mdx: 0, mdy: 1,
        off: (Math.random() - 0.5) * 0.2 * TC, x: ini.x, y: ini.y,
        vida: n.policialVida, vidaMax: n.policialVida, dano: n.policialDano,
        cd: 0, vidaUtil: 30, fase: 0, golpe: 0, flash: 0, lutando: false, replan: 0, voltando: false,
    };
    posicionar(p);
    G.policiais.push(p);
    G.delegaciaAtiva = 2.5;
    textoFlutuante(ini.x, ini.y - TC * 0.6, 'Polícia a caminho!', '#8fb3ff', 12);
    Som.tocar('guarda');
}

function emContato(a, b) { return Math.hypot(a.bx - b.bx, a.by - b.by) < TC * 0.5; }

function policialEmContato(e) {
    for (const p of G.policiais) if (p.vida > 0 && !p.voltando && emContato(p, e)) return p;
    return null;
}

// escolhe o invasor mais perto (pela rua), de preferência na área do alarme que chamou
function planejarPolicial(p) {
    const m = G.mapa;
    const de = p.prox || p.cel;
    if (p.voltando || p.vidaUtil <= 0) {
        p.voltando = true;
        p.rota = rotaBFS(de, m.portaP);
        return;
    }
    const alarme = G.torres.find(t => t.id === p.alarmeId);
    const vivos = G.inimigos.filter(e => !e.morto);
    let candidatos = vivos;
    if (alarme) {
        const raio = nivelTorre(alarme).alcance * TC;
        const naArea = vivos.filter(e => Math.hypot(e.x - alarme.cx, e.y - alarme.cy) <= raio);
        if (naArea.length) candidatos = naArea;
    }
    if (!candidatos.length) { p.voltando = true; p.rota = rotaBFS(de, m.portaP); return; }
    const dist = distanciasBFS(de);
    let alvo = null, melhor = Infinity;
    for (const e of candidatos) {
        const c = e.prox || e.cel, d = dist[c.y * m.cols + c.x];
        if (d >= 0 && d < melhor) { melhor = d; alvo = e; }
    }
    p.rota = alvo ? rotaBFS(de, alvo.prox || alvo.cel) : [];
}

function atualizarPoliciais(dt) {
    const m = G.mapa;
    for (const p of G.policiais) {
        p.vidaUtil -= dt;
        p.flash = Math.max(0, p.flash - dt * 5);
        p.golpe = Math.max(0, p.golpe - dt * 3);
        let alvo = null, melhor = Infinity;
        if (!p.voltando) {
            for (const e of G.inimigos) {
                if (e.morto) continue;
                const d = Math.hypot(e.bx - p.bx, e.by - p.by);
                if (d < TC * 0.5 && d < melhor) { melhor = d; alvo = e; }
            }
        }
        p.lutando = !!alvo;
        if (alvo) {
            p.cd -= dt;
            if (p.cd <= 0) { causarDano(alvo, p.dano, 'policia'); p.cd = 0.8; p.golpe = 1; faiscas(alvo.x, alvo.y - TC * 0.3, 3, '#8fb3ff'); }
            p.olhaEsq = alvo.x < p.x;
        } else {
            p.replan -= dt;
            if (p.replan <= 0) { p.replan = 0.4; planejarPolicial(p); }
            if (andar(p, 1.4 * TC * dt, q => q.rota.shift() || null)) p.fase += dt * 1.4 * 7.5;
            // voltou para a delegacia: entra e some
            if (p.voltando && mesmaCel(p.cel, m.portaP) && !p.prox && !p.rota.length) p.saiu = true;
        }
        if (p.vida <= 0 && !p.saiu) { textoFlutuante(p.x, p.y - TC * 0.5, 'Policial ferido', '#8fb3ff', 11); fumaca(p.x, p.y, 6); }
    }
    G.policiais = G.policiais.filter(p => p.vida > 0 && !p.saiu && p.vidaUtil > -20);
}

function atualizarInimigos(dt) {
    const m = G.mapa;
    for (const e of G.inimigos) {
        if (e.morto) continue;
        e.flash = Math.max(0, e.flash - dt * 8);
        e.golpe = Math.max(0, e.golpe - dt * 3);
        if (e.atordoado > 0) { e.atordoado -= dt; e.parado = true; continue; }
        const p = policialEmContato(e);
        if (p) {
            e.parado = true;
            e.cdAtaque -= dt;
            if (e.cdAtaque <= 0) {
                p.vida -= e.def.danoCorpo; p.flash = 1; e.cdAtaque = 1; e.golpe = 1;
                faiscas(p.x, p.y - TC * 0.3, 3, '#ffffff');
            }
            continue;
        }
        e.parado = false;
        const vel = e.def.velocidade * (1 - e.lento);
        e.fase += dt * vel * 7.5;
        andar(e, vel * TC * dt, proximaCelulaInimigo);
        if (mesmaCel(e.cel, m.C) && !e.prox) danoNaBase(e);
    }
}

// ---------------------------------------------------------------- viatura
// Sai da Central de Segurança, caça o invasor mais avançado ainda não atingido
// e, quando não sobra ninguém, volta para a garagem.
function planejarViatura(v) {
    const m = G.mapa, de = v.prox || v.cel;
    if (!v.voltando && v.tempo < 16) {
        let alvo = null, melhor = Infinity;
        for (const e of G.inimigos) {
            if (e.morto || v.atingidos.has(e.id)) continue;
            const f = falta(e);
            if (f < melhor) { melhor = f; alvo = e; }
        }
        if (alvo) { v.rota = rotaBFS(de, alvo.prox || alvo.cel); return; }
    }
    v.voltando = true;
    v.rota = rotaBFS(de, m.portaB);
}

function atualizarViaturas(dt) {
    const hab = gameData.habilidades.viatura, m = G.mapa;
    for (const v of G.viaturas) {
        v.tempo += dt;
        v.replan -= dt;
        if (v.replan <= 0) { v.replan = 0.3; planejarViatura(v); }
        andar(v, hab.velocidade * TC * dt, q => q.rota.shift() || null);
        for (const e of G.inimigos) {
            if (e.morto || v.atingidos.has(e.id) || Math.hypot(e.bx - v.bx, e.by - v.by) > TC * 0.6) continue;
            v.atingidos.add(e.id);
            causarDano(e, v.dano, 'viatura');
            e.atordoado = Math.max(e.atordoado, 0.6);
            faiscas(e.x, e.y, 6, '#ffffff');
        }
        if (Math.random() < 0.5) fumaca(v.x - Math.cos(v.ang) * TC * 0.5, v.y - Math.sin(v.ang) * TC * 0.5, 1);
        if (v.voltando && mesmaCel(v.cel, m.portaB) && !v.prox && !v.rota.length) v.fim = true;
        if (v.tempo > 30) v.fim = true;
    }
    G.viaturas = G.viaturas.filter(v => !v.fim);
}

function atualizarTorres(dt) {
    for (const t of G.torres) {
        const def = gameData.torres[t.tipo], n = nivelTorre(t), raio = n.alcance * TC;
        t.cd -= dt;
        t.flash = Math.max(0, (t.flash || 0) - dt);
        if (t.tipo === 'drone') {
            atualizarDrone(t, n, raio, dt);
        } else if (t.tipo === 'vigilante') {
            // a vigilante da guarita vira para o alvo e levanta a arma (mira = ângulo do braço)
            t.golpe = Math.max(0, (t.golpe || 0) - dt * 4);
            const ombro = ombroGuarita(t);
            const alvo = escolherAlvo(t, raio);
            if (!alvo) { t.mira += (0.5 - t.mira) * Math.min(1, dt * 3); continue; }
            const dx = alvo.x - ombro.x, dy = alvo.y - TC * 0.3 - ombro.y;
            if (Math.abs(dx) > 2) t.olhaEsq = dx < 0;
            const mira = clamp(Math.atan2(Math.abs(dx), dy), 0.2, 2.95);
            t.mira += (mira - t.mira) * Math.min(1, dt * 14);
            if (t.cd <= 0) {
                t.cd = 1 / n.cadencia;
                t.golpe = 1;
                const lado = t.olhaEsq ? -1 : 1;
                G.projeteis.push({
                    x: ombro.x + lado * Math.sin(t.mira) * ombro.braco, y: ombro.y + Math.cos(t.mira) * ombro.braco,
                    vx: 0, vy: 0, alvo, dano: n.dano, vel: 11 * TC, cor: '#ffe082', tam: 3,
                });
                Som.tocar('tiro');
            }
        } else if (t.tipo === 'cerca' && t.cd <= 0) {
            const alvos = G.inimigos
                .filter(e => !e.morto && visivelPara(e) && Math.hypot(e.x - t.cx, e.y - t.cy) <= raio)
                .sort((a, b) => falta(a) - falta(b))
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
    G.delegaciaAtiva = Math.max(0, G.delegaciaAtiva - dt);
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
    for (const r of G.mapa.ruas) {
        const p = centroCel(r), d = Math.hypot(p.x - cx, p.y - cy);
        if (d < melhor) { melhor = d; angBase = Math.atan2(p.y - cy, p.x - cx); }
    }
    const t = {
        id: G.idSeq++, tipo, nivel: 0, x, y, cx, cy, ang: angBase, angBase,
        cd: 0, gasto: custo, modo: 'primeiro', timer: def.niveis[0].intervalo || 0, flash: 0,
        mira: 0.5, olhaEsq: Math.cos(angBase) < 0, golpe: 0,
    };
    G.torres.push(t);
    G.torrePorCelula[x + ',' + y] = t;
    if (tipo === 'cftv') recalcularRotas();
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
    if (t.tipo === 'cftv') recalcularRotas();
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
    G.policiais.forEach(p => { if (p.alarmeId === t.id) p.alarmeId = null; });
    if (t.tipo === 'cftv') recalcularRotas();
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
        const m = G.mapa, ini = centroCel(m.B);
        const v = {
            cel: { ...m.B }, prox: { ...m.portaB }, rota: [], bx: ini.x, by: ini.y, mdx: 0, mdy: -1,
            atingidos: new Set(), dano: hab.dano + hab.danoPorOnda * G.onda,
            tempo: 0, replan: 0, voltando: false, x: ini.x, y: ini.y, ang: 0,
        };
        posicionar(v);
        G.viaturas.push(v);
        Som.tocar('sirene');
        UI.toast('Viatura Tática saiu da Central de Segurança!');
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
    atualizarPoliciais(dt);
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
