'use strict';
// ============================================================================
//  GuardTower — Personagens animados (vetoriais, desenhados por código)
//
//  Cada personagem é um "esqueleto" simples (quadril, joelhos, ombros,
//  cotovelos, cabeça) animado por um ciclo de caminhada. Ele é desenhado
//  de lado, olhando para a direita, com os pés em (0, 0).
//  Os ângulos dos membros são medidos a partir da vertical para baixo:
//  positivo = para a frente.
// ============================================================================

const ESTILOS = {
    ladrao: {
        pele: '#e0a878', camisa: '#2a2d33', calca: '#7a4a24', sapato: '#161616',
        cabeca: 'bone', corCabeca: '#e53935', mascara: true, item: 'arma', costas: 'sacola',
    },
    motoqueiro: {
        pele: '#c98b5b', camisa: '#6a1fd6', calca: '#1d1d2b', sapato: '#111',
        cabeca: 'capacete', corCabeca: '#7c4dff', moto: true,
    },
    arrombador: {
        pele: '#d49a6a', camisa: '#5b6068', calca: '#2f3640', sapato: '#111',
        cabeca: 'gorro', corCabeca: '#1b1b1b', item: 'pe_de_cabra', colete: '#2b2f36', largura: 1.35,
    },
    hacker: {
        pele: '#e8b98f', camisa: '#1f3a2a', calca: '#151a1f', sapato: '#0d0d0d',
        cabeca: 'capuz', corCabeca: '#24452f', item: 'laptop',
    },
    chefe: {
        pele: '#d7a07a', camisa: '#1c1c22', calca: '#1c1c22', sapato: '#3b2416',
        cabeca: 'chapeu', corCabeca: '#2a2a30', item: 'arma', oculos: true, corrente: true,
        gravata: '#c62828', largura: 1.25,
    },
    guarda: {   // guarda da empresa de segurança, chamado pelo alarme
        pele: '#e9b98c', camisa: '#1f5bff', calca: '#13161c', sapato: '#0b0b0b',
        cabeca: 'quepe', corCabeca: '#0b2a7a', item: 'cassetete', emblema: true, cinto: '#d4ff3a', largura: 1.05,
    },
    vigia: {   // vigilante da guarita
        pele: '#c98b5b', camisa: '#2f3a48', calca: '#1c2128', sapato: '#0b0b0b',
        cabeca: 'bone', corCabeca: '#1d2a3c', rabo: '#3a2414', item: 'arma',
        colete: '#3b4654', emblema: true, corEmblema: '#d4ff3a', largura: 1.0,
    },
};

// ---------------------------------------------------------------- cores
const _corCache = new Map();
function _hexRgb(h) {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function misturar(hex, alvo, f) {
    if (f <= 0) return hex;
    const k = hex + alvo + Math.round(f * 10);
    let r = _corCache.get(k);
    if (!r) {
        const a = _hexRgb(hex), b = _hexRgb(alvo), q = Math.round(f * 10) / 10;
        r = `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * q)).join(',')})`;
        _corCache.set(k, r);
    }
    return r;
}
const escurecer = (hex, f) => misturar(hex, '#000000', f);

// ---------------------------------------------------------------- helpers
const _dir = (a) => [Math.sin(a), Math.cos(a)];

function membro(c, pts, larg, cor, contorno) {
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]));
    c.strokeStyle = contorno; c.lineWidth = larg + 1.6; c.stroke();
    c.strokeStyle = cor; c.lineWidth = larg; c.stroke();
}

