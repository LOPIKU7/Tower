// ============================================================================
//  GuardTower — Dados do jogo
//  Tudo o que é "balanceamento" fica aqui: produtos (torres), invasores,
//  ondas, habilidades e mapas. A engine só lê estes dados.
// ============================================================================
const gameData = {

    config: {
        tamanhoCelula: 48,       // px por célula do grid (resolução interna)
        dinheiroInicial: 250,
        vidaBase: 100,           // integridade do cliente
        tempoEntreOndas: 20,     // s de contagem até a próxima onda (após a 1ª)
        reembolsoVenda: 0.7,     // % devolvida ao vender um produto
        escalaVidaPorOnda: 0.20, // +20% de vida dos invasores a cada onda
        bonusOnda: (n) => 20 + n * 4,       // créditos ao limpar a onda n
        bonusChamadaAntecipada: 2,          // créditos por segundo antecipado
        maxGuardasPorAlarme: 2,
    },

    // Dificuldades: multiplicam a vida dos invasores e os créditos iniciais
    dificuldades: {
        facil:   { nome: "Recruta",   vida: 0.75, dinheiro: 1.2 },
        normal:  { nome: "Vigilante", vida: 1.0,  dinheiro: 1.0 },
        dificil: { nome: "Elite",     vida: 1.3,  dinheiro: 0.9 },
    },

    // ------------------------------------------------------------------------
    //  PRODUTOS DE SEGURANÇA (torres). Cada nível tem seu custo e atributos.
    //  alcance em células; cadencia em disparos/segundo.
    // ------------------------------------------------------------------------
    torres: {
        cftv: {
            nome: "Câmera CFTV",
            tecla: "1",
            cor: "#4fc3f7",
            descricao: "Monitora a via: revela invasores camuflados e marca alvos, que passam a receber mais dano de todos os produtos.",
            niveis: [
                { custo: 50, alcance: 3.0, marca: 0.15 },
                { custo: 60, alcance: 3.6, marca: 0.25 },
                { custo: 90, alcance: 4.2, marca: 0.35 },
            ],
        },
        vigilante: {
            nome: "Posto de Vigilância",
            tecla: "2",
            cor: "#2f6bff",
            ataque: true,
            descricao: "Vigilante armado em guarita. Dispara contra o invasor mais avançado. Bom custo-benefício.",
            niveis: [
                { custo: 70,  alcance: 2.6, dano: 14, cadencia: 1.4 },
                { custo: 80,  alcance: 2.9, dano: 24, cadencia: 1.6 },
                { custo: 130, alcance: 3.2, dano: 40, cadencia: 1.9 },
            ],
        },
        cerca: {
            nome: "Cerca Elétrica",
            tecla: "3",
            cor: "#ffd54a",
            ataque: true,
            veCamuflado: true,
            descricao: "Descarga em cadeia que atinge vários invasores de uma vez e os atordoa. Atinge camuflados.",
            niveis: [
                { custo: 90,  alcance: 1.9, dano: 16, cadencia: 0.8, alvos: 3, atordoa: 0.35 },
                { custo: 100, alcance: 2.1, dano: 26, cadencia: 0.9, alvos: 4, atordoa: 0.45 },
                { custo: 150, alcance: 2.3, dano: 40, cadencia: 1.0, alvos: 5, atordoa: 0.6 },
            ],
        },
        nevoa: {
            nome: "Gerador de Névoa",
            tecla: "4",
            cor: "#b8c7d9",
            descricao: "Libera névoa de segurança que desorienta os invasores e reduz a velocidade deles na área.",
            niveis: [
                { custo: 80,  alcance: 2.0, lentidao: 0.35 },
                { custo: 80,  alcance: 2.3, lentidao: 0.45 },
                { custo: 120, alcance: 2.6, lentidao: 0.55 },
            ],
        },
        alarme: {
            nome: "Alarme Monitorado",
            tecla: "5",
            cor: "#ff5252",
            descricao: "Ao detectar intrusos, a central despacha um Guarda que bloqueia a rua e enfrenta os invasores.",
            niveis: [
                { custo: 100, alcance: 3.0, intervalo: 7.0, guardaVida: 130, guardaDano: 12 },
                { custo: 110, alcance: 3.3, intervalo: 5.5, guardaVida: 190, guardaDano: 18 },
                { custo: 160, alcance: 3.6, intervalo: 4.0, guardaVida: 270, guardaDano: 26 },
            ],
        },
        drone: {
            nome: "Drone de Patrulha",
            tecla: "6",
            cor: "#d4ff3a",
            ataque: true,
            descricao: "Patrulha aérea de longo alcance e tiro rápido. No nível 3 ganha câmera térmica e enxerga camuflados.",
            niveis: [
                { custo: 170, alcance: 4.0, dano: 9,  cadencia: 3.0 },
                { custo: 150, alcance: 4.5, dano: 15, cadencia: 3.5 },
                { custo: 220, alcance: 5.0, dano: 22, cadencia: 4.0, veCamuflado: true },
            ],
        },
    },

    // ------------------------------------------------------------------------
    //  INVASORES. velocidade em células/s. danoBase = dano ao chegar no
    //  cliente. danoCorpo = dano por golpe contra guardas.
    // ------------------------------------------------------------------------
    inimigos: {
        ladrao: {
            nome: "Ladrão", descricao: "Invasor comum.",
            vida: 60, velocidade: 1.1, armadura: 0, recompensa: 7,
            danoBase: 4, danoCorpo: 8, escala: 1, tinta: null,
        },
        motoqueiro: {
            nome: "Motoqueiro", descricao: "Muito rápido, pouca vida.",
            vida: 45, velocidade: 2.3, armadura: 0, recompensa: 9,
            danoBase: 4, danoCorpo: 6, escala: 0.85, tinta: "#7a2cff", moto: true,
        },
        arrombador: {
            nome: "Arrombador", descricao: "Lento e blindado (armadura reduz o dano recebido).",
            vida: 240, velocidade: 0.65, armadura: 4, recompensa: 18,
            danoBase: 10, danoCorpo: 16, escala: 1.3, tinta: "#3b3f46",
        },
        hacker: {
            nome: "Hacker", descricao: "Camuflado: só é visto por CFTV, Cerca Elétrica ou Drone nível 3.",
            vida: 80, velocidade: 1.3, armadura: 0, recompensa: 14,
            danoBase: 6, danoCorpo: 6, escala: 0.95, tinta: "#00c853", camuflado: true,
        },
        chefe: {
            nome: "Chefe da Quadrilha", descricao: "Chefe blindado com muita vida.",
            vida: 1600, velocidade: 0.5, armadura: 6, recompensa: 150,
            danoBase: 35, danoCorpo: 40, escala: 1.7, tinta: "#b8860b", chefe: true,
        },
    },

    // ------------------------------------------------------------------------
    //  ONDAS — grupos em sequência: { tipo, qtd, intervalo (s), espera (s antes do grupo) }
    // ------------------------------------------------------------------------
    ondas: [
        [ { tipo: "ladrao", qtd: 8, intervalo: 1.1 } ],
        [ { tipo: "ladrao", qtd: 12, intervalo: 0.9 } ],
        [ { tipo: "ladrao", qtd: 8, intervalo: 0.9 }, { tipo: "motoqueiro", qtd: 5, intervalo: 0.7, espera: 2 } ],
        [ { tipo: "motoqueiro", qtd: 10, intervalo: 0.6 }, { tipo: "ladrao", qtd: 8, intervalo: 0.7, espera: 1 } ],
        [ { tipo: "arrombador", qtd: 3, intervalo: 2.5 }, { tipo: "ladrao", qtd: 10, intervalo: 0.6, espera: 1 } ],
        [ { tipo: "hacker", qtd: 6, intervalo: 1.2 }, { tipo: "ladrao", qtd: 10, intervalo: 0.6, espera: 1 } ],
        [ { tipo: "motoqueiro", qtd: 15, intervalo: 0.45 }, { tipo: "arrombador", qtd: 4, intervalo: 2, espera: 1 } ],
        [ { tipo: "ladrao", qtd: 20, intervalo: 0.4 }, { tipo: "hacker", qtd: 6, intervalo: 0.9, espera: 1 } ],
        [ { tipo: "arrombador", qtd: 8, intervalo: 1.4 }, { tipo: "motoqueiro", qtd: 10, intervalo: 0.5, espera: 1 } ],
        [ { tipo: "chefe", qtd: 1, intervalo: 1 }, { tipo: "ladrao", qtd: 15, intervalo: 0.6, espera: 2 } ],
        [ { tipo: "hacker", qtd: 12, intervalo: 0.7 }, { tipo: "motoqueiro", qtd: 12, intervalo: 0.4, espera: 1 } ],
        [ { tipo: "arrombador", qtd: 12, intervalo: 1.0 }, { tipo: "ladrao", qtd: 20, intervalo: 0.35, espera: 1 } ],
        [ { tipo: "motoqueiro", qtd: 25, intervalo: 0.3 }, { tipo: "hacker", qtd: 10, intervalo: 0.6, espera: 1 } ],
        [ { tipo: "arrombador", qtd: 10, intervalo: 0.9 }, { tipo: "hacker", qtd: 10, intervalo: 0.6 }, { tipo: "motoqueiro", qtd: 15, intervalo: 0.35 } ],
        [ { tipo: "chefe", qtd: 2, intervalo: 6 }, { tipo: "arrombador", qtd: 8, intervalo: 1.0, espera: 1 } ],
        [ { tipo: "ladrao", qtd: 40, intervalo: 0.25 }, { tipo: "hacker", qtd: 15, intervalo: 0.5, espera: 1 } ],
        [ { tipo: "arrombador", qtd: 20, intervalo: 0.7 }, { tipo: "motoqueiro", qtd: 20, intervalo: 0.3, espera: 1 } ],
        [ { tipo: "hacker", qtd: 25, intervalo: 0.4 }, { tipo: "arrombador", qtd: 15, intervalo: 0.7, espera: 1 } ],
        [ { tipo: "chefe", qtd: 2, intervalo: 5 }, { tipo: "motoqueiro", qtd: 30, intervalo: 0.25 }, { tipo: "arrombador", qtd: 15, intervalo: 0.6 } ],
        [ { tipo: "chefe", qtd: 4, intervalo: 4 }, { tipo: "hacker", qtd: 20, intervalo: 0.4 }, { tipo: "arrombador", qtd: 20, intervalo: 0.5 } ],
    ],

    // ------------------------------------------------------------------------
    //  HABILIDADES da Central de Monitoramento
    // ------------------------------------------------------------------------
    habilidades: {
        viatura: {
            nome: "Viatura Tática", tecla: "Q", recarga: 45,
            dano: 150, danoPorOnda: 20, velocidade: 6,
            descricao: "Pronto atendimento: uma viatura percorre a rua atropelando todos os invasores no caminho.",
        },
        panico: {
            nome: "Botão de Pânico", tecla: "W", recarga: 60, duracao: 3,
            descricao: "Aciona a central: todos os invasores ficam paralisados por alguns segundos.",
        },
    },

    // ------------------------------------------------------------------------
    //  MAPAS — uma string por linha (todas do mesmo tamanho)
    //   L = esconderijo dos ladrões (início)   C = cliente protegido (fim)
    //   # = rua      + = ponto de instalação   . = grama
    //   T = árvore   H = casa vizinha
    // ------------------------------------------------------------------------
    mapas: {
        bairro: {
            nome: "Bairro Residencial",
            descricao: "Caminho longo com muitas curvas. Ideal para começar.",
            dificuldade: 1,
            multVida: 1.0,
            grid: [
                "TT.H...T..T..H.T..TT",
                "L#####..T...H....T.T",
                ".+.+.#+....+..+.H...",
                "T...+#..+.######+.T.",
                ".T...#+..+#+..+#...H",
                "..H.+#....#.T..#+.T.",
                ".....######...+#....",
                "T.....+.+..T.H.#+..T",
                ".T.H..........+#....",
                "..T............####C",
                "....T....H......+.+.",
                "TT.....T....T....TTT",
            ],
        },
        centro: {
            nome: "Centro Comercial",
            descricao: "Rua em zigue-zague e menos pontos de instalação.",
            dificuldade: 2,
            multVida: 1.5,   // rua em zigue-zague favorece o jogador: invasores mais resistentes
            grid: [
                "TT..H..T..L..T..H.TT",
                ".....T...+#+...T....",
                "..#########+.....H..",
                "T+#+..+..+....T.....",
                "..#..H.+..+...+..+.T",
                "T.################..",
                "...H.+...+...+..+#+.",
                ".T.....T...+.H+..#.T",
                "....T.....########..",
                "..H......+#+.+..T...",
                ".T...T....#+...T..H.",
                "TT...T....C.....T.TT",
            ],
        },
    },
};
