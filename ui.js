'use strict';
// ============================================================================
//  GuardTower — Interface (HUD, loja, seleção, habilidades, telas)
// ============================================================================
const UI = (() => {
    const $ = (id) => document.getElementById(id);
    const el = {
        vida: $('hudVida'), vidaBarra: $('hudVidaBarra'), dinheiro: $('hudDinheiro'),
        onda: $('hudOnda'), pontos: $('hudPontos'),
        loja: $('loja'), selecao: $('painelSelecao'),
        habViatura: $('habViatura'), habPanico: $('habPanico'),
        habViaturaInfo: $('habViaturaInfo'), habPanicoInfo: $('habPanicoInfo'),
        tituloOnda: $('tituloOnda'), previewOnda: $('previewOnda'), contagemBarra: $('contagemBarra'), btnOnda: $('btnOnda'),
        btnPausa: $('btnPausa'), btnVelocidade: $('btnVelocidade'), btnSom: $('btnSom'), btnMenu: $('btnMenu'),
        overlay: $('overlay'), toasts: $('toasts'), tooltip: $('tooltip'),
    };
    const cache = {};
    const cards = {};
    let mapaEscolhido = 'bairro';
    let previewOndaIdx = -1;

    const NOMES_STATS = {
        alcance:    ['Alcance', (v) => v.toFixed(1) + ' cél.'],
        dano:       ['Dano', (v) => v],
        cadencia:   ['Cadência', (v) => v + '/s'],
        marca:      ['Dano extra nos alvos', (v) => '+' + Math.round(v * 100) + '%'],
        lentidao:   ['Lentidão', (v) => Math.round(v * 100) + '%'],
        alvos:      ['Alvos por descarga', (v) => v],
        atordoa:    ['Atordoamento', (v) => v + 's'],
        intervalo:  ['Aciona a polícia', (v) => 'a cada ' + v + 's'],
        policialVida: ['Vida do policial', (v) => v],
        policialDano: ['Dano do policial', (v) => v],
        desvio:     ['Desvio de rota', (v) => '+' + v + ' por trecho filmado'],
    };
    const MODOS = [['primeiro', 'Primeiro'], ['ultimo', 'Último'], ['forte', 'Forte'], ['perto', 'Perto']];

    function definir(chave, valor, aplicar) {
        if (cache[chave] === valor) return;
        cache[chave] = valor;
        aplicar(valor);
    }

    // ------------------------------------------------------------ loja
    function criarLoja() {
        el.loja.innerHTML = '';
        for (const [tipo, def] of Object.entries(gameData.torres)) {
            const b = document.createElement('button');
            b.className = 'card';
            b.innerHTML = `<span class="tecla">${def.tecla}</span><canvas width="96" height="96"></canvas>
                <span class="nome">${def.nome}</span><span class="preco">$${def.niveis[0].custo}</span>`;
            desenharIconeTorre(b.querySelector('canvas'), tipo);
            b.addEventListener('click', () => selecionarConstrucao(tipo));
            b.addEventListener('mouseenter', () => mostrarTooltip(b, tipo));
            b.addEventListener('mouseleave', esconderTooltip);
            el.loja.appendChild(b);
            cards[tipo] = b;
        }
    }

    function mostrarTooltip(alvo, tipo) {
        const def = gameData.torres[tipo], n = def.niveis[0];
        const stats = Object.keys(n).filter(k => k !== 'custo' && NOMES_STATS[k])
            .map(k => `${NOMES_STATS[k][0]}: ${NOMES_STATS[k][1](n[k])}`).join(' · ');
        el.tooltip.innerHTML = `<b>${def.nome}</b> — $${n.custo}<br>${def.descricao}<div class="tt-stats">${stats}</div>`;
        const r = alvo.getBoundingClientRect();
        const w = 250;
        let x = r.left - w - 10;
        if (x < 8) x = Math.min(window.innerWidth - w - 8, r.right + 10);
        el.tooltip.style.left = x + 'px';
        el.tooltip.style.top = Math.max(8, r.top) + 'px';
        el.tooltip.classList.add('visivel');
    }
    function esconderTooltip() { el.tooltip.classList.remove('visivel'); }

    function selecionarConstrucao(tipo) {
        if (G.estado !== 'jogando') return;
        Som.destravar();
        G.construir = G.construir === tipo ? null : tipo;
        G.selecionada = null;
        if (G.construir && G.dinheiro < gameData.torres[tipo].niveis[0].custo) {
            toast('Créditos insuficientes para ' + gameData.torres[tipo].nome, 'perigo');
        }
        atualizarSelecao();
    }

    // ------------------------------------------------------------ painel de seleção
    function atualizarSelecao() {
        cache.selecao = null; // força redesenho
        desenharSelecao();
    }

    function assinaturaSelecao() {
        const t = G.selecionada;
        if (G.construir) return 'c:' + G.construir;
        if (!t) return 'vazio';
        return `t:${t.id}:${t.nivel}:${t.modo}:${G.dinheiro >= (custoMelhoria(t) ?? Infinity)}:${G.estado}`;
    }

    function desenharSelecao() {
        definir('selecao', assinaturaSelecao(), () => {
            const t = G.selecionada;
            if (G.construir) {
                const def = gameData.torres[G.construir];
                el.selecao.innerHTML = `<h2>Instalando</h2>
                    <div class="sel-topo"><canvas width="104" height="104"></canvas>
                    <div><div class="sel-nome">${def.nome}</div><div class="sel-nivel">$${def.niveis[0].custo}</div></div></div>
                    <p class="sel-desc">${def.descricao}</p>
                    <p class="sel-vazio">Clique num ponto <b>+</b> destacado no mapa. <kbd>Shift</kbd>+clique para instalar vários. <kbd>Esc</kbd> ou botão direito cancela.</p>`;
                desenharIconeTorre(el.selecao.querySelector('canvas'), G.construir);
                return;
            }
            if (!t) {
                el.selecao.innerHTML = `<h2>Produto selecionado</h2>
                    <p class="sel-vazio">Escolha um produto acima e instale-o num ponto <b>+</b> ao lado da rua.
                    Clique num produto instalado para melhorar, vender ou trocar o alvo.</p>`;
                return;
            }
            const def = gameData.torres[t.tipo];
            const n = def.niveis[t.nivel], prox = def.niveis[t.nivel + 1];
            const linhas = Object.keys({ ...n, ...(prox || {}) })
                .filter(k => k !== 'custo' && NOMES_STATS[k])
                .map(k => {
                    const [nome, fmt] = NOMES_STATS[k];
                    const atual = n[k] !== undefined ? fmt(n[k]) : '—';
                    const seta = prox && prox[k] !== undefined && prox[k] !== n[k] ? ` <span class="prox">→ ${fmt(prox[k])}</span>` : '';
                    return `<tr><td>${nome}</td><td>${atual}${seta}</td></tr>`;
                }).join('');
            const custo = custoMelhoria(t);
            const modos = def.ataque ? `<div class="modos">${MODOS.map(([m, r]) =>
                `<button data-modo="${m}" class="${t.modo === m ? 'ativo' : ''}">${r}</button>`).join('')}</div>` : '';
            el.selecao.innerHTML = `<h2>Produto selecionado</h2>
                <div class="sel-topo"><canvas width="104" height="104"></canvas>
                <div><div class="sel-nome">${def.nome}</div><div class="sel-nivel">Nível ${t.nivel + 1} de ${def.niveis.length}</div></div></div>
                <table class="stats">${linhas}</table>
                ${modos}
                <div class="acoes">
                    <button class="btn btn-melhorar" id="btnMelhorar" ${custo === null || G.dinheiro < custo ? 'disabled' : ''}>
                        ${custo === null ? 'Nível máximo' : `Melhorar $${custo}`}</button>
                    <button class="btn btn-vender" id="btnVender">Vender +$${valorVenda(t)}</button>
                </div>`;
            const cv = el.selecao.querySelector('canvas');
            const c = cv.getContext('2d');
            c.save(); c.translate(cv.width / 2, cv.height / 2); c.scale(cv.width / TC, cv.width / TC);
            desenharTorre(c, { ...t, ang: -Math.PI / 5 }, 0, true);
            c.restore();
            $('btnMelhorar').onclick = () => { melhorar(t); atualizarSelecao(); };
            $('btnVender').onclick = () => { vender(t); atualizarSelecao(); };
            el.selecao.querySelectorAll('[data-modo]').forEach(b => b.onclick = () => { t.modo = b.dataset.modo; atualizarSelecao(); });
        });
    }

    // ------------------------------------------------------------ onda
    function desenharPreviewOnda() {
        const idx = Math.min(G.onda, gameData.ondas.length - 1);
        const acabou = G.onda >= gameData.ondas.length;
        if (previewOndaIdx === idx + (acabou ? 1000 : 0)) return;
        previewOndaIdx = idx + (acabou ? 1000 : 0);
        el.previewOnda.innerHTML = '';
        if (acabou) {
            el.previewOnda.innerHTML = '<span class="sel-vazio">Última onda! Segure a quadrilha.</span>';
            return;
        }
        const soma = {};
        for (const g of gameData.ondas[idx]) soma[g.tipo] = (soma[g.tipo] || 0) + g.qtd;
        for (const [tipo, qtd] of Object.entries(soma)) {
            const def = gameData.inimigos[tipo];
            const chip = document.createElement('div');
            chip.className = 'chip' + (def.chefe ? ' chefe' : '') + (def.camuflado ? ' camuflado' : '');
            chip.title = `${def.nome}: ${def.descricao}`;
            chip.innerHTML = `<canvas width="56" height="56"></canvas><span>${qtd}× ${def.nome}</span>`;
            desenharIconeInimigo(chip.querySelector('canvas'), tipo);
            el.previewOnda.appendChild(chip);
        }
    }

    function atualizarPainelOnda() {
        const total = gameData.ondas.length;
        desenharPreviewOnda();
        definir('tituloOnda', G.onda >= total ? 'Onda final' : `Próxima onda: ${G.onda + 1}`, v => el.tituloOnda.textContent = v);
        let rotulo, habilitado = podeChamarOnda();
        if (G.estado === 'vitoria' || G.estado === 'derrota') { rotulo = 'Partida encerrada'; habilitado = false; }
        else if (G.estado !== 'jogando' && G.estado !== 'pausado') { rotulo = 'Iniciar 1ª onda'; habilitado = false; }
        else if (G.onda >= total) { rotulo = 'Todas as ondas enviadas'; habilitado = false; }
        else if (G.fila.length) rotulo = `Onda ${G.onda} em andamento…`;
        else if (G.onda === 0) rotulo = 'Iniciar 1ª onda ▶';
        else {
            const b = bonusAntecipacao();
            rotulo = `Chamar agora (${Math.ceil(G.contagem || 0)}s)` + (b > 0 ? ` +$${b}` : '');
        }
        definir('btnOnda', rotulo + habilitado, () => { el.btnOnda.textContent = rotulo; el.btnOnda.disabled = !habilitado; });
        const pct = G.contagem !== null ? G.contagem / CFG.tempoEntreOndas : 0;
        definir('contagem', pct.toFixed(3), v => el.contagemBarra.style.width = (v * 100) + '%');
    }

    // ------------------------------------------------------------ quadro (chamado a cada frame)
    function quadro() {
        definir('vida', Math.ceil(G.vida), v => {
            const pct = v / (G.vidaMax || 1);
            el.vida.textContent = v;
            el.vidaBarra.style.width = (pct * 100) + '%';
            el.vidaBarra.className = pct > 0.6 ? '' : pct > 0.3 ? 'media' : 'baixa';
            pulsar(el.vida);
        });
        definir('dinheiro', G.dinheiro, v => { el.dinheiro.textContent = '$' + v; pulsar(el.dinheiro); });
        definir('onda', `${G.onda}/${gameData.ondas.length}`, v => el.onda.textContent = v);
        definir('pontos', G.pontos, v => el.pontos.textContent = v.toLocaleString('pt-BR'));
        definir('vel', G.velocidade, v => { el.btnVelocidade.textContent = v + '×'; el.btnVelocidade.classList.toggle('ativo', v > 1); });
        definir('som', G.som, v => el.btnSom.classList.toggle('mudo', !v));
        definir('pausa', G.estado === 'pausado', v => el.btnPausa.textContent = v ? '▶' : '❚❚');

        for (const [tipo, b] of Object.entries(cards)) {
            const sem = G.dinheiro < gameData.torres[tipo].niveis[0].custo;
            definir('card' + tipo, `${sem}|${G.construir === tipo}`, () => {
                b.classList.toggle('sem-dinheiro', sem);
                b.classList.toggle('selecionado', G.construir === tipo);
            });
        }

        for (const [nome, btn, info] of [['viatura', el.habViatura, el.habViaturaInfo], ['panico', el.habPanico, el.habPanicoInfo]]) {
            const hab = gameData.habilidades[nome];
            const cd = G.cd[nome] || 0;
            const pronta = cd <= 0 && G.estado === 'jogando';
            definir('hab' + nome, `${Math.ceil(cd)}|${pronta}`, () => {
                info.textContent = cd > 0 ? `${Math.ceil(cd)}s` : `Pronta · ${hab.tecla}`;
                btn.classList.toggle('pronta', pronta);
                btn.disabled = !pronta;
            });
            btn.style.setProperty('--cd', (cd / hab.recarga).toFixed(3));
        }

        atualizarPainelOnda();
        desenharSelecao();
    }

    function pulsar(n) { n.classList.remove('pulsar'); void n.offsetWidth; n.classList.add('pulsar'); }

    // ------------------------------------------------------------ toasts
    function toast(msg, tipo = '', dur = 2600) {
        const t = document.createElement('div');
        t.className = 'toast ' + tipo;
        t.textContent = msg;
        el.toasts.appendChild(t);
        while (el.toasts.children.length > 4) el.toasts.firstChild.remove();
        setTimeout(() => { t.classList.add('saindo'); setTimeout(() => t.remove(), 300); }, dur);
    }

    // ------------------------------------------------------------ telas
    const LOGO = `<svg class="logo" viewBox="0 0 40 46"><path d="M20 2 L37 8 V22 C37 33 29 41 20 44 C11 41 3 33 3 22 V8 Z" fill="#1f5bff" stroke="#d4ff3a" stroke-width="2.5"/><path d="M12 23 l6 6 l11 -12" fill="none" stroke="#d4ff3a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

    function abrirOverlay(html) {
        el.overlay.innerHTML = html;
        el.overlay.classList.add('visivel');
    }
    function fecharOverlay() { el.overlay.classList.remove('visivel'); el.overlay.innerHTML = ''; }

    function mostrarMenu() {
        G.estado = 'menu';
        G.construir = null; G.selecionada = null;
        const cardsMapas = Object.entries(gameData.mapas).map(([id, m]) => `
            <button class="mapa-card ${id === mapaEscolhido ? 'selecionado' : ''}" data-mapa="${id}">
                <canvas data-preview="${id}"></canvas>
                <div class="t">${m.nome}<span class="estrelas">${'★'.repeat(m.dificuldade)}${'☆'.repeat(3 - m.dificuldade)}</span></div>
                <div class="d">${m.descricao}</div>
                <div class="r" data-recorde="${id}"></div>
            </button>`).join('');
        abrirOverlay(`<div class="tela">
            ${LOGO}
            <h1 class="nome-jogo">Guard<span>Tower</span></h1>
            <p class="sub">A quadrilha está a caminho do cliente! Instale produtos de segurança ao longo da rua
            e não deixe nenhum invasor chegar ao imóvel em ${gameData.ondas.length} ondas.</p>
            <div class="mapas">${cardsMapas}</div>
            <div class="dificuldades">${Object.entries(gameData.dificuldades).map(([id, d]) =>
                `<button data-dif="${id}" class="${id === G.dificuldade ? 'ativo' : ''}">${d.nome}</button>`).join('')}</div>
            <button class="btn-primario grande" id="btnJogar">Começar ▶</button>
            <details class="como-jogar">
                <summary>Como jogar</summary>
                <ul>
                    <li><b>Instale produtos</b> nos pontos <b>+</b> ao lado da rua. Cada invasor neutralizado rende créditos.</li>
                    <li>A quadrilha sai do <b>covil</b> e escolhe as ruas até o <b>cliente</b>. A <b>Câmera CFTV</b> faz os ladrões desviarem para trechos sem câmera, e quem é filmado recebe mais dano.</li>
                    <li><b>Hackers</b> são invisíveis: só o <b>Alarme Monitorado</b> os revela. O alarme também chama <b>policiais</b>, que saem da <b>delegacia</b> e bloqueiam os invasores.</li>
                    <li>A <b>Guarita de Vigilância</b> atira no invasor mais avançado. A <b>Névoa</b> deixa os invasores lentos.</li>
                    <li><b>Melhore</b> os produtos (até nível 3) e escolha o alvo: primeiro, último, mais forte ou mais perto.</li>
                    <li>Use a <b>Central de Monitoramento</b>: a Viatura Tática (Q) sai da <b>Central de Segurança</b>; o Botão de Pânico (W) paralisa todos os invasores.</li>
                    <li>Chame a próxima onda antes da hora para ganhar <b>créditos extras</b>.</li>
                </ul>
            </details>
        </div>`);
        el.overlay.querySelectorAll('canvas[data-preview]').forEach(cv => {
            const m = montarMapa(cv.dataset.preview);
            const fundo = criarCanvasFundo(m, 0.5);
            cv.width = fundo.width; cv.height = fundo.height;
            const c = cv.getContext('2d');
            c.drawImage(fundo, 0, 0);
            c.save(); c.scale(0.5, 0.5);
            desenharEsconderijo(c, m.L.x * TC + TC / 2, m.L.y * TC + TC / 2, 0);
            desenharCentral(c, m.B.x * TC + TC / 2, m.B.y * TC + TC / 2, 0);
            desenharDelegacia(c, m.P.x * TC + TC / 2, m.P.y * TC + TC / 2, 0, false);
            desenharCliente(c, m.C.x * TC + TC / 2, m.C.y * TC + TC / 2, 0, 1, 0);
            c.restore();
        });
        el.overlay.querySelectorAll('[data-mapa]').forEach(b => b.onclick = () => {
            mapaEscolhido = b.dataset.mapa;
            el.overlay.querySelectorAll('[data-mapa]').forEach(o => o.classList.toggle('selecionado', o === b));
            carregarMapa(mapaEscolhido);
            Som.destravar();
        });
        const atualizarRecordes = () => el.overlay.querySelectorAll('[data-recorde]').forEach(r => {
            const v = recorde(r.dataset.recorde);
            r.textContent = v ? `Recorde (${dificuldadeAtual().nome}): ${v.toLocaleString('pt-BR')} pts` : `Sem recorde no ${dificuldadeAtual().nome}`;
        });
        atualizarRecordes();
        el.overlay.querySelectorAll('[data-dif]').forEach(b => b.onclick = () => {
            G.dificuldade = b.dataset.dif;
            localStorage.setItem('guardTower.dificuldade', G.dificuldade);
            el.overlay.querySelectorAll('[data-dif]').forEach(o => o.classList.toggle('ativo', o === b));
            atualizarRecordes();
        });
        $('btnJogar').onclick = () => { Som.destravar(); novoJogo(mapaEscolhido); };
        if (G.mapaId !== mapaEscolhido) carregarMapa(mapaEscolhido);
        G.torres = []; G.torrePorCelula = {}; G.inimigos = []; G.policiais = []; G.viaturas = [];
        G.projeteis = []; G.raios = []; G.particulas = []; G.textos = []; G.corpos = [];
        G.vida = G.vidaMax = CFG.vidaBase; G.alarmeNivel = 0; G.alarmeAtivo = false; G.shake = 0;
        G.delegaciaAtiva = 0;
        recalcularRotas();
        atualizarSelecao();
    }

    function mostrarPausa() {
        abrirOverlay(`<div class="tela">
            <h1>Pausado</h1>
            <p class="sub">${G.mapa.def.nome} · ${dificuldadeAtual().nome} · Onda ${G.onda} de ${gameData.ondas.length} · ${G.abates} invasores neutralizados</p>
            <div class="botoes-tela">
                <button class="btn-primario grande" id="btnContinuar">Continuar ▶</button>
                <button class="btn-sec" id="btnReiniciar">Reiniciar</button>
                <button class="btn-sec" id="btnSair">Menu principal</button>
            </div>
        </div>`);
        $('btnContinuar').onclick = alternarPausa;
        $('btnReiniciar').onclick = () => novoJogo(G.mapaId);
        $('btnSair').onclick = mostrarMenu;
    }

    function mostrarFim(vitoria, novoRecorde) {
        abrirOverlay(`<div class="tela ${vitoria ? 'vitoria' : 'derrota'}">
            ${LOGO}
            <h1>${vitoria ? 'Cliente protegido!' : 'O cliente foi invadido'}</h1>
            <p class="sub" style="margin-bottom:0">${G.mapa.def.nome} · ${dificuldadeAtual().nome}</p>
            <p class="sub">${vitoria
                ? `A quadrilha foi contida em todas as ${gameData.ondas.length} ondas. Excelente trabalho de monitoramento!`
                : `A quadrilha rompeu a segurança na onda ${G.onda}. Reforce os produtos e tente de novo.`}</p>
            <div class="resumo">
                <div><b>${G.onda}</b><span>Onda</span></div>
                <div><b>${G.abates}</b><span>Neutralizados</span></div>
                <div><b>${Math.ceil(G.vida)}%</b><span>Integridade</span></div>
                <div><b>${G.pontos.toLocaleString('pt-BR')}</b><span>Pontos</span></div>
            </div>
            ${novoRecorde ? '<div class="selo-recorde">★ Novo recorde!</div><br><br>' : ''}
            <div class="botoes-tela">
                <button class="btn-primario grande" id="btnDeNovo">Jogar novamente</button>
                <button class="btn-sec" id="btnSair">Menu principal</button>
            </div>
        </div>`);
        $('btnDeNovo').onclick = () => novoJogo(G.mapaId);
        $('btnSair').onclick = mostrarMenu;
    }

    function aoIniciarPartida() {
        fecharOverlay();
        previewOndaIdx = -1;
        for (const k in cache) delete cache[k];
        atualizarSelecao();
        toast('Instale os produtos e clique em "Iniciar 1ª onda"', 'dica', 4000);
    }

    // ------------------------------------------------------------ controles
    function alternarVelocidade() { G.velocidade = G.velocidade >= 3 ? 1 : G.velocidade + 1; }
    function alternarSom() {
        G.som = !G.som;
        localStorage.setItem('guardTower.som', G.som ? '1' : '0');
        if (G.som) Som.destravar();
    }
    function proximoModo() {
        const t = G.selecionada;
        if (!t || !gameData.torres[t.tipo].ataque) return;
        const i = MODOS.findIndex(m => m[0] === t.modo);
        t.modo = MODOS[(i + 1) % MODOS.length][0];
        toast('Alvo: ' + MODOS[(i + 1) % MODOS.length][1]);
        atualizarSelecao();
    }

    function ligarControles() {
        el.btnPausa.onclick = alternarPausa;
        el.btnVelocidade.onclick = alternarVelocidade;
        el.btnSom.onclick = alternarSom;
        el.btnMenu.onclick = () => { if (G.estado === 'jogando') alternarPausa(); else if (G.estado !== 'pausado') mostrarMenu(); };
        el.btnOnda.onclick = () => { Som.destravar(); chamarOnda(); };
        el.habViatura.onclick = () => usarHabilidade('viatura');
        el.habPanico.onclick = () => usarHabilidade('panico');
        el.habViatura.title = gameData.habilidades.viatura.descricao;
        el.habPanico.title = gameData.habilidades.panico.descricao;

        const porTecla = {};
        for (const [tipo, def] of Object.entries(gameData.torres)) porTecla[def.tecla] = tipo;

        window.addEventListener('keydown', (ev) => {
            if (ev.target.tagName === 'INPUT' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
            const k = ev.key.toLowerCase();
            if (k === ' ') { ev.preventDefault(); alternarPausa(); return; }
            if (k === 'escape') {
                if (G.construir || G.selecionada) { G.construir = null; G.selecionada = null; atualizarSelecao(); }
                else alternarPausa();
                return;
            }
            if (k === 'm') { alternarSom(); return; }
            if (G.estado !== 'jogando') return;
            if (porTecla[ev.key]) selecionarConstrucao(porTecla[ev.key]);
            else if (k === 'f') alternarVelocidade();
            else if (k === 'n') chamarOnda();
            else if (k === 'q') usarHabilidade('viatura');
            else if (k === 'w') usarHabilidade('panico');
            else if (k === 'u' && G.selecionada) { melhorar(G.selecionada); atualizarSelecao(); }
            else if ((k === 'v' || k === 'delete') && G.selecionada) { vender(G.selecionada); atualizarSelecao(); }
            else if (k === 't') proximoModo();
        });

        window.addEventListener('blur', () => { if (G.estado === 'jogando') alternarPausa(); });
    }

    function iniciar() {
        criarLoja();
        ligarControles();
        mostrarMenu();
    }

    return { iniciar, quadro, toast, atualizarSelecao, aoIniciarPartida, mostrarPausa, mostrarFim, mostrarMenu, fecharOverlay };
})();
