# BAE · Biblioteca Adventista da Esperança

Sistema web da biblioteca da IASD Cidade da Esperança: catálogo online, pedidos de empréstimo pelos leitores, atendimento no balcão com leitor de código de barras, prateleiras virtuais, multas e etiquetas.

> **Versão beta.** Roda com banco de dados local (Firebase Emulator). Quando o beta for aprovado, o mesmo código passa a usar o Firebase de verdade, só trocando a configuração (veja "Ir para produção").

## Como funciona

| Quem | O que faz |
|---|---|
| **Leitor** | Cria conta com o **telefone** (e-mail opcional) e entra com telefone + senha, consulta o catálogo (vê em qual prateleira está o livro), pede empréstimo, acompanha prazos, renovações e multas em "Meus livros". |
| **Bibliotecário** | Aprova pedidos e separa o exemplar, entrega e recebe livros lendo o código de barras, cadastra livros e exemplares, organiza prateleiras, imprime etiquetas, recebe multas e avisa leitores pelo WhatsApp. |
| **Administrador** | Tudo do bibliotecário, mais as configurações (prazo, multa, limite de livros, categorias) e a definição de quem é bibliotecário. |

**Promover um leitor a bibliotecário ou administrador:** em *Leitores*, abra o cadastro e escolha o **Perfil** (somente administradores).
- Se a pessoa já tem conta no site, o novo perfil vale na hora.
- Se o cadastro veio da planilha ou do balcão (sem conta), o perfil fica **reservado**. A pessoa cria a conta no site e o admin clica em **Vincular conta do site**. O sistema une os dois cadastros, transfere o histórico de empréstimos e aplica o perfil. Dá pra fazer o inverso pela página da conta: **Unir com cadastro de balcão**.

**Excluir um cadastro:** na ficha do leitor, o administrador usa **Excluir cadastro**. Isso apaga o cadastro **e a conta de login** do site (o telefone fica livre para um novo cadastro), o registro no ranking, os PDFs baixados e a lista de desejos. O histórico de empréstimos continua, com o nome da pessoa. A exclusão é recusada se houver pedido ou empréstimo em andamento ou multa pendente. **Não apague cadastros direto no banco**: a conta de login fica e a pessoa não consegue se cadastrar de novo. Se isso acontecer, use *Configurações → Liberar telefone para novo cadastro*, ou peça para a pessoa entrar com a senha antiga: o site pede para ela completar o cadastro.

**Ciclo do empréstimo:** pedido pelo site → *aguardando aprovação* → bibliotecário aprova e reserva um exemplar → *pronto para retirada* → entregue no balcão → *emprestado* → devolvido (a multa é calculada sozinha: R$ 0,25 por dia de atraso, configurável). O balcão também pode emprestar direto, sem pedido prévio.

**Bloqueio de empréstimos:** quem tem livro em atraso, multa não paga (de qualquer valor) ou cadastro marcado como *Bloqueado* não consegue pedir livro pelo site, e a equipe não consegue aprovar o pedido, entregar a reserva nem emprestar no balcão. O bloqueio por atraso ou multa é automático e sai sozinho assim que o livro é devolvido e a multa é recebida ou isentada. O limite de livros por leitor fica em **Configurações → Máx. livros por leitor** e vale no site, na aprovação e no balcão (reservas separadas contam).

**Lista de desejos:** quem está logado toca no coração de um livro, no catálogo ou na página do livro, para guardá-lo e pedir depois. A lista abre pelo coração no topo do site. Funciona mesmo para quem está no limite de livros ou com pendência, não reserva o exemplar e não conta no limite. Só a própria pessoa vê a sua lista.

**Renovação de livro atrasado:** é permitida dentro do limite de renovações (padrão: uma). Como o novo prazo zera a multa, o sistema avisa o bibliotecário, que combina com o leitor e escolhe **Multa paga, renovar** ou **Perdoar multa e renovar**. A decisão fica registrada no empréstimo.

**Horário de atendimento e prazos:** a biblioteca abre no sábado (16h–18h) e no domingo (17h30–18h e 19h–19h30, antes e depois do culto). Os prazos sempre caem num dia de atendimento: um pedido aprovado de segunda a sexta (ou no sábado antes de abrir) fica separado até o domingo desse fim de semana; aprovado durante ou depois do atendimento, até o domingo seguinte. A devolução vence no fim do fim de semana em que caem os 14 dias. Os horários são editados em **Configurações → Horário de atendimento**.

