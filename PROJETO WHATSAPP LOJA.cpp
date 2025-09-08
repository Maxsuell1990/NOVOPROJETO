const sheetdb = require("sheetdb-node");
const { Client, LocalAuth } = require('./index');

const clientSheet = sheetdb({ address: "wbeuhyhyo09cw" });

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

const DELAY_MENSAGEM_MS = 3600000; // 1 hora
const userSteps = {};

const opcoesServico = {
    '1': 'Troca de tela',
    '2': 'Acessórios',
    '3': 'Não está carregando',
    '4': 'Manutenção Geral',
    '5': 'Outros'
};

const mensagemApresentacao = `Olá, tudo bem? Bem-vindo à MxTech! Como posso te ajudar?😎

1️⃣ - Solicitar um orçamento.  
2️⃣ - Falar com o atendente.`;

const menuInicial = `📱 A McTech fica feliz em te atender. 
Qual o tipo de atendimento você precisa?

1️⃣ - Troca de tela
2️⃣ - Acessórios
3️⃣ - Não está carregando
4️⃣ - Manutenção Geral
5️⃣ - Outros

*Responda com o número da opção. 😎*`;

function log(user, msg) {
    console.log(`[${new Date().toISOString()}] [${user}] ${msg}`);
}

(async () => {
    client.initialize();
})();

async function enviarMensagemComandoInicial(msg, user) {
    userSteps[user] = { step: 0, data: { whatsapp: user } };
    log(user, 'Iniciando fluxo');
    await client.sendMessage(msg.from, mensagemApresentacao);
}

async function tratarOpcaoAtendimento(msg, user, texto) {
    if (texto === '1') {
        userSteps[user].step++;
        log(user, 'Usuário escolheu solicitar atendimento');
        await client.sendMessage(msg.from, 'Ótimo! Vou te encaminhar para o menu de atendimento. Um momento... ⏳');

        // Delay de 4 segundos
        await new Promise(resolve => setTimeout(resolve, 4000));

        await client.sendMessage(msg.from, menuInicial);
    } else if (texto === '2') {
        log(user, 'Usuário quer falar com o atendente');
        await client.sendMessage(msg.from, '👤 Ok! Encaminharei você para um atendente em breve.');
        delete userSteps[user];
    } else {
        log(user, `Entrada inválida no passo 0: ${texto}`);
        await client.sendMessage(msg.from, '❌ Opção inválida. Por favor, responda com 1 ou 2:\n\n' + mensagemApresentacao);
    }
}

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

async function tratarModeloAparelho(msg, user, texto) {
    const modeloFormatado = texto.charAt(0).toUpperCase() + texto.slice(1);
    userSteps[user].data.modelo = modeloFormatado;
    userSteps[user].step++;
    log(user, `Modelo informado: ${modeloFormatado}`);
    await client.sendMessage(msg.from, '✅ Tudo certo. Qual é o seu nome, por favor?');
}

async function tratarNomeUsuario(msg, user, texto) {
    if (texto.length < 2) {
        await client.sendMessage(msg.from, '⚠️ Por favor, informe um nome válido.');
        return;
    }

    const nomeFormatado = texto.charAt(0).toUpperCase() + texto.slice(1);
    const modeloFormatado = userSteps[user].data.modelo;
    
    // Remover código do país "55" se presente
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
    } catch (error) {
        console.error('Erro ao salvar no SheetDB:', error);
        await client.sendMessage(msg.from, '🚫 Erro ao salvar os dados. Tente novamente mais tarde.');
    }

    delete userSteps[user];
}

client.on('message', async (msg) => {
    if (msg.from.endsWith('@g.us')) return;

    const user = msg.from.replace(/\D/g, '');
    const texto = msg.body.trim().toLowerCase();

    if (texto === '!reiniciar') {
        delete userSteps[user];
        await client.sendMessage(msg.from, '🔄 Fluxo reiniciado. Digite qualquer mensagem para começar novamente.');
        log(user, 'Fluxo reiniciado manualmente');
        return;
    }

    if (!userSteps[user]) {
        await enviarMensagemComandoInicial(msg, user);
        return;
    }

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
