'use strict';
// ============================================================================
//  GuardTower — Desenho
//  Cenário, produtos e efeitos são desenhados por código.
//  Os personagens animados ficam em personagens.js.
// ============================================================================
const TC = gameData.config.tamanhoCelula;

const COR = {
    marca: '#1f5bff', marcaEsc: '#0b2a7a', marcaClara: '#4f86ff', lima: '#d4ff3a',
    grama: '#5c9a3b', gramaEsc: '#4c8530', gramaClara: '#72b34b',
    asfalto: '#454a53', calcada: '#d3cab6', faixa: '#f4d34a',
};

// ---------------------------------------------------------------- utilitários
function caminhoRet(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
}
function elipse(c, x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); }
function circulo(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); }
function rngSemente(seed) {
    return function () {
        seed |= 0; seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

// ---------------------------------------------------------------- cenário (pré-renderizado)
function criarCanvasFundo(mapa, escala) {
    const cv = document.createElement('canvas');
    cv.width = Math.round(mapa.largura * escala);
    cv.height = Math.round(mapa.altura * escala);
    const c = cv.getContext('2d');
    c.scale(escala, escala);
    desenharFundo(c, mapa);
    return cv;
}

function desenharFundo(c, mapa) {
    const { grid, cols, linhas, largura, altura } = mapa;
    const r = rngSemente(1337 + cols * 31 + linhas * 7 + mapa.id.length * 101);

    // grama
    c.fillStyle = COR.grama;
    c.fillRect(0, 0, largura, altura);
    for (let y = 0; y < linhas; y++) for (let x = 0; x < cols; x++) {
        if ((x + y) % 2) { c.fillStyle = 'rgba(255,255,255,0.025)'; c.fillRect(x * TC, y * TC, TC, TC); }
    }
    for (let i = 0; i < cols * linhas * 7; i++) {
        c.fillStyle = r() < 0.5 ? COR.gramaEsc : COR.gramaClara;
        c.fillRect(r() * largura, r() * altura, 2, 3);
    }
    const flores = ['#ffffff', '#ffe066', '#ff8fb1', '#b39ddb'];
    for (let i = 0; i < cols * linhas * 0.5; i++) {
        c.fillStyle = flores[Math.floor(r() * flores.length)];
        circulo(c, r() * largura, r() * altura, 1.6); c.fill();
    }

    // ruas (camadas: sombra, calçada, asfalto, faixa)
    const segs = [];
    for (let y = 0; y < linhas; y++) for (let x = 0; x < cols; x++) {
        if (!mapa.ehRua(x, y)) continue;
        const cx = x * TC + TC / 2, cy = y * TC + TC / 2;
        segs.push([cx, cy, cx, cy]);
        if (mapa.ehRua(x + 1, y)) segs.push([cx, cy, cx + TC, cy]);
        if (mapa.ehRua(x, y + 1)) segs.push([cx, cy, cx, cy + TC]);
    }
    const tracar = (larg, cor) => {
        c.lineWidth = larg; c.strokeStyle = cor; c.lineCap = 'round'; c.lineJoin = 'round';
        c.beginPath();
        for (const s of segs) { c.moveTo(s[0], s[1]); c.lineTo(s[2], s[3]); }
        c.stroke();
    };
    tracar(TC * 1.0, 'rgba(0,0,0,0.22)');
    tracar(TC * 0.92, COR.calcada);
    tracar(TC * 0.74, '#33373e');
    tracar(TC * 0.70, COR.asfalto);
    // textura do asfalto
    for (const p of mapa.pontos) {
        for (let i = 0; i < 6; i++) {
            c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.05)';
            c.fillRect(p.x + (r() - 0.5) * TC * 0.6, p.y + (r() - 0.5) * TC * 0.6, 2, 2);
        }
    }
    // faixa central tracejada
    c.save();
    c.setLineDash([TC * 0.2, TC * 0.2]);
    c.lineWidth = 2; c.strokeStyle = COR.faixa; c.lineCap = 'butt';
    c.beginPath();
    mapa.pontos.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y));
    c.stroke();
    c.restore();

    // pontos de instalação, árvores, casas, arbustos
    for (let y = 0; y < linhas; y++) for (let x = 0; x < cols; x++) {
        const ch = grid[y][x];
        const px = x * TC, py = y * TC;
        if (ch === '+') desenharSlot(c, px, py);
        else if (ch === 'T') desenharArvore(c, px + TC / 2, py + TC / 2, r);
        else if (ch === 'H') desenharCasa(c, px, py, r);
        else if (ch === '.' && r() < 0.14 && !vizinhoRua(mapa, x, y)) desenharArbusto(c, px + TC * (0.3 + r() * 0.4), py + TC * (0.3 + r() * 0.4), r);
    }
}

function vizinhoRua(m, x, y) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (m.ehRua(x + dx, y + dy)) return true;
    return false;
}

function desenharSlot(c, x, y) {
    const m = TC * 0.1;
    c.fillStyle = 'rgba(0,0,0,0.2)';
    caminhoRet(c, x + m + 1, y + m + 2, TC - 2 * m, TC - 2 * m, 7); c.fill();
    const g = c.createLinearGradient(x, y, x, y + TC);
    g.addColorStop(0, '#c9d0d6'); g.addColorStop(1, '#a7b0b8');
    c.fillStyle = g;
    caminhoRet(c, x + m, y + m, TC - 2 * m, TC - 2 * m, 7); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 1; c.stroke();
    c.save();
    c.setLineDash([4, 3]);
    c.strokeStyle = 'rgba(31,91,255,0.45)'; c.lineWidth = 1.5;
    caminhoRet(c, x + m + 4, y + m + 4, TC - 2 * m - 8, TC - 2 * m - 8, 4); c.stroke();
    c.restore();
    c.strokeStyle = 'rgba(31,91,255,0.55)'; c.lineWidth = 3; c.lineCap = 'round';
    const cx = x + TC / 2, cy = y + TC / 2, s = TC * 0.1;
    c.beginPath(); c.moveTo(cx - s, cy); c.lineTo(cx + s, cy); c.moveTo(cx, cy - s); c.lineTo(cx, cy + s); c.stroke();
}

