# Configurar o modo ao vivo do Vascaíno 1898

O painel usa GitHub Pages para os dados normais e um Cloudflare Worker gratuito para a atualização ao vivo a cada minuto.

**Atenção:** as chaves cadastradas no fork `vascaino-arch/vasco-brasileirao-2026` não são compartilhadas com o repositório principal. Para a rotina normal de cinco minutos, cadastre também `API_FOOTBALL_KEY` e `FOOTBALL_DATA_TOKEN` em `https://github.com/vascaino1898/vasco-brasileirao-2026/settings/secrets/actions`. Gere um token novo do football-data.org, pois o anterior foi exposto em uma captura/mensagem.

## 1. Criar o Worker

1. Entre em https://dash.cloudflare.com/ e crie uma conta gratuita, se ainda não tiver.
2. Abra **Workers & Pages**.
3. Clique em **Create application** e depois **Create Worker**.
4. Dê o nome `vascaino1898-live`.
5. Clique em **Deploy** e depois em **Edit code**.
6. Abra o arquivo `live-worker.js` deste repositório, copie todo o conteúdo e substitua o código de exemplo no editor do Cloudflare.
7. Clique em **Deploy**.

## 2. Criar o armazenamento KV

1. No painel Cloudflare, abra **Storage & Databases > KV**.
2. Clique em **Create namespace**.
3. Use o nome `VASCAINO1898_LIVE`.
4. Volte ao Worker **vascaino1898-live**.
5. Abra **Settings > Bindings > Add binding > KV namespace**.
6. Em **Variable name**, escreva exatamente `LIVE_CACHE`.
7. Selecione o namespace `VASCAINO1898_LIVE` e salve.

## 3. Configurar o token opcional do football-data.org

1. No Worker, abra **Settings > Variables and Secrets**.
2. Adicione uma variável do tipo **Secret**.
3. Nome: `FOOTBALL_DATA_TOKEN`.
4. Valor: cole um token novo do football-data.org.
5. Salve. Não publique esse token nem o coloque no código.

Sem esse token, o Worker continua consultando a ESPN; com ele, compara ESPN e football-data.org. A API-Football permanece na rotina normal de cinco minutos para respeitar a cota gratuita.

## 4. Ativar o agendador de um minuto

1. No Worker, abra **Settings > Triggers**.
2. Em **Cron Triggers**, clique em **Add**.
3. Informe exatamente `* * * * *`.
4. Salve.

Isso agenda uma execução por minuto. O Worker só consulta as fontes esportivas quando há partidas dentro da janela de jogo. Fora dela, apenas verifica se a base normal do GitHub mudou.

## 5. Testar

Depois de alguns minutos, abra:

- `https://SEU-WORKER.SEU-SUBDOMINIO.workers.dev/health`
- `https://SEU-WORKER.SEU-SUBDOMINIO.workers.dev/data.json`

O primeiro endereço deve retornar JSON com `"ok": true`. O segundo deve retornar os dados do campeonato.

## 6. Conectar o Worker ao site

Copie somente a URL base do Worker, sem `/data.json` e sem `/health`.

Abra `live-config.json` neste repositório e substitua o campo `endpoint` pela URL base, por exemplo:

```json
{
  "endpoint": "https://vascaino1898-live.seu-subdominio.workers.dev",
  "refreshSeconds": 60
}
```

Salve o arquivo no branch `main`. O GitHub Pages publicará a configuração e o site passará a consultar o Worker a cada minuto.

## Limites do plano gratuito

O Cloudflare Workers Free informa 100.000 requisições por dia e 10 ms de CPU por execução de Cron Trigger. O KV Free informa 100.000 leituras e 1.000 gravações por dia. O Worker grava um único registro: fora da janela de partidas, só precisa gravar quando a base normal mudar; durante a janela ao vivo, pode gravar uma vez por minuto. Isso mantém o uso muito abaixo do limite diário em dias comuns de jogos.