**Capas e sinopses:** a equipe usa os botões **Buscar capa** e **Buscar sinopse no Google** no cadastro do livro (só aceitam resultado com título e autor que conferem). Em *Configurações → Capas* e *Configurações → Sinopses*, o administrador preenche de uma vez, com barra de progresso, a capa e a sinopse dos livros que ainda não têm. Quando o livro tem ISBN, a busca usa o ISBN primeiro. As capas em lote vêm primeiro do Open Library (grátis) e só vão ao Google quando não acham lá, para poupar a cota diária de 1.000 consultas. Em *Configurações → Capas e sinopses por arquivo*, dá para baixar a lista dos livros sem capa (`.txt`, com ID, título, autor e ISBN, já com as instruções) para pedir a uma IA como o Gemini, e depois colar a resposta em JSON: o sistema testa cada link de capa e só grava as imagens que abrem; as sinopses só entram nos livros que ainda não têm. No catálogo, os livros com capa aparecem primeiro.

**Cadastros duplicados:** o telefone é o login, então não dá para criar duas contas no site com o mesmo número. Celular com ou sem o 9 da frente, com ou sem +55, conta como o mesmo número, no cadastro e no login. Quando alguém que já tinha ficha no balcão (ou veio da planilha) cria conta no site, o sistema avisa a equipe sobre um "possível duplicado" (mesmo telefone, e-mail ou nome parecido): no Painel, no contador do menu Leitores, na aba **Leitores → Possíveis duplicados**, na ficha do leitor e no Atendimento ao escolher a pessoa. Em **Juntar fichas**, o histórico, os empréstimos e as multas do balcão passam para a conta do site. Se não for a mesma pessoa, use **Não é a mesma pessoa** e o aviso some. A junção é sempre feita pela equipe; só um administrador junta fichas que tenham um perfil de equipe reservado.

**Cadastro rápido pelo celular:** em *Cadastro rápido* (menu da equipe ou botão no Acervo), a câmera lê o código de barras da contracapa (ISBN) e o livro vem preenchido: título, autor, editora, ano, páginas, capa e, às vezes, sinopse. Os dados vêm do Open Library (grátis); o Google só é consultado (1 consulta) quando lá não há o livro ou a capa. Se o livro já está no acervo, pelo ISBN ou pelo nome, a tela oferece adicionar exemplar e avisa se ele tem exemplares sem código. Depois de salvar, a câmera abre de novo para o próximo livro, e a categoria e a prateleira ficam lembradas. No cadastro normal, o botão de lupa ao lado do ISBN faz o mesmo preenchimento.

**Importar do Biblivre:** em *Configurações → Importar do Biblivre*, o administrador carrega o arquivo `biblivre-acervo.json`, gerado do backup do sistema antigo (Biblivre 3, 2013), que fica fora do repositório. Só entram livros; leitores e empréstimos ficam de fora. O sistema compara o arquivo com o acervo atual. Os livros que já existem só têm os campos vazios completados (autor, subtítulo, editora, ano, ISBN, edição, páginas e categoria). Os livros parecidos aparecem para a equipe confirmar se são o mesmo. Os que faltam são cadastrados. Os exemplares entram **sem código**, como pendência. Importar o mesmo arquivo de novo não duplica nada.