function desenharArvore(c, cx, cy, r) {
    const s = TC * (0.32 + r() * 0.1);
    cx += (r() - 0.5) * 6; cy += (r() - 0.5) * 6;
    c.fillStyle = 'rgba(0,0,0,0.25)'; elipse(c, cx + 4, cy + 6, s, s * 0.85); c.fill();
    const tons = ['#2f6e2a', '#367a2f', '#2a5f26', '#3d7f2c'];
    c.fillStyle = tons[Math.floor(r() * tons.length)];
    circulo(c, cx, cy, s); c.fill();
    c.fillStyle = 'rgba(110,190,80,0.55)';
    for (let i = 0; i < 3; i++) {
        const a = r() * Math.PI * 2;
        circulo(c, cx + Math.cos(a) * s * 0.35 - s * 0.12, cy + Math.sin(a) * s * 0.35 - s * 0.12, s * 0.45); c.fill();
    }
    c.fillStyle = 'rgba(170,230,120,0.5)';
    circulo(c, cx - s * 0.35, cy - s * 0.4, s * 0.22); c.fill();
}

function desenharArbusto(c, cx, cy, r) {
    const s = TC * (0.1 + r() * 0.07);
    c.fillStyle = 'rgba(0,0,0,0.2)'; elipse(c, cx + 2, cy + 3, s * 1.3, s); c.fill();
    c.fillStyle = '#3f8a34';
    circulo(c, cx - s * 0.5, cy, s); c.fill();
    circulo(c, cx + s * 0.5, cy, s * 0.9); c.fill();
    c.fillStyle = '#5fb04d';
    circulo(c, cx - s * 0.6, cy - s * 0.3, s * 0.4); c.fill();
}

function desenharCasa(c, x, y, r) {
    const paletas = [['#c0533e', '#963a2b'], ['#d07a3a', '#a35a26'], ['#7a8794', '#58636e'], ['#3e8e8a', '#2b6b68'], ['#8d6e63', '#6d4c41']];
    const p = paletas[Math.floor(r() * paletas.length)];
    const m = TC * 0.1, w = TC - 2 * m, h = TC - 2 * m - 2;
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x + m + 4, y + m + 5, w, h);
    c.fillStyle = p[0]; c.fillRect(x + m, y + m, w, h / 2);
    c.fillStyle = p[1]; c.fillRect(x + m, y + m + h / 2, w, h / 2);
    c.strokeStyle = 'rgba(0,0,0,0.13)'; c.lineWidth = 1;
    c.beginPath();
    for (let yy = y + m + 4; yy < y + m + h; yy += 4) { c.moveTo(x + m, yy); c.lineTo(x + m + w, yy); }
    c.stroke();
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x + m, y + m + h / 2 - 1, w, 2);
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.strokeRect(x + m + 0.5, y + m + 0.5, w - 1, h - 1);
    c.fillStyle = '#4e4e4e'; c.fillRect(x + m + w * (0.2 + r() * 0.5), y + m + 3, 5, 6);
}

// ---------------------------------------------------------------- bases
function desenharCliente(c, cx, cy, tempo, pctVida, flash) {
    const s = TC * 0.55;
    // anel de proteção (cor indica a integridade)
    const corAnel = pctVida > 0.6 ? '79,195,247' : pctVida > 0.3 ? '255,193,7' : '255,82,82';
    c.strokeStyle = `rgba(${corAnel},${0.35 + 0.2 * Math.sin(tempo * 3)})`;
    c.lineWidth = 2.5;
    circulo(c, cx, cy, TC * 0.72 + Math.sin(tempo * 3) * 2); c.stroke();
    // terreno
    c.fillStyle = 'rgba(0,0,0,0.3)'; caminhoRet(c, cx - s + 3, cy - s + 5, 2 * s, 2 * s, 8); c.fill();
    c.fillStyle = '#e8edf2'; caminhoRet(c, cx - s, cy - s, 2 * s, 2 * s, 8); c.fill();
    c.strokeStyle = '#7f8c99'; c.lineWidth = 1.5; c.stroke();
    // telhado
    const g = c.createLinearGradient(cx, cy - s, cx, cy + s);
    g.addColorStop(0, COR.marcaClara); g.addColorStop(1, COR.marcaEsc);
    c.fillStyle = g; caminhoRet(c, cx - s * 0.78, cy - s * 0.78, s * 1.56, s * 1.56, 6); c.fill();
    c.fillStyle = COR.lima; c.fillRect(cx - s * 0.78, cy + s * 0.5, s * 1.56, 3);
    desenharEscudo(c, cx, cy - 2, s * 0.5);
    // antena piscando
    c.fillStyle = Math.sin(tempo * 5) > 0 ? '#ff1744' : '#5a0d17';
    circulo(c, cx + s * 0.6, cy - s * 0.6, 2.5); c.fill();
    if (flash > 0) {
        c.fillStyle = `rgba(255,40,40,${flash * 0.55})`;
        caminhoRet(c, cx - s, cy - s, 2 * s, 2 * s, 8); c.fill();
    }
}

