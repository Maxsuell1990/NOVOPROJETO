// ============================================================
// Bot WhatsApp + SheetDB (com cooldown após conclusão de fluxo)
// ============================================================

const sheetdb = require("sheetdb-node");
const { Client, LocalAuth } = require('whatsapp-web.js');

// Instancia o cliente do SheetDB
const clientSheet = sheetdb({ address: "wbeuhyhyo09cw" });

// Instancia o cliente do WhatsApp
const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        headless: false,
        args: [
            '--lang=pt-BR',
            '--disable-setuid-sandbox',
            '--no-sandbox',
            '--disable-dev-shm-usage'
        ],
        defaultViewport: null
    }
});

// ============================================================
// Tempo de espera após concluir o fluxo (em minutos)
// ============================================================
const DELAY_MENSAGEM_MIN = 2; // ajuste: exemplo 1 = 1 minuto, 5 = 5 minutos
const DELAY_MENSAGEM_MS = DELAY_MENSAGEM_MIN * 60 * 1000;

// Armazena os passos de cada usuário
const userSteps = {};

// Armazena usuários em cooldown (tempo de bloqueio após finalizar fluxo)
const userCooldown = {};

// Mapeamento das opções de serviço
const opcoesServico = {
    '1': 'Troca de tela',
    '2': 'Acessórios',
    '3': 'Não está carregando',
    '4': 'Manutenção Geral',
    '5': 'Outros'
};

// Mensagem inicial de apresentação
const mensagemApresentacao = `Olá, tudo bem? Bem-vindo à MxTech! Como posso te ajudar?😎

1️⃣ - Solicitar um orçamento.  
2️⃣ - Falar com o atendente.`;

// Menu de serviços
const menuInicial = `📱 A McTech fica feliz em te atender. 
Qual o tipo de atendimento você precisa?

1️⃣ - Troca de tela
2️⃣ - Acessórios
3️⃣ - Não está carregando
4️⃣ - Manutenção Geral
5️⃣ - Outros

*Responda com o número da opção. 😎*`;

// Função de log
function log(user, msg) {
    console.log(`[${new Date().toISOString()}] [${user}] ${msg}`);
}

// Inicializa o cliente do WhatsApp
(async () => {
    client.initialize();
})();

// ============================================================
// Funções de fluxo
// ============================================================

// Envia mensagem inicial
async function enviarMensagemComandoInicial(msg, user) {
    userSteps[user] = { step: 0, data: { whatsapp: user } };
    log(user, 'Iniciando fluxo');
    await client.sendMessage(msg.from, mensagemApresentacao);
}

// Passo 0: escolher tipo de atendimento
async function tratarOpcaoAtendimento(msg, user, texto) {
    if (texto === '1') {
        userSteps[user].step++;
        log(user, 'Usuário escolheu solicitar atendimento');

        await client.sendMessage(msg.from, 'Ótimo! Vou te encaminhar para o menu de atendimento. Um momento... ⏳');

        await new Promise(resolve => setTimeout(resolve, 4000));

        await client.sendMessage(msg.from, menuInicial);

    } else if (texto === '2') {
        log(user, 'Usuário quer falar com o atendente');
        await client.sendMessage(msg.from, '👤 Ok! Encaminharei você para um atendente em breve.');

        // Ativa cooldown após escolher atendente
        userCooldown[user] = Date.now() + DELAY_MENSAGEM_MS;
        log(user, `Usuário entrou em cooldown por ${DELAY_MENSAGEM_MIN} minuto(s)`);

        delete userSteps[user];

    } else {
        log(user, `Entrada inválida no passo 0: ${texto}`);
        await client.sendMessage(
            msg.from,
            '❌ Opção inválida. Por favor, responda com 1 ou 2:\n\n' + mensagemApresentacao
        );
    }
}

