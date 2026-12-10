# Configuração (uma vez)

Faz pela ordem. Guarda as chaves num sítio seguro e nunca as coles no GitHub.

## 1. Supabase (contas e fila)
1. Cria um projeto em supabase.com.
2. *SQL Editor > New query*: cola o conteúdo de `supabase/migrations/001_init.sql` e carrega em *Run*.
3. *Authentication > URL Configuration*: em *Site URL* põe o endereço da app (ex.: `https://no-ar.netlify.app`).
4. *Authentication > Providers > Email*: deixa a confirmação de email ligada.
5. *Project Settings > API*: copia o *Project URL*, a chave *anon public* e a chave *service_role* (esta é secreta).

## 2. Cloudinary
Conta em cloudinary.com. Em *Settings > API Keys* copia *Cloud name*, *API Key* e *API Secret*.
Se a app disser "O ficheiro editado não pôde ser gerado", vai a *Settings > Security* e desliga *Strict transformations*.

## 3. Meta (Instagram e Facebook)
1. developers.facebook.com > *Create App* (tipo *Business*).
2. Adiciona o produto *Facebook Login* (ou *Facebook Login for Business*).
3. Em *Valid OAuth Redirect URIs* põe: `https://O-TEU-ENDEREÇO/api/meta-callback`.
4. Copia o *App ID* e o *App Secret* (*App settings > Basic*). Preenche também o link da política de
   privacidade (`https://O-TEU-ENDEREÇO/privacidade.html`) e o de apagar dados.
5. Enquanto a app está em modo *Development*, só funcionam contas que adicionares em *App roles*
   (tu e testadores). Para outros clientes é preciso a revisão da Meta: ver `docs/lancamento.md`.

Cada cliente precisa de uma conta de Instagram **profissional** (Empresa) ligada a uma **página de Facebook**.

## 4. Netlify
1. *Site configuration > Environment variables*: cria todas as variáveis de `.env.example`.
   `APP_SECRET` é uma frase aleatória com 32+ caracteres.
2. Faz *Deploy*. As funções agendadas (publicador) só correm na versão publicada, não em *deploy previews*.
3. Abre a app, cria a tua conta e vai a *Definições > Ligar Instagram*.

## Dar um plano pago a um cliente (até haver pagamentos automáticos)
No Supabase, *Table editor > profiles*: muda `plan` para `pro` e põe `plan_expires_at` na data de fim.
Quando passa a data, a conta fica "Expirado" sozinha. Limites em `netlify/lib/plans.mjs`.

## Facebook e TikTok

**Facebook** publica na página ligada através do mesmo botão "Ligar com a Meta" (já não precisa de Instagram). Corre também a migração `supabase/migrations/002_networks.sql` depois da 001.

**TikTok** (developers.tiktok.com):
1. Cria uma app, adiciona os produtos *Login Kit* e *Content Posting API* (scope `video.publish`).
2. Redirect URI: `https://<o-teu-site>/api/tiktok-callback`.
3. No Netlify define `TIKTOK_CLIENT_KEY` e `TIKTOK_CLIENT_SECRET`.

Limites do TikTok a ter em conta:
- Só vídeos (a API de fotos exige um domínio verificado, que o Cloudinary não permite). Máximo 64 MB.
- Enquanto a app não passar na auditoria do TikTok, os vídeos ficam **privados** (só o dono vê), com um máximo de 5 utilizadores por dia e contas privadas. Para publicar em público é preciso pedir a auditoria.
- Vídeos grandes podem aproximar-se do limite de ~30 s das funções agendadas do Netlify; se falhar, o post fica marcado como falhado e a quota é devolvida.

### Instagram com login unificado (sem Página do Facebook)

O botão **Ligar** do Instagram abre o login da Meta onde o cliente entra com a conta do Instagram. Precisa de conta **Business ou Creator**; não precisa de Página do Facebook. Usa o `META_APP_ID`/`META_APP_SECRET` da mesma app.

1. Corre `supabase/migrations/003_instagram_login.sql`.
2. Na app da Meta: *Casos de utilização > Instagram > API setup with Unified login* > **Create new configuration** (modelo "Instagram Login Compatible"). Copia o *Configuration ID* para `INSTAGRAM_CONFIG_ID`.
3. No mesmo ecrã, regista o redirecionamento `https://O-TEU-SITE/api/instagram-callback`.
4. Enquanto a app estiver em modo de desenvolvimento, cada conta de Instagram tem de ser adicionada em *Funções da app > Testadores do Instagram* e aceitar o convite no Instagram.
5. Para uso público: App Review + verificação do negócio.


## Vercel (alojamento atual)

A app corre no Vercel. As funções estão em `api/` (reaproveitam `netlify/functions/`).
- Variáveis: as mesmas do `.env.example`, mais `CRON_SECRET` (texto aleatório longo).
- Publicador: o plano gratuito do Vercel só permite tarefas agendadas diárias, por isso `.github/workflows/publicar.yml` chama `/api/publish-scheduled` de 5 em 5 minutos. No GitHub: *Settings > Secrets and variables > Actions*: segredo `CRON_SECRET` (igual ao do Vercel) e variável `APP_URL` (endereço da app).
- Depois de mudar o endereço da app, atualiza `APP_URL`, os URIs de redirecionamento na Meta e no TikTok e o Site URL no Supabase.
- O plano gratuito (Hobby) do Vercel é só para uso não comercial: antes de cobrar subscrições, passa ao plano Pro.