function desenharEscudo(c, cx, cy, s) {
    c.save(); c.translate(cx, cy);
    c.beginPath();
    c.moveTo(0, -s); c.lineTo(s * 0.85, -s * 0.65); c.lineTo(s * 0.85, 0);
    c.quadraticCurveTo(s * 0.8, s * 0.75, 0, s * 1.05);
    c.quadraticCurveTo(-s * 0.8, s * 0.75, -s * 0.85, 0);
    c.lineTo(-s * 0.85, -s * 0.65); c.closePath();
    c.fillStyle = '#ffffff'; c.fill();
    c.strokeStyle = COR.lima; c.lineWidth = 2; c.stroke();
    c.strokeStyle = COR.marca; c.lineWidth = s * 0.28; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(-s * 0.4, 0); c.lineTo(-s * 0.08, s * 0.32); c.lineTo(s * 0.45, -s * 0.3); c.stroke();
    c.restore();
}

function desenharEsconderijo(c, cx, cy, tempo) {
    const s = TC * 0.5;
    const brilho = 0.35 + 0.2 * Math.sin(tempo * 4);
    const g = c.createRadialGradient(cx, cy, 2, cx, cy, TC * 0.9);
    g.addColorStop(0, `rgba(255,40,40,${brilho})`); g.addColorStop(1, 'rgba(255,40,40,0)');
    c.fillStyle = g; circulo(c, cx, cy, TC * 0.9); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.35)'; caminhoRet(c, cx - s + 3, cy - s + 5, 2 * s, 2 * s, 5); c.fill();
    c.fillStyle = '#4a3434'; caminhoRet(c, cx - s, cy - s, 2 * s, 2 * s, 5); c.fill();
    c.strokeStyle = '#1e1414'; c.lineWidth = 1.5; c.stroke();
    // telhado de zinco
    c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 1;
    c.beginPath();
    for (let xx = cx - s + 4; xx < cx + s; xx += 5) { c.moveTo(xx, cy - s + 2); c.lineTo(xx, cy + s - 2); }
    c.stroke();
    c.fillStyle = '#6b3a3a'; c.fillRect(cx - s * 0.6, cy - s * 0.8, s * 0.5, s * 0.4);
    c.fillStyle = '#2a1b1b'; c.fillRect(cx + s * 0.1, cy + s * 0.15, s * 0.6, s * 0.6);
    // "X" de pichação
    c.strokeStyle = '#ff5252'; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(cx - s * 0.5, cy - s * 0.05); c.lineTo(cx - s * 0.05, cy + s * 0.55);
    c.moveTo(cx - s * 0.05, cy - s * 0.05); c.lineTo(cx - s * 0.5, cy + s * 0.55); c.stroke();
    c.fillStyle = Math.sin(tempo * 7) > 0 ? '#ff1744' : '#4d0b12';
    circulo(c, cx + s * 0.65, cy - s * 0.65, 3); c.fill();
}

// ---------------------------------------------------------------- produtos (torres)
function placaTorre(c, cor) {
    const s = TC * 0.40;
    c.fillStyle = 'rgba(0,0,0,0.3)'; caminhoRet(c, -s + 2, -s + 4, 2 * s, 2 * s, 8); c.fill();
    const g = c.createLinearGradient(0, -s, 0, s);
    g.addColorStop(0, '#3a4558'); g.addColorStop(1, '#222a37');
    c.fillStyle = g; caminhoRet(c, -s, -s, 2 * s, 2 * s, 8); c.fill();
    c.strokeStyle = '#10151d'; c.lineWidth = 1.5; c.stroke();
    c.globalAlpha = 0.75; c.strokeStyle = cor; c.lineWidth = 2;
    caminhoRet(c, -s + 3, -s + 3, 2 * s - 6, 2 * s - 6, 6); c.stroke();
    c.globalAlpha = 1;
}

function pipsNivel(c, nivel) {
    const s = TC * 0.40;
    for (let i = 0; i <= nivel; i++) {
        const x = -nivel * 4 + i * 8;
        c.fillStyle = COR.lima; circulo(c, x, s - 1, 2.8); c.fill();
        c.strokeStyle = '#10151d'; c.lineWidth = 1; c.stroke();
    }
}