// ---------------------------------------------------------------- boneco
// o = { h, fase, andando, golpe (0..1), flash (0..1), tempo, sentado }
function desenharBoneco(c, est, o) {
    const u = o.h / 40;
    const L = est.largura || 1;
    const f = o.fase || 0;
    const andar = o.andando ? 1 : 0;
    const fl = o.flash || 0;
    const C = (cor) => misturar(cor, '#ffffff', fl * 0.45);
    const contorno = 'rgba(15,18,25,0.85)';
    const golpe = o.golpe || 0;

    let quadril, ombro, bob;
    if (o.sentado) {
        bob = Math.sin(o.tempo * 18) * 0.25 * u;
        quadril = [-1.5 * u, -11 * u + bob];
        ombro = [3 * u, -22 * u + bob];
    } else {
        bob = andar ? -Math.abs(Math.sin(f)) * 1.4 * u : Math.sin(o.tempo * 3) * 0.3 * u;
        quadril = [0, -15.2 * u + bob];
        ombro = [0.9 * u * andar, -28 * u + bob];
    }

    // ----- pernas
    const perna = (fase, tras) => {
        let coxa, canela;
        if (o.sentado) { coxa = 1.45; canela = -0.35; }
        else if (andar) {
            coxa = Math.sin(fase) * 0.6;
            canela = coxa - Math.max(0, Math.cos(fase)) * 0.95;
        } else { coxa = tras ? -0.08 : 0.08; canela = coxa; }
        const qx = quadril[0] + (tras ? -0.8 : 0.8) * u * L;
        const [s1, c1] = _dir(coxa), [s2, c2] = _dir(canela);
        const joelho = [qx + s1 * 7.6 * u, quadril[1] + c1 * 7.6 * u];
        const pe = [joelho[0] + s2 * 7.6 * u, joelho[1] + c2 * 7.6 * u];
        const cor = C(tras ? escurecer(est.calca, 0.3) : est.calca);
        membro(c, [[qx, quadril[1]], joelho, pe], 4.4 * u * Math.sqrt(L), cor, contorno);
        c.fillStyle = C(est.sapato);
        elipse(c, pe[0] + 1.3 * u, pe[1] - 0.2 * u, 2.7 * u, 1.4 * u); c.fill();
    };

    // ----- braços (+ item na mão da frente)
    const braco = (fase, tras) => {
        let sup, ante;
        const item = tras ? null : est.item;
        if (o.sentado) { sup = 1.6; ante = 0.4; }
        else if (item === 'arma' && o.mira !== undefined) { sup = o.mira - 0.12; ante = o.mira + golpe * 0.25; }
        else if (item === 'arma') { sup = 1.3 - golpe * 0.35; ante = 1.55 - golpe * 0.3; }
        else if (item === 'laptop') { sup = 0.45; ante = 1.65; }
        else if (item === 'cassetete' || item === 'pe_de_cabra') {
            const sw = Math.sin(golpe * Math.PI);
            sup = 0.35 + sw * 2.2 - (andar ? Math.sin(fase) * 0.3 : 0);
            ante = sup + 0.6 + sw * 0.4;
        } else {
            sup = andar ? -Math.sin(fase) * 0.65 : (tras ? -0.1 : 0.1);
            ante = sup + 0.45 + (andar ? 0.15 : 0);
        }
        const ox = ombro[0] + (tras ? -1.5 : 1.2) * u * L, oy = ombro[1] + 1.2 * u;
        const [s1, c1] = _dir(sup), [s2, c2] = _dir(ante);
        const cot = [ox + s1 * 6.3 * u, oy + c1 * 6.3 * u];
        const mao = [cot[0] + s2 * 5.8 * u, cot[1] + c2 * 5.8 * u];
        const cor = C(tras ? escurecer(est.camisa, 0.3) : est.camisa);
        membro(c, [[ox, oy], cot, mao], 3.6 * u * Math.sqrt(L), cor, contorno);
        if (item && item !== 'laptop') desenharItem(c, item, mao, ante, u, o, C, false);
        c.fillStyle = C(est.pele);
        circulo(c, mao[0], mao[1], 1.55 * u); c.fill();
        if (item === 'laptop') desenharItem(c, item, mao, ante, u, o, C, false);
    };

    // ordem de profundidade: membros de trás, costas, tronco, perna da frente, cabeça, braço da frente
    braco(f, true);
    perna(f + Math.PI, true);

    if (est.costas === 'sacola') {
        const sx = ombro[0] - 5.4 * u * L, sy = ombro[1] + 5 * u;
        c.fillStyle = C('#9c7a4c'); c.strokeStyle = contorno; c.lineWidth = 1;
        elipse(c, sx, sy, 3.8 * u, 5 * u); c.fill(); c.stroke();
        c.fillStyle = '#5d4426'; c.font = `900 ${5 * u}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('$', sx, sy + 0.5 * u);
    }

    // tronco
    const tw = 9.4 * u * L;
    const topo = ombro[1] - 1 * u, base = quadril[1] + 2 * u;
    c.save();
    c.beginPath();
    c.moveTo(ombro[0] - tw / 2, topo + 1.5 * u);
    c.quadraticCurveTo(ombro[0] - tw / 2, topo, ombro[0] - tw / 2 + 2 * u, topo);
    c.lineTo(ombro[0] + tw / 2 - 2 * u, topo);
    c.quadraticCurveTo(ombro[0] + tw / 2, topo, ombro[0] + tw / 2, topo + 1.5 * u);
    c.lineTo(quadril[0] + tw / 2 * 0.92, base);
    c.lineTo(quadril[0] - tw / 2 * 0.92, base);
    c.closePath();
    const gr = c.createLinearGradient(-tw / 2, 0, tw / 2, 0);
    gr.addColorStop(0, C(escurecer(est.camisa, 0.25))); gr.addColorStop(1, C(est.camisa));
    c.fillStyle = gr; c.fill();
    c.strokeStyle = contorno; c.lineWidth = 1.1; c.stroke();
    c.clip();
    if (est.colete) { c.fillStyle = C(est.colete); c.fillRect(-tw / 2, topo + 2.5 * u, tw, (base - topo) * 0.62); }
    if (est.gravata) {
        c.fillStyle = '#f5f5f5'; c.beginPath();
        c.moveTo(ombro[0] + tw / 2 - 3.2 * u, topo); c.lineTo(ombro[0] + tw / 2, topo); c.lineTo(ombro[0] + tw / 2, topo + 6 * u); c.fill();
        c.fillStyle = est.gravata; c.fillRect(ombro[0] + tw / 2 - 1.6 * u, topo + 0.5 * u, 1.4 * u, 7 * u);
    }
    if (est.cinto) { c.fillStyle = C(est.cinto); c.fillRect(-tw, base - 2.4 * u, tw * 2, 1.4 * u); }
    c.restore();
    if (est.emblema) {   // emblema no peito
        c.fillStyle = est.corEmblema || COR.lima; caminhoRet(c, ombro[0] + tw * 0.05, ombro[1] + 2.2 * u, 3.2 * u, 3.2 * u, 0.8 * u); c.fill();
        c.fillStyle = C(est.camisa); c.fillRect(ombro[0] + tw * 0.05 + 1.1 * u, ombro[1] + 3.3 * u, 1 * u, 1 * u);
    }

    perna(f, false);

    // cabeça
    const hx = ombro[0] + 0.8 * u, hy = ombro[1] - 5.6 * u, hr = 4.9 * u;
    c.fillStyle = C(est.pele); c.fillRect(hx - 1.4 * u, hy + 3 * u, 2.8 * u, 3 * u); // pescoço
    if (est.rabo) {   // rabo de cavalo
        c.fillStyle = C(est.rabo);
        elipse(c, hx - hr * 1.05, hy + 1.2 * u, 1.9 * u, 3.6 * u); c.fill();
        c.strokeStyle = contorno; c.lineWidth = 0.8; c.stroke();
    }
    if (est.cabeca === 'capuz') {
        c.fillStyle = C(est.corCabeca); circulo(c, hx - 0.6 * u, hy - 0.2 * u, hr + 1.6 * u); c.fill();
        c.strokeStyle = contorno; c.lineWidth = 1; c.stroke();
    }
    c.fillStyle = C(est.pele); circulo(c, hx, hy, hr); c.fill();
    c.strokeStyle = contorno; c.lineWidth = 1; c.stroke();
    // rosto
    c.fillStyle = C(escurecer(est.pele, 0.15));
    circulo(c, hx + hr * 0.95, hy + 0.6 * u, 1 * u); c.fill(); // nariz
    if (est.mascara) {
        c.fillStyle = '#111'; c.fillRect(hx - hr * 0.2, hy - 1.9 * u, hr * 1.25, 2.4 * u);
        c.fillStyle = '#fff'; circulo(c, hx + 2.5 * u, hy - 0.7 * u, 0.8 * u); c.fill();
    } else if (est.oculos) {
        c.fillStyle = '#0d0d0d'; caminhoRet(c, hx + 0.8 * u, hy - 1.9 * u, 3.8 * u, 2 * u, 0.8 * u); c.fill();
        c.fillRect(hx - 2 * u, hy - 1.3 * u, 3 * u, 0.6 * u);
    } else if (est.cabeca !== 'capacete') {
        c.fillStyle = '#1a1a1a'; circulo(c, hx + 2.5 * u, hy - 0.7 * u, 0.75 * u); c.fill();
    }
    if (est.cabeca !== 'capacete' && !est.mascara) {
        c.strokeStyle = escurecer(est.pele, 0.45); c.lineWidth = 0.6 * u;
        c.beginPath(); c.moveTo(hx + 1.8 * u, hy + 2.4 * u); c.lineTo(hx + 3.4 * u, hy + 2.2 * u); c.stroke();
    }
    desenharChapeu(c, est, hx, hy, hr, u, C, contorno);
    if (est.corrente) {   // corrente de ouro caindo do pescoço até o peito
        c.strokeStyle = '#ffd54a'; c.lineWidth = 0.9 * u; c.lineCap = 'round';
        c.beginPath(); c.moveTo(hx - 1.2 * u, topo + 0.6 * u);
        c.quadraticCurveTo(hx + 1 * u, topo + 6.5 * u, ombro[0] + tw / 2 - 0.6 * u, topo + 1.2 * u); c.stroke();
        c.fillStyle = '#ffd54a'; circulo(c, hx + 1.2 * u, topo + 3.9 * u, 0.9 * u); c.fill();
    }

    braco(f + Math.PI, false);
}

function desenharChapeu(c, est, hx, hy, hr, u, C, contorno) {
    const cor = C(est.corCabeca);
    c.strokeStyle = contorno; c.lineWidth = 1;
    switch (est.cabeca) {
        case 'bone':
        case 'quepe':
            c.fillStyle = cor;
            c.beginPath(); c.arc(hx, hy - 0.6 * u, hr + 0.3 * u, Math.PI, 0); c.closePath(); c.fill(); c.stroke();
            c.fillRect(hx, hy - 1.4 * u, hr + 3.6 * u, 1.4 * u); // aba
            if (est.cabeca === 'quepe') {
                c.fillStyle = est.faixa || COR.lima; c.fillRect(hx - hr, hy - 2.2 * u, hr * 2, 1 * u);
                c.fillStyle = '#ffd54a'; circulo(c, hx + 2.6 * u, hy - 3.6 * u, 0.9 * u); c.fill();
            }
            break;
        case 'gorro':
            c.fillStyle = cor;
            c.beginPath(); c.arc(hx, hy - 0.4 * u, hr + 0.5 * u, Math.PI * 1.02, -0.02); c.closePath(); c.fill();
            c.fillStyle = misturar(est.corCabeca, '#ffffff', 0.2); c.fillRect(hx - hr - 0.5 * u, hy - 1.6 * u, hr * 2 + 1 * u, 1.6 * u);
            break;
        case 'capacete': {
            const g = c.createRadialGradient(hx - 2 * u, hy - 3 * u, 1, hx, hy, hr + 2 * u);
            g.addColorStop(0, misturar(est.corCabeca, '#ffffff', 0.4)); g.addColorStop(1, cor);
            c.fillStyle = g; circulo(c, hx, hy - 0.4 * u, hr + 1.4 * u); c.fill(); c.stroke();
            c.fillStyle = 'rgba(20,30,50,0.9)';
            c.beginPath(); c.arc(hx, hy, hr + 0.6 * u, -0.55, 0.75); c.lineTo(hx + 1 * u, hy); c.closePath(); c.fill();
            c.fillStyle = 'rgba(255,255,255,0.5)'; elipse(c, hx + 3 * u, hy - 1.5 * u, 1 * u, 0.5 * u); c.fill();
            break;
        }
        case 'capuz':
            c.fillStyle = cor;
            c.beginPath(); c.arc(hx - 0.6 * u, hy - 0.2 * u, hr + 1.6 * u, Math.PI * 0.55, Math.PI * 1.75); c.closePath(); c.fill();
            break;
        case 'chapeu':
            c.fillStyle = cor;
            elipse(c, hx, hy - 2.6 * u, hr + 3.4 * u, 1.2 * u); c.fill(); c.stroke();
            caminhoRet(c, hx - hr * 0.8, hy - 7.6 * u, hr * 1.6, 5.4 * u, 1.4 * u); c.fill(); c.stroke();
            c.fillStyle = '#8b0000'; c.fillRect(hx - hr * 0.8, hy - 3.9 * u, hr * 1.6, 1.1 * u);
            break;
    }
}

function desenharItem(c, item, mao, ang, u, o, C, atras) {
    const [s, co] = _dir(ang);
    c.save();
    c.translate(mao[0], mao[1]);
    switch (item) {
        case 'arma':
            c.rotate(Math.PI / 2 - ang);
            c.fillStyle = '#26292e'; c.fillRect(-0.6 * u, -1.1 * u, 5.2 * u, 1.9 * u);
            c.fillRect(-0.4 * u, 0, 1.4 * u, 2.6 * u);
            if ((o.golpe || 0) > 0.6) clarao(c, 5.6 * u, -0.2 * u, 2.6 * u);
            break;
        case 'cassetete':
            c.rotate(-ang + Math.PI);
            c.strokeStyle = '#111'; c.lineWidth = 1.3 * u; c.lineCap = 'round';
            c.beginPath(); c.moveTo(0, 1.5 * u); c.lineTo(0, -7.5 * u); c.stroke();
            break;
        case 'pe_de_cabra':
            c.rotate(-ang + Math.PI);
            c.strokeStyle = '#c62828'; c.lineWidth = 1.2 * u; c.lineCap = 'round'; c.lineJoin = 'round';
            c.beginPath(); c.moveTo(0, 2 * u); c.lineTo(0, -8 * u); c.lineTo(1.8 * u, -9 * u); c.stroke();
            break;
        case 'laptop': {  // notebook aberto, tela virada para o hacker
            const brilho = 0.16 + 0.08 * Math.sin(o.tempo * 9);
            c.fillStyle = `rgba(105,240,174,${brilho})`;
            c.beginPath(); c.moveTo(5.2 * u, -5.6 * u); c.lineTo(5 * u, -0.6 * u); c.lineTo(-1 * u, -8 * u); c.lineTo(0 * u, -12 * u); c.fill();
            c.fillStyle = '#90a4ae'; caminhoRet(c, -1.5 * u, -0.4 * u, 7.2 * u, 1.2 * u, 0.4 * u); c.fill();
            c.strokeStyle = '#263238'; c.lineWidth = 1.1 * u; c.lineCap = 'round';
            c.beginPath(); c.moveTo(5.4 * u, -0.2 * u); c.lineTo(6.2 * u, -6 * u); c.stroke();
            c.strokeStyle = '#69f0ae'; c.lineWidth = 0.45 * u;
            c.beginPath(); c.moveTo(5 * u, -0.9 * u); c.lineTo(5.7 * u, -5.6 * u); c.stroke();
            break;
        }
    }
    c.restore();
}

function desenharMotoBike(c, u, fase, flash) {
    const C = (cor) => misturar(cor, '#ffffff', (flash || 0) * 0.75);
    const r = 3.4 * u, y = -r;
    for (const x of [-8.5 * u, 8.5 * u]) {
        c.fillStyle = '#121212'; circulo(c, x, y, r); c.fill();
        c.fillStyle = '#9e9e9e'; circulo(c, x, y, r * 0.45); c.fill();
        c.strokeStyle = '#555'; c.lineWidth = 0.6 * u;
        c.beginPath();
        for (let k = 0; k < 3; k++) {
            const a = fase * 2 + k * Math.PI / 3;
            c.moveTo(x - Math.cos(a) * r * 0.85, y - Math.sin(a) * r * 0.85);
            c.lineTo(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85);
        }
        c.stroke();
    }
    // chassi
    c.strokeStyle = '#333'; c.lineWidth = 1.2 * u; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-8.5 * u, y); c.lineTo(-2 * u, -7 * u); c.lineTo(6.5 * u, -9.5 * u); c.lineTo(8.5 * u, y); c.stroke();
    c.fillStyle = C('#6a1fd6');
    c.beginPath();
    c.moveTo(-7 * u, -8.5 * u); c.lineTo(1 * u, -10.5 * u); c.lineTo(6.5 * u, -11 * u);
    c.lineTo(5 * u, -6.5 * u); c.lineTo(-4 * u, -5.5 * u); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(15,18,25,0.85)'; c.lineWidth = 1; c.stroke();
    c.fillStyle = '#111'; caminhoRet(c, -6 * u, -11 * u, 7 * u, 1.8 * u, 0.8 * u); c.fill(); // banco
    c.strokeStyle = '#222'; c.lineWidth = 0.9 * u;
    c.beginPath(); c.moveTo(6.5 * u, -10.5 * u); c.lineTo(11 * u, -15.3 * u); c.lineTo(12.8 * u, -15.6 * u); c.stroke(); // guidão
    c.fillStyle = '#fff59d'; circulo(c, 7.4 * u, -10.4 * u, 1 * u); c.fill();
    c.fillStyle = '#777'; c.fillRect(-9.5 * u, -6 * u, 4 * u, 1 * u); // escapamento
}

// ---------------------------------------------------------------- API usada pelo render
// Desenha um personagem completo (sombra, corpo, status). ent precisa de x, y, olhaEsq.
function desenharPersonagem(c, tipo, ent, tempo, opts = {}) {
    const est = ESTILOS[tipo];
    const escala = opts.escala || 1;
    const h = TC * 0.88 * escala;
    const pe = TC * 0.28;
    const andando = !!opts.andando;
    c.save();
    c.translate(ent.x, ent.y + pe);
    if (opts.inclinar) c.rotate(opts.inclinar);
    if (ent.olhaEsq) c.scale(-1, 1);
    if (est.moto) {
        const u = h / 40;
        const tremor = andando ? Math.sin(tempo * 30 + (ent.id || 0)) * 0.25 * u : 0;
        c.translate(0, tremor);
        desenharMotoBike(c, u, ent.fase || 0, ent.flash);
        desenharBoneco(c, est, { h, fase: 0, andando: false, sentado: true, golpe: ent.golpe, flash: ent.flash, tempo });
    } else {
        desenharBoneco(c, est, { h, fase: ent.fase || 0, andando, golpe: ent.golpe, flash: ent.flash, tempo, mira: opts.mira });
    }
    c.restore();
    return { topo: ent.y + pe - h - (est.cabeca === 'chapeu' ? h * 0.12 : 0) };
}

function desenharIconeInimigo(cv, tipo) {
    const c = cv.getContext('2d');
    c.clearRect(0, 0, cv.width, cv.height);
    const esc = (cv.height * 0.86) / (TC * 0.88);
    c.save();
    c.translate(cv.width / 2 - (ESTILOS[tipo].moto ? cv.width * 0.08 : 0), cv.height * 0.95);
    c.scale(esc, esc);
    desenharPersonagem(c, tipo, { x: 0, y: -TC * 0.28, fase: 0.8 }, 0, { andando: true, escala: ESTILOS[tipo].moto ? 0.8 : 1 });
    c.restore();
}