// Passo 1: escolher serviço
async function tratarOpcaoServico(msg, user, texto) {
    const servico = opcoesServico[texto];
    if (!servico) {
        await client.sendMessage(msg.from, '❌ Opção inválida. Por favor, escolha um número de 1 a 5.');
        return;
    }

    userSteps[user].data.servico = servico;
    userSteps[user].step++;
    log(user, `Selecionou serviço: ${servico}`);

    if (texto === '2') {
        await client.sendMessage(msg.from, '🤔 Qual seria o acessório?');
    } else if (texto === '5') {
        await client.sendMessage(msg.from, '🤔 Para qual serviço seria?');
    } else {
        await client.sendMessage(msg.from, '📱 Qual é o modelo do aparelho?');
    }
}

// Passo 2: coletar modelo do aparelho
async function tratarModeloAparelho(msg, user, texto) {
    const modeloFormatado = texto.charAt(0).toUpperCase() + texto.slice(1);
    userSteps[user].data.modelo = modeloFormatado;
    userSteps[user].step++;
    log(user, `Modelo informado: ${modeloFormatado}`);
    await client.sendMessage(msg.from, '✅ Tudo certo. Qual é o seu nome, por favor?');
}

// Passo 3: coletar nome e salvar no SheetDB
async function tratarNomeUsuario(msg, user, texto) {
    if (texto.length < 2) {
        await client.sendMessage(msg.from, '⚠️ Por favor, informe um nome válido.');
        return;
    }

    const nomeFormatado = texto.charAt(0).toUpperCase() + texto.slice(1);
    const modeloFormatado = userSteps[user].data.modelo;
    const numeroFormatado = user.startsWith('55') ? user.slice(2) : user;

    const data = {
        ...userSteps[user].data,
        nome: nomeFormatado,
        modelo: modeloFormatado,
        whatsapp: numeroFormatado
    };

    try {
        await clientSheet.create(data);
        log(user, `Dados salvos: ${data.nome}`);
        await client.sendMessage(msg.from, `🙏 Obrigado, *${data.nome}*! Já estou preparando seu atendimento.`);

        // Ativa cooldown após concluir fluxo
        userCooldown[user] = Date.now() + DELAY_MENSAGEM_MS;
        log(user, `Usuário entrou em cooldown por ${DELAY_MENSAGEM_MIN} minuto(s)`);

    } catch (error) {
        console.error('Erro ao salvar no SheetDB:', error);
        await client.sendMessage(msg.from, '🚫 Erro ao salvar os dados. Tente novamente mais tarde.');
    }

    delete userSteps[user];
}

// ============================================================
// Listener principal de mensagens
// ============================================================
client.on('message', async (msg) => {
    if (msg.from.endsWith('@g.us')) return;

    const user = msg.from.replace(/\D/g, '');
    const texto = msg.body.trim().toLowerCase();

    // Verifica se o usuário está em cooldown
    if (userCooldown[user] && Date.now() < userCooldown[user]) {
        log(user, `Mensagem ignorada - usuário em cooldown`);
        return;
    }

    // Se o cooldown expirou, remove
    if (userCooldown[user] && Date.now() >= userCooldown[user]) {
        delete userCooldown[user];
        log(user, `Cooldown expirado, fluxo liberado novamente`);
    }

    // Comando manual de reinício
    if (texto === '!reiniciar') {
        delete userSteps[user];
        await client.sendMessage(msg.from, '🔄 Fluxo reiniciado. Digite qualquer mensagem para começar novamente.');
        log(user, 'Fluxo reiniciado manualmente');
        return;
    }

    // Se não tem fluxo em andamento, inicia
    if (!userSteps[user]) {
        await enviarMensagemComandoInicial(msg, user);
        return;
    }

    // Executa o passo do fluxo
    const passoAtual = userSteps[user].step;
    switch (passoAtual) {
        case 0:
            await tratarOpcaoAtendimento(msg, user, texto);
            break;
        case 1:
            await tratarOpcaoServico(msg, user, texto);
            break;
        case 2:
            await tratarModeloAparelho(msg, user, texto);
            break;
        case 3:
            await tratarNomeUsuario(msg, user, texto);
            break;
        default:
            await client.sendMessage(msg.from, '❌ Algo deu errado. Digite *!reiniciar* para começar novamente.');
            log(user, 'Passo inválido detectado');
            break;
    }
});