function clarao(c, x, y, tam) {
    c.fillStyle = '#fff3b0';
    c.beginPath();
    for (let i = 0; i < 10; i++) {
        const a = i * Math.PI / 5, rr = i % 2 ? tam * 0.4 : tam;
        c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    c.closePath(); c.fill();
}

const DESENHO_TORRE = {
    cftv(c, t, tempo, icone) {
        placaTorre(c, gameData.torres.cftv.cor);
        c.fillStyle = '#b0bec5'; circulo(c, 0, 0, TC * 0.1); c.fill();
        c.strokeStyle = '#37474f'; c.lineWidth = 1; c.stroke();
        c.save(); c.rotate(t.ang);
        c.fillStyle = '#78909c'; c.fillRect(0, -2.5, TC * 0.12, 5);
        const L = TC * (0.32 + t.nivel * 0.03);
        const g = c.createLinearGradient(0, -TC * 0.11, 0, TC * 0.11);
        g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#b8c4ca');
        c.fillStyle = g; caminhoRet(c, TC * 0.02, -TC * 0.11, L, TC * 0.22, 4); c.fill();
        c.strokeStyle = '#37474f'; c.lineWidth = 1; c.stroke();
        c.fillStyle = '#455a64'; c.fillRect(TC * 0.02 + L - 4, -TC * 0.13, 6, TC * 0.26);
        c.fillStyle = '#1b2631'; circulo(c, TC * 0.02 + L + 1, 0, TC * 0.07); c.fill();
        c.fillStyle = t.vendo ? '#ff5252' : '#4fc3f7'; circulo(c, TC * 0.02 + L + 2, -1, TC * 0.03); c.fill();
        c.fillStyle = COR.marca; c.fillRect(TC * 0.08, -TC * 0.11, 4, TC * 0.22);
        c.restore();
        if (!icone) {
            c.fillStyle = Math.sin(tempo * 6) > 0 ? '#ff1744' : '#5a0d17';
            circulo(c, -TC * 0.27, -TC * 0.27, 2.5); c.fill();
        }
    },

    vigilante(c, t, tempo) {
        placaTorre(c, gameData.torres.vigilante.cor);
        const s = TC * 0.27;
        const g = c.createLinearGradient(0, -s, 0, s);
        g.addColorStop(0, COR.marcaClara); g.addColorStop(1, COR.marcaEsc);
        c.fillStyle = g; caminhoRet(c, -s, -s, 2 * s, 2 * s, 5); c.fill();
        c.strokeStyle = '#0a1a4a'; c.lineWidth = 1.5; c.stroke();
        c.strokeStyle = COR.lima; c.lineWidth = 2;
        caminhoRet(c, -s + 4, -s + 4, 2 * s - 8, 2 * s - 8, 3); c.stroke();
        c.save(); c.rotate(t.ang);
        const cano = TC * 0.4 + t.nivel * 3;
        c.fillStyle = '#16191e'; c.fillRect(0, -2, cano, 4);
        c.fillStyle = '#2b2f36'; c.fillRect(TC * 0.08, -4, TC * 0.14, 8);
        c.fillStyle = '#f1c27d'; circulo(c, 0, 0, TC * 0.11); c.fill();
        c.fillStyle = '#0b2a7a';
        c.beginPath(); c.arc(-1, 0, TC * 0.12, Math.PI * 0.5, Math.PI * 1.5); c.fill();
        c.fillStyle = COR.lima; c.fillRect(-TC * 0.06, -1.5, 4, 3);
        if (tempo - (t.ultimoTiro || -9) < 0.07) clarao(c, cano + 3, 0, 7);
        c.restore();
    },

    cerca(c, t, tempo) {
        const s = TC * 0.4;
        c.fillStyle = 'rgba(0,0,0,0.3)'; caminhoRet(c, -s + 2, -s + 4, 2 * s, 2 * s, 6); c.fill();
        c.fillStyle = '#5d5444'; caminhoRet(c, -s, -s, 2 * s, 2 * s, 6); c.fill();
        c.strokeStyle = '#2e281f'; c.lineWidth = 1.5; c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.08)';
        for (let i = 0; i < 14; i++) c.fillRect(Math.sin(i * 12.9) * s * 0.9, Math.cos(i * 7.3) * s * 0.9, 2, 2);
        const p = TC * 0.31;
        const postes = [[-p, -p], [p, -p], [p, p], [-p, p]];
        const ativo = (t.flash || 0) > 0;
        c.save();
        if (ativo) { c.shadowColor = '#ffeb3b'; c.shadowBlur = 10; }
        c.strokeStyle = ativo ? '#fff59d' : '#b0bec5'; c.lineWidth = 1.3;
        for (const off of [0, 4]) {
            c.beginPath();
            for (let i = 0; i <= 4; i++) {
                const [x, y] = postes[i % 4];
                const fx = x - Math.sign(x) * off, fy = y - Math.sign(y) * off;
                i ? c.lineTo(fx, fy) : c.moveTo(fx, fy);
            }
            c.stroke();
        }
        c.restore();
        for (const [x, y] of postes) {
            c.fillStyle = '#eceff1'; circulo(c, x, y, 3.5); c.fill();
            c.strokeStyle = '#37474f'; c.lineWidth = 1; c.stroke();
        }
        c.fillStyle = '#263238'; caminhoRet(c, -TC * 0.14, -TC * 0.14, TC * 0.28, TC * 0.28, 4); c.fill();
        c.fillStyle = ativo ? '#ffffff' : '#ffd54a';
        c.beginPath();
        c.moveTo(2, -TC * 0.11); c.lineTo(-TC * 0.07, 1); c.lineTo(-1, 1);
        c.lineTo(-3, TC * 0.11); c.lineTo(TC * 0.07, -2); c.lineTo(1, -2); c.closePath(); c.fill();
    },

    nevoa(c, t, tempo, icone) {
        placaTorre(c, gameData.torres.nevoa.cor);
        const g = c.createRadialGradient(-4, -4, 2, 0, 0, TC * 0.22);
        g.addColorStop(0, '#eceff1'); g.addColorStop(1, '#78909c');
        c.fillStyle = g; circulo(c, 0, 0, TC * 0.21); c.fill();
        c.strokeStyle = '#37474f'; c.lineWidth = 1.5; c.stroke();
        c.strokeStyle = 'rgba(55,71,79,0.6)'; c.lineWidth = 1;
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4;
            c.beginPath(); c.moveTo(Math.cos(a) * TC * 0.11, Math.sin(a) * TC * 0.11);
            c.lineTo(Math.cos(a) * TC * 0.19, Math.sin(a) * TC * 0.19); c.stroke();
        }
        c.fillStyle = '#37474f'; circulo(c, 0, 0, TC * 0.08); c.fill();
        c.fillStyle = '#b3e5fc'; circulo(c, 0, 0, TC * 0.04); c.fill();
        const tt = icone ? 0.5 : tempo;
        for (let i = 0; i < 3; i++) {
            const f = (tt * 0.6 + i / 3) % 1;
            const a = tt * 1.2 + i * 2.1;
            c.fillStyle = `rgba(255,255,255,${(1 - f) * 0.55})`;
            circulo(c, Math.cos(a) * TC * (0.08 + f * 0.25), Math.sin(a) * TC * (0.08 + f * 0.25), 3 + f * 6); c.fill();
        }
    },

    alarme(c, t, tempo) {
        placaTorre(c, gameData.torres.alarme.cor);
        c.fillStyle = '#eceff1'; caminhoRet(c, -TC * 0.24, -TC * 0.24, TC * 0.48, TC * 0.48, 6); c.fill();
        c.strokeStyle = '#90a4ae'; c.lineWidth = 1.5; c.stroke();
        c.fillStyle = COR.marca; c.fillRect(-TC * 0.24, TC * 0.12, TC * 0.48, 4);
        const piscando = t.disparado && Math.floor(tempo * 6) % 2 === 0;
        const g = c.createRadialGradient(-3, -5, 1, 0, -2, TC * 0.16);
        if (piscando) { g.addColorStop(0, '#ffd0cc'); g.addColorStop(1, '#ff1744'); }
        else { g.addColorStop(0, '#ef9a9a'); g.addColorStop(1, '#8e1b1b'); }
        c.fillStyle = g; circulo(c, 0, -2, TC * 0.15); c.fill();
        c.strokeStyle = '#5d1010'; c.lineWidth = 1; c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.6)'; elipse(c, -3, -6, 3, 2); c.fill();
        for (let i = 0; i < 3; i++) {
            c.fillStyle = i === Math.floor(tempo * 2) % 3 ? COR.lima : '#5a6b2a';
            circulo(c, -6 + i * 6, TC * 0.19, 1.8); c.fill();
        }
    },

    drone(c, t, tempo, icone) {
        // heliponto
        const s = TC * 0.4;
        c.fillStyle = 'rgba(0,0,0,0.25)'; circulo(c, 2, 4, s); c.fill();
        c.fillStyle = '#2a3342'; circulo(c, 0, 0, s); c.fill();
        c.strokeStyle = COR.lima; c.lineWidth = 2; c.setLineDash([5, 4]);
        circulo(c, 0, 0, s - 4); c.stroke(); c.setLineDash([]);
        // em voo, o corpo é desenhado à parte (desenharDroneVoando); aqui fica só o heliponto
        if (!icone && t.px !== undefined) {
            c.fillStyle = COR.lima; c.font = `900 ${TC * 0.3}px "Segoe UI", sans-serif`;
            c.textAlign = 'center'; c.textBaseline = 'middle';
            c.globalAlpha = 0.5; c.fillText('H', 0, 1); c.globalAlpha = 1;
            return;
        }
        c.fillStyle = 'rgba(0,0,0,0.35)'; elipse(c, 0, 5, TC * 0.25, TC * 0.1); c.fill();
        c.save(); c.translate(0, icone ? -2 : -7);
        corpoDrone(c, t, tempo, icone);
        c.restore();
    },
};