**Foto do perfil:** em *Meu perfil*, o leitor escolhe um avatar gerado pelo [DiceBear](https://www.dicebear.com) (API gratuita, sem chave). Há vários estilos e o botão **Ver outros** mostra opções novas. No perfil fica gravado só o estilo e um código (ex.: `lorelei:Kq3xPz7a`); a imagem vem da API do DiceBear. Cada cadastro novo (pelo site ou no balcão) já ganha uma foto aleatória. Para os cadastros antigos, use *Configurações → Fotos de perfil → Dar foto a quem não tem*.

**Ranking de leitores:** a página *Ranking* (só para quem está logado) é um ranking único (não zera na virada do ano) de quem mais leu: somam os livros da biblioteca devolvidos e os livros em PDF diferentes baixados pelo site (baixar o mesmo de novo não conta). Cada pessoa aparece com o primeiro nome, a inicial do sobrenome e a foto. Tudo conta sozinho; em "Meus livros", "Tirar da lista" só esconde o PDF. Quem não quer aparecer desliga em *Meu perfil*. Em *Configurações → Ranking de leitores → Recalcular ranking*, o administrador refaz a contagem com todos os empréstimos devolvidos, incluindo os importados e as fichas juntadas.

**Livros em PDF:** a página *Livros em PDF* (aberta a todos) busca livros em PDF de acesso livre no Internet Archive (archive.org), que é grátis, sem chave e sem cota. Por padrão, ela mostra só livros em português e oferece sugestões de busca (Ellen G. White, Bíblia, Devocional…). Um filtro de conteúdo impróprio fica sempre ligado. Cada livro tem uma página no próprio site, com dados, descrição e assuntos, **Ler aqui** (o leitor embutido na página) e **Baixar PDF**. Quem está logado e baixa um livro fica com ele guardado em *Meus livros → Livros em PDF baixados*. Qualquer leitor logado pode **Marcar como impróprio**: o livro some para todos, e em *Configurações → Livros em PDF marcados como impróprios* a equipe vê quem marcou e pode liberar. O botão **Procurar no Google Livros** gasta 1 consulta da cota diária, por isso só roda quando a pessoa clica. A biblioteca não guarda os PDFs.

**Propaganda:** em *Propaganda* (menu do administrador), o administrador publica um banner que aparece por cima da página do site público: no rodapé, no celular, e no canto direito, no computador. Clicar na imagem amplia. O banner pode ter imagem (reduzida automaticamente e guardada no próprio Firestore; o banner fica do tamanho dela), texto e um link, que aparece como um botão com o texto que você escolher. O leitor pode fechar o banner. Para quem está logado, ele volta depois dos minutos definidos; sem login, só no dia seguinte. Cada vez que o banner é salvo, ele aparece de novo para todos. **Tirar do site** desliga.

### Acervo novo × acervo antigo
- **Acervo antigo:** livros que já têm um código (numeração legada, ex.: `423`). O código é aceito como está, então o leitor de código de barras, a busca e o atendimento funcionam com as etiquetas que já existem.
- **Acervo novo:** o sistema gera um código alfanumérico único (`BAE00001`, `BAE00002`, …). No cadastro você informa a quantidade de volumes e cada um recebe seu código.
- Um livro antigo pode ser **reetiquetado** com um código novo. O código antigo continua funcionando na busca.
- Os 362 livros da planilha **sem código** aparecem em *Acervo → Só pendências*. Para cada um, escolha "Tem código antigo" ou "Gerar código".

### Leitor de código de barras
- **Leitor USB/Bluetooth:** funciona como teclado. Clique no campo do Atendimento e leia o código (ele já envia "Enter").
- **Celular/tablet:** botão **Câmera** (precisa de HTTPS, o que a Vercel já fornece, ou de `localhost`).
- As etiquetas usam **CODE128**, que aceita letras e números.

## Rodando localmente (beta)

Pré-requisitos (já instalados nesta máquina): **Node.js 22+** e **Java 25+** (o emulador do Firebase exige).

```bash
npm install          # primeira vez
npm start            # sobe o banco local + o site em http://localhost:5173
```

- Painel do banco local (ver/editar dados): http://localhost:4000
- **Os dados são salvos ao encerrar com Ctrl+C**, na pasta `emulator-data/`. Para salvar a qualquer momento com tudo rodando: `npm run backup`.
- Para testar no celular na mesma rede Wi‑Fi, acesse `http://IP-DO-COMPUTADOR:5173` (a câmera só funciona em HTTPS/localhost).

### Contas de teste (senha `bae123`)
| Login | Papel |
|---|---|
| admin@bae.local | Administrador |
| bibliotecario@bae.local | Bibliotecário |
| telefone **(84) 9 0000-0001** | Leitor (entra pelo telefone) |

### Reimportar a planilha
Com os emuladores rodando (`npm run emulators` em um terminal):
```bash
npm run seed -- "C:\Users\kleys\Downloads\BAE - Controle de Empréstimos.xlsx" --reset
```
O `--reset` **apaga todo o banco local** antes de importar.

## Ir para produção (Firebase + Vercel)

1. **Firebase:** crie (ou use) um projeto no [console](https://console.firebase.google.com/):
   - *Authentication → Método de login →* ative **E-mail/senha**.
   - *Firestore Database →* criar banco (modo produção, região `southamerica-east1`).
   - *Configurações do projeto → Seus apps →* adicione um app **Web** e copie a configuração.
2. **Regras e índices:** troque `demo-bae` pelo id do projeto em `.firebaserc` e rode
   `npx firebase login` e depois `npm run deploy:rules`.
3. **Vercel:** importe o repositório. Em *Settings → Environment Variables*, cadastre as variáveis de `.env.example` com os valores do passo 1 (`VITE_USE_EMULATORS=false`). O `vercel.json` já está pronto.
4. **Domínio autorizado:** no Firebase, *Authentication → Configurações → Domínios autorizados*, adicione o domínio da Vercel.
5. **Primeiro administrador:** crie sua conta pelo site e, no console do Firestore, altere `members/{seu-uid}.role` para `admin`. Depois disso, os bibliotecários são definidos pela tela *Leitores*.
6. **Dados:** com o banco vazio, o administrador importa a planilha em *Configurações → Importar planilha*.

## Estrutura

```
src/
  lib/          tipos, regras de negócio, acesso ao Firestore (db.ts), formatação, códigos
  auth/         login, cadastro e papéis
  components/   UI, código de barras (leitura e etiquetas), layouts
  pages/reader/ catálogo, livro, meus livros, perfil
  pages/staff/  painel, atendimento, pedidos, empréstimos, acervo, prateleiras, etiquetas, leitores, configurações
scripts/        importação da planilha e utilitários do emulador
firestore.rules regras de segurança (quem pode ler/escrever o quê)
```

Stack: React 19 + TypeScript + Vite + Tailwind CSS 4, Firebase (Auth + Firestore, com cache offline), ZXing (câmera), JsBarcode (etiquetas).
