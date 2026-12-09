# Lançar e vender a app

Esta lista diz o que falta fazer fora do código. Nada disto está feito ainda.

## 1. Revisão da Meta (o passo mais demorado)
Sem ela, só tu e os testadores que adicionares conseguem ligar o Instagram.
- Pedir *Advanced Access* às permissões: `instagram_basic`, `instagram_content_publish`, `pages_show_list`,
  `pages_read_engagement`, `pages_manage_posts`.
- A Meta pede: verificação do negócio (*Business Verification*), política de privacidade pública,
  instruções de apagar dados, e um vídeo curto a mostrar como a app usa cada permissão.
- Pode demorar semanas e pode vir recusada à primeira. Começa já, em paralelo com o resto.
- Alternativa se a revisão for recusada: cada cliente cria a sua própria app da Meta. É muito pior para o cliente.

## 2. Pagamentos
- Para vender subscrições dentro de uma app da Play Store, a Google exige o **Google Play Billing**
  (a Google fica com uma comissão). Não se pode pedir o pagamento por Stripe/MBWay dentro da app Android.
- A app é uma PWA publicada com PWABuilder (TWA). A TWA pode usar o Play Billing através da *Digital Goods API*,
  mas é preciso código novo: ecrã de planos, compra, e uma função que valida o recibo na API da Google e
  atualiza `plan` e `plan_expires_at` no Supabase. **Isto ainda não existe.**
- Até lá, consegues vender por fora (site, Stripe) e ativar os planos à mão (ver `docs/configuracao.md`).
  Para clientes no site (fora da Play Store) podes usar Stripe, sem a regra da Google.

## 3. Contas e custos
- Cada análise de IA e cada vídeo no Cloudinary custa dinheiro. Os limites estão em `netlify/lib/plans.mjs`
  (teste: 5 posts e 15 análises; Pro: 30 posts e 150 análises por mês). Confirma os custos reais antes de fixar o preço.
- Cloudinary, Supabase, Netlify e Anthropic têm planos gratuitos limitados; com clientes a sério vais precisar de planos pagos.
- Os ficheiros enviados ficam no Cloudinary mesmo depois de publicados. Falta uma limpeza automática dos posts já publicados.

## 4. Legal (RGPD)
- `public/privacidade.html` e `public/termos.html` são **rascunhos**. Preenche os dados da empresa e pede
  revisão a um jurista antes de publicar. A Play Store e a Meta exigem a política.
- A conta pode ser apagada pelo cliente em *Definições > Apagar a minha conta* (exigido pelas lojas).
  Ao apagar a conta, a app também apaga a pasta do cliente no Cloudinary (melhor esforço).

## 5. Play Store
- Conta de programador Google Play (pagamento único), ficha da loja, capturas de ecrã, classificação etária,
  questionário de segurança de dados e o link da política de privacidade.
- Contas pessoais novas têm de cumprir um período de teste fechado com testadores antes da publicação.
  Confirma as regras atuais na Play Console.

## 6. Ainda não suportado
Carrosséis, Stories, música, escolher o horário de cada post individualmente, e publicar noutras redes
(TikTok, YouTube). O modo Manual antigo continua no ecrã mas é só uma demonstração.