function corpoDrone(c, t, tempo, icone) {
        c.save(); c.rotate(t.ang);
        const a = TC * 0.23;
        c.strokeStyle = '#263238'; c.lineWidth = 3.5; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-a, -a); c.lineTo(a, a); c.moveTo(-a, a); c.lineTo(a, -a); c.stroke();
        const rot = icone ? 0.6 : tempo * 40;
        for (const [x, y] of [[-a, -a], [a, -a], [a, a], [-a, a]]) {
            c.fillStyle = 'rgba(220,235,255,0.28)'; circulo(c, x, y, TC * 0.12); c.fill();
            c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 1; c.stroke();
            c.strokeStyle = 'rgba(30,40,50,0.75)'; c.lineWidth = 2;
            c.beginPath();
            c.moveTo(x - Math.cos(rot) * TC * 0.11, y - Math.sin(rot) * TC * 0.11);
            c.lineTo(x + Math.cos(rot) * TC * 0.11, y + Math.sin(rot) * TC * 0.11); c.stroke();
        }
        c.fillStyle = '#f5f7fa'; caminhoRet(c, -TC * 0.14, -TC * 0.1, TC * 0.28, TC * 0.2, 5); c.fill();
        c.strokeStyle = '#263238'; c.lineWidth = 1.2; c.stroke();
        c.fillStyle = COR.marca; c.fillRect(-TC * 0.08, -TC * 0.1, 4, TC * 0.2);
        c.fillStyle = COR.lima; c.fillRect(-TC * 0.02, -TC * 0.1, 3, TC * 0.2);
        c.fillStyle = t.nivel >= 2 ? '#ff7043' : '#1b2631'; circulo(c, TC * 0.15, 0, 3.2); c.fill();
        if (tempo - (t.ultimoTiro || -9) < 0.05) clarao(c, TC * 0.22, 0, 5);
        c.restore();
}

function desenharDroneVoando(c, t, tempo) {
    const bob = Math.sin(tempo * 3 + t.id) * 2.5;
    const alt = DRONE_ALTURA + bob;
    // sombra no chão (menor e mais clara quanto mais alto)
    c.fillStyle = 'rgba(0,0,0,0.28)'; elipse(c, t.px, t.py + 4, TC * 0.22, TC * 0.09); c.fill();
    c.save();
    c.translate(t.px, t.py - alt);
    // inclina levemente na direção do movimento
    c.rotate(Math.max(-0.25, Math.min(0.25, (t.vx || 0) / (TC * 12))));
    corpoDrone(c, t, tempo, false);
    c.restore();
}

function desenharTorre(c, t, tempo, icone) {
    c.save();
    if (!icone) c.translate(t.cx, t.cy);
    DESENHO_TORRE[t.tipo](c, t, tempo, icone);
    pipsNivel(c, t.nivel);
    c.restore();
}

