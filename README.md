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

**Ciclo do empréstimo:** pedido pelo site → *aguardando aprovação* → bibliotecário aprova e reserva um exemplar → *pronto para retirada* → entregue no balcão → *emprestado* → devolvido (a multa é calculada sozinha: R$ 0,25 por dia de atraso, configurável). O balcão também pode emprestar direto, sem pedido prévio.

**Horário de atendimento e prazos:** a biblioteca abre no sábado (16h–18h) e no domingo (17h30–18h e 19h–19h30, antes e depois do culto). Os prazos sempre caem num dia de atendimento: um pedido aprovado de segunda a sexta (ou no sábado antes de abrir) fica separado até o domingo desse fim de semana; aprovado durante ou depois do atendimento, até o domingo seguinte. A devolução vence no fim do fim de semana em que caem os 14 dias. Os horários são editados em **Configurações → Horário de atendimento**.

**Capas dos livros:** `npm run capas` procura capas no Open Library (e no Google Books, se `GOOGLE_BOOKS_KEY` estiver definida) para os títulos sem imagem. Só aceita quando título e autor batem, ou, nos títulos sem autor, quando o título é idêntico e o livro é da Casa Publicadora Brasileira ou de Ellen G. White. As imagens aceitas são baixadas para `public/capas/` (abrem na hora e vão junto para a Vercel) e registradas em `scripts/data/capas.json`, que o seed reaplica. Para descartar uma capa errada, marque `"rejected": true` no item desse arquivo. Os demais livros a equipe completa pelo botão **Buscar capa** no cadastro do livro (ou colando a URL de uma imagem). No catálogo, os livros com capa aparecem primeiro.

**Cadastros duplicados:** o telefone é o login, então não dá para criar duas contas no site com o mesmo número. Celular com ou sem o 9 da frente, com ou sem +55, conta como o mesmo número, no cadastro e no login. Quando alguém que já tinha ficha no balcão (ou veio da planilha) cria conta no site, o sistema avisa a equipe sobre um "possível duplicado" (mesmo telefone, e-mail ou nome parecido): no Painel, no contador do menu Leitores, na aba **Leitores → Possíveis duplicados**, na ficha do leitor e no Atendimento ao escolher a pessoa. Em **Juntar fichas**, o histórico, os empréstimos e as multas do balcão passam para a conta do site. Se não for a mesma pessoa, use **Não é a mesma pessoa** e o aviso some. A junção é sempre feita pela equipe; só um administrador junta fichas que tenham um perfil de equipe reservado.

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
6. **Dados:** a migração do acervo do beta para o Firebase real será feita por script (próxima etapa).
7. **⚠ Pendência — chave do Google Books do site:** hoje a mesma chave (sem restrição) serve o script e o botão "Buscar capa". Como a `VITE_GOOGLE_BOOKS_KEY` fica visível no site, crie no Google Cloud (*APIs e serviços → Credenciais*) uma **segunda chave só para o site**, com *Restrições de aplicativo → Sites (referenciadores HTTP)*: `https://SEU-DOMINIO.vercel.app/*` e `http://localhost:5173/*`, e *Restrições de API → Books API*. Cadastre-a como `VITE_GOOGLE_BOOKS_KEY` na Vercel. A chave sem restrição de site fica só no `.env.development.local` para o `npm run capas`.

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