function desenharIconeTorre(cv, tipo) {
    const c = cv.getContext('2d');
    const esc = cv.width / (TC * 1.0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.save();
    c.translate(cv.width / 2, cv.height / 2);
    c.scale(esc, esc);
    desenharTorre(c, { tipo, nivel: 0, ang: -Math.PI / 5, id: 1 }, 0, true);
    c.restore();
}

// ---------------------------------------------------------------- áreas de efeito
function desenharAlcance(c, cx, cy, raio, valido) {
    c.save();
    c.fillStyle = valido ? 'rgba(79,134,255,0.13)' : 'rgba(255,82,82,0.13)';
    circulo(c, cx, cy, raio); c.fill();
    c.setLineDash([6, 5]);
    c.strokeStyle = valido ? 'rgba(212,255,58,0.85)' : 'rgba(255,82,82,0.9)';
    c.lineWidth = 2; c.stroke();
    c.restore();
}

function desenharConeCftv(c, t, raio) {
    const abertura = 0.42;
    const g = c.createRadialGradient(t.cx, t.cy, 4, t.cx, t.cy, raio);
    const cor = t.vendo ? '255,82,82' : '79,195,247';
    g.addColorStop(0, `rgba(${cor},0.28)`); g.addColorStop(1, `rgba(${cor},0.02)`);
    c.fillStyle = g;
    c.beginPath(); c.moveTo(t.cx, t.cy);
    c.arc(t.cx, t.cy, raio, t.ang - abertura, t.ang + abertura); c.closePath(); c.fill();
}

function desenharFeixesAlarme(c, t, tempo) {
    const raio = TC * 1.3;
    for (let i = 0; i < 2; i++) {
        const a = tempo * 5 + i * Math.PI;
        const g = c.createRadialGradient(t.cx, t.cy, 2, t.cx, t.cy, raio);
        const cor = i ? '41,121,255' : '255,23,68';
        g.addColorStop(0, `rgba(${cor},0.45)`); g.addColorStop(1, `rgba(${cor},0)`);
        c.fillStyle = g;
        c.beginPath(); c.moveTo(t.cx, t.cy); c.arc(t.cx, t.cy, raio, a - 0.35, a + 0.35); c.closePath(); c.fill();
    }
}

function desenharNevoa(c, t, raio, tempo) {
    for (let i = 0; i < 8; i++) {
        const dir = i % 2 ? 1 : -1;
        const a = i * Math.PI * 2 / 8 + tempo * 0.25 * dir;
        const d = raio * (0.25 + ((i * 37) % 10) / 10 * 0.45);
        const x = t.cx + Math.cos(a) * d, y = t.cy + Math.sin(a) * d;
        const tam = TC * (0.7 + 0.15 * Math.sin(tempo * 1.3 + i));
        const g = c.createRadialGradient(x, y, 1, x, y, tam);
        g.addColorStop(0, 'rgba(225,235,245,0.26)'); g.addColorStop(1, 'rgba(225,235,245,0)');
        c.fillStyle = g; circulo(c, x, y, tam); c.fill();
    }
}

// ---------------------------------------------------------------- personagens
function barraVida(c, x, y, w, pct, cor) {
    c.fillStyle = 'rgba(0,0,0,0.6)'; caminhoRet(c, x - w / 2 - 1, y - 1, w + 2, 6, 3); c.fill();
    c.fillStyle = cor; caminhoRet(c, x - w / 2, y, Math.max(1, w * pct), 4, 2); c.fill();
}

function estrelasAtordoado(c, x, y, tempo) {
    for (let i = 0; i < 3; i++) {
        const a = tempo * 6 + i * Math.PI * 2 / 3;
        const px = x + Math.cos(a) * 9, py = y + Math.sin(a) * 3;
        c.fillStyle = '#ffeb3b';
        c.beginPath();
        for (let k = 0; k < 10; k++) {
            const aa = k * Math.PI / 5 - Math.PI / 2, rr = k % 2 ? 1.3 : 3.2;
            c.lineTo(px + Math.cos(aa) * rr, py + Math.sin(aa) * rr);
        }
        c.closePath(); c.fill();
    }
}

function desenharInimigo(c, e, tempo) {
    const def = e.def, esc = def.escala;
    const pe = TC * 0.28, h = TC * 0.88 * esc;
    const oculto = def.camuflado && !e.revelado;
    const larg = TC * 0.26 * esc * (def.moto ? 1.6 : 1);
    c.save(); c.translate(e.x, e.y);
    c.fillStyle = 'rgba(0,0,0,0.28)'; elipse(c, 0, pe, larg, TC * 0.09 * esc); c.fill();
    if (def.chefe) {
        c.strokeStyle = `rgba(255,193,7,${0.5 + 0.3 * Math.sin(tempo * 6)})`; c.lineWidth = 2.5;
        elipse(c, 0, pe, larg * 1.35, TC * 0.13 * esc); c.stroke();
    }
    if (e.lento > 0) {
        c.strokeStyle = 'rgba(144,202,249,0.9)'; c.lineWidth = 2;
        elipse(c, 0, pe, larg * 1.15, TC * 0.1 * esc); c.stroke();
    }
    c.restore();

    c.globalAlpha = oculto ? 0.22 + 0.08 * Math.sin(tempo * 8 + e.id) : 1;
    const andando = !e.parado && e.atordoado <= 0;
    const inclinar = e.atordoado > 0 ? Math.sin(tempo * 14 + e.id) * 0.12 : 0;
    const { topo } = desenharPersonagem(c, e.tipo, e, tempo, { escala: esc, andando, inclinar });
    c.globalAlpha = 1;

    if (e.marca > 0 && !oculto) {
        const ry = e.y + pe - h * 0.5, rr = TC * 0.22 * esc;
        c.strokeStyle = 'rgba(255,82,82,0.85)'; c.lineWidth = 1.5;
        circulo(c, e.x, ry, rr); c.stroke();
        c.beginPath();
        c.moveTo(e.x - rr - 3, ry); c.lineTo(e.x - rr + 3, ry);
        c.moveTo(e.x + rr - 3, ry); c.lineTo(e.x + rr + 3, ry); c.stroke();
    }
    if (e.atordoado > 0) estrelasAtordoado(c, e.x, topo - 2, tempo);
    if (!oculto && e.vida < e.vidaMax) {
        barraVida(c, e.x, topo - 9, def.chefe ? TC * 0.9 : TC * 0.6, Math.max(0, e.vida / e.vidaMax), def.chefe ? '#ffb300' : '#ff5252');
    }
}

function desenharGuarda(c, g, tempo) {
    const pe = TC * 0.28;
    c.save();
    c.globalAlpha = Math.min(1, g.vidaUtil);
    c.fillStyle = 'rgba(0,0,0,0.28)'; elipse(c, g.x, g.y + pe, TC * 0.24, TC * 0.08); c.fill();
    c.strokeStyle = 'rgba(212,255,58,0.8)'; c.lineWidth = 1.5;
    elipse(c, g.x, g.y + pe, TC * 0.3, TC * 0.1); c.stroke();
    const { topo } = desenharPersonagem(c, 'guarda', g, tempo, { andando: !g.lutando });
    barraVida(c, g.x, topo - 7, TC * 0.55, Math.max(0, g.vida / g.vidaMax), COR.marcaClara);
    c.restore();
}

// invasor neutralizado: cai para trás e some
function desenharCorpo(c, k, tempo) {
    const p = 1 - k.vida / k.max;
    const queda = Math.min(1, p * 2.6);
    const quique = queda >= 1 ? Math.sin(Math.min(1, (p - 0.38) * 5) * Math.PI) * 0.08 : 0;
    c.globalAlpha = Math.min(1, (k.vida / k.max) * 2);
    c.fillStyle = 'rgba(0,0,0,0.2)'; elipse(c, k.x, k.y + TC * 0.28, TC * 0.3 * k.escala, TC * 0.08); c.fill();
    const lado = k.olhaEsq ? 1 : -1;
    desenharPersonagem(c, k.tipo, k, tempo, { escala: k.escala, andando: false, inclinar: lado * (queda * 1.45 - quique) });
    c.globalAlpha = 1;
}

function desenharViatura(c, v, tempo) {
    c.save(); c.translate(v.x, v.y); c.rotate(v.ang);
    const L = TC * 0.95, W = TC * 0.48;
    const g = c.createLinearGradient(L / 2, 0, L / 2 + TC * 1.2, 0);
    g.addColorStop(0, 'rgba(255,245,200,0.4)'); g.addColorStop(1, 'rgba(255,245,200,0)');
    c.fillStyle = g;
    c.beginPath(); c.moveTo(L / 2, -W / 2.5); c.lineTo(L / 2 + TC * 1.2, -W); c.lineTo(L / 2 + TC * 1.2, W); c.lineTo(L / 2, W / 2.5); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.35)'; caminhoRet(c, -L / 2 + 3, -W / 2 + 4, L, W, 8); c.fill();
    c.fillStyle = '#f5f7fa'; caminhoRet(c, -L / 2, -W / 2, L, W, 8); c.fill();
    c.strokeStyle = '#263238'; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = COR.marca; c.fillRect(-L / 2 + 5, -W / 2 + 1, L - 10, 4); c.fillRect(-L / 2 + 5, W / 2 - 5, L - 10, 4);
    c.fillStyle = COR.lima; c.fillRect(-L / 2 + 5, -W / 2 + 5, L - 10, 1.5); c.fillRect(-L / 2 + 5, W / 2 - 6.5, L - 10, 1.5);
    c.fillStyle = '#1e2a36';
    caminhoRet(c, L * 0.12, -W / 2 + 6, L * 0.16, W - 12, 3); c.fill();
    caminhoRet(c, -L * 0.36, -W / 2 + 6, L * 0.12, W - 12, 3); c.fill();
    const alt = Math.floor(tempo * 8) % 2;
    c.save();
    c.shadowBlur = 12;
    c.shadowColor = alt ? '#ff1744' : '#2979ff';
    c.fillStyle = alt ? '#ff1744' : '#5a0d17'; c.fillRect(-4, -W / 2 + 6, 6, (W - 12) / 2);
    c.shadowColor = alt ? '#ff1744' : '#2979ff';
    c.fillStyle = alt ? '#0d2a5a' : '#2979ff'; c.fillRect(-4, 0, 6, (W - 12) / 2);
    c.restore();
    c.restore();
}

// ---------------------------------------------------------------- efeitos
function desenharProjetil(c, p) {
    const n = Math.hypot(p.vx, p.vy) || 1;
    c.strokeStyle = p.cor; c.lineWidth = p.tam; c.lineCap = 'round';
    c.beginPath(); c.moveTo(p.x - p.vx / n * 8, p.y - p.vy / n * 8); c.lineTo(p.x, p.y); c.stroke();
}

function desenharRaio(c, r) {
    const a = Math.max(0, r.vida / r.max);
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.shadowColor = '#ffeb3b'; c.shadowBlur = 14;
    c.strokeStyle = `rgba(255,241,118,${a})`; c.lineWidth = 3.5;
    c.beginPath(); r.pontos.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.stroke();
    c.shadowBlur = 0;
    c.strokeStyle = `rgba(255,255,255,${a})`; c.lineWidth = 1.3; c.stroke();
    c.restore();
}

function desenharParticula(c, p) {
    const a = Math.max(0, p.vida / p.max);
    c.globalAlpha = a;
    c.fillStyle = p.cor;
    if (p.tipo === 'quad') c.fillRect(p.x - p.tam / 2, p.y - p.tam / 2, p.tam, p.tam);
    else { circulo(c, p.x, p.y, p.tam * (p.tipo === 'fumaca' ? (2 - a) : 1)); c.fill(); }
    c.globalAlpha = 1;
}

function desenharTexto(c, t) {
    const a = Math.min(1, t.vida / 0.4);
    c.globalAlpha = a;
    c.font = `800 ${t.tam || 13}px "Segoe UI", system-ui, sans-serif`;
    c.textAlign = 'center';
    c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,0.75)';
    c.strokeText(t.texto, t.x, t.y);
    c.fillStyle = t.cor; c.fillText(t.texto, t.x, t.y);
    c.globalAlpha = 1;
}

// ---------------------------------------------------------------- quadro principal
let _vinheta = null;
function vinhetaAlarme(c, w, h) {
    if (!_vinheta || _vinheta.w !== w || _vinheta.h !== h) {
        const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.65);
        g.addColorStop(0, 'rgba(255,0,40,0)'); g.addColorStop(1, 'rgba(255,0,40,0.55)');
        _vinheta = { w, h, g };
    }
    return _vinheta.g;
}

function renderizar() {
    const m = G.mapa; if (!m) return;
    const c = ctx, tempo = G.tempo;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.save();
    if (G.shake > 0.2) c.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
    c.drawImage(G.fundo, 0, 0, m.largura, m.altura);

    // destaque dos pontos livres ao construir
    if (G.construir) {
        const pulso = 0.45 + 0.35 * Math.sin(performance.now() / 160);
        c.strokeStyle = `rgba(212,255,58,${pulso})`; c.lineWidth = 2;
        for (const s of m.slots) {
            if (G.torrePorCelula[s.x + ',' + s.y]) continue;
            caminhoRet(c, s.x * TC + 4, s.y * TC + 4, TC - 8, TC - 8, 7); c.stroke();
        }
    }

    desenharEsconderijo(c, m.L.x * TC + TC / 2, m.L.y * TC + TC / 2, tempo);

    // efeitos de chão
    for (const t of G.torres) {
        const n = nivelTorre(t);
        if (t.tipo === 'cftv') desenharConeCftv(c, t, n.alcance * TC);
        else if (t.tipo === 'alarme' && t.disparado) desenharFeixesAlarme(c, t, tempo);
    }

    // alcance (seleção ou fantasma de construção)
    const sel = G.selecionada;
    if (sel) desenharAlcance(c, sel.cx, sel.cy, nivelTorre(sel).alcance * TC, true);
    else if (G.hover && !G.construir) {
        const th = G.torrePorCelula[G.hover.cx + ',' + G.hover.cy];
        if (th) desenharAlcance(c, th.cx, th.cy, nivelTorre(th).alcance * TC, true);
    }

    for (const t of G.torres) desenharTorre(c, t, tempo, false);

    desenharCliente(c, m.C.x * TC + TC / 2, m.C.y * TC + TC / 2, tempo, G.vida / G.vidaMax, G.flashBase);

    for (const k of G.corpos) desenharCorpo(c, k, tempo);

    // personagens ordenados por profundidade
    const ents = [];
    for (const e of G.inimigos) ents.push([e.y, 0, e]);
    for (const g of G.guardas) ents.push([g.y, 1, g]);
    for (const v of G.viaturas) ents.push([v.y, 2, v]);
    ents.sort((a, b) => a[0] - b[0]);
    for (const [, k, o] of ents) {
        if (k === 0) desenharInimigo(c, o, tempo);
        else if (k === 1) desenharGuarda(c, o, tempo);
        else desenharViatura(c, o, tempo);
    }

    for (const t of G.torres) if (t.tipo === 'nevoa') desenharNevoa(c, t, nivelTorre(t).alcance * TC, tempo);
    for (const t of G.torres) if (t.tipo === 'drone' && t.px !== undefined) desenharDroneVoando(c, t, tempo);
    for (const p of G.projeteis) desenharProjetil(c, p);
    for (const r of G.raios) desenharRaio(c, r);
    for (const p of G.particulas) desenharParticula(c, p);
    for (const t of G.textos) desenharTexto(c, t);

    // fantasma do produto a instalar
    if (G.construir && G.hover) {
        const { cx, cy } = G.hover;
        const ok = podeConstruir(cx, cy);
        const def = gameData.torres[G.construir];
        const px = cx * TC + TC / 2, py = cy * TC + TC / 2;
        desenharAlcance(c, px, py, def.niveis[0].alcance * TC, ok);
        c.globalAlpha = 0.65;
        desenharTorre(c, { tipo: G.construir, nivel: 0, ang: -Math.PI / 2, cx: px, cy: py, id: 0 }, tempo, false);
        c.globalAlpha = 1;
    }
    c.restore();

    // vinheta de alarme e flash do pânico
    if (G.alarmeNivel > 0.01) {
        c.globalAlpha = G.alarmeNivel * (0.16 + 0.12 * Math.sin(performance.now() / 120));
        c.fillStyle = vinhetaAlarme(c, m.largura, m.altura);
        c.fillRect(0, 0, m.largura, m.altura);
        c.globalAlpha = 1;
    }
    if (G.flashPanico > 0) {
        c.fillStyle = `rgba(255,255,255,${G.flashPanico * 0.6})`;
        c.fillRect(0, 0, m.largura, m.altura);
    }
}
