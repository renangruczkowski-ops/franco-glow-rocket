insert into public.product_categories (slug,name,description,icon_key,sort_order,active,visible,previous_slugs) values ('ferramentas-automacao','Ferramentas/Automação','Ferramentas e automações Franco','ferramentas',5,true,true,ARRAY[]::text[]) on conflict (slug) do update set name=excluded.name, description=excluded.description, icon_key=excluded.icon_key, sort_order=excluded.sort_order, active=true, visible=true;
insert into public.product_categories (slug,name,description,icon_key,sort_order,active,visible,previous_slugs) values ('facebook','Facebook BM','Perfis, BMs e páginas','facebook',10,true,true,ARRAY[]::text[]) on conflict (slug) do update set name=excluded.name, description=excluded.description, icon_key=excluded.icon_key, sort_order=excluded.sort_order, active=true, visible=true;
insert into public.product_categories (slug,name,description,icon_key,sort_order,active,visible,previous_slugs) values ('facebook-perfil','Facebook Perfil',NULL,NULL,15,true,true,ARRAY[]::text[]) on conflict (slug) do update set name=excluded.name, description=excluded.description, icon_key=excluded.icon_key, sort_order=excluded.sort_order, active=true, visible=true;
insert into public.product_categories (slug,name,description,icon_key,sort_order,active,visible,previous_slugs) values ('instagram','Instagram','Perfis preparados','instagram',20,true,true,ARRAY[]::text[]) on conflict (slug) do update set name=excluded.name, description=excluded.description, icon_key=excluded.icon_key, sort_order=excluded.sort_order, active=true, visible=true;
insert into public.product_categories (slug,name,description,icon_key,sort_order,active,visible,previous_slugs) values ('google','Google Ads','Contas com e sem gasto','google',30,true,true,ARRAY[]::text[]) on conflict (slug) do update set name=excluded.name, description=excluded.description, icon_key=excluded.icon_key, sort_order=excluded.sort_order, active=true, visible=true;
insert into public.product_categories (slug,name,description,icon_key,sort_order,active,visible,previous_slugs) values ('paginas','Páginas antigas','Páginas com histórico','paginas',70,true,true,ARRAY[]::text[]) on conflict (slug) do update set name=excluded.name, description=excluded.description, icon_key=excluded.icon_key, sort_order=excluded.sort_order, active=true, visible=true;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (213,'facebook',(select id from public.product_categories where slug='facebook'),'BM','🔥 BM Verificada • WhatsApp API Oficial • 250 Disparos/Dia','🚀 *BM Verificada para operações com a API Oficial do WhatsApp*, preparada para quem busca uma estrutura de alta qualidade para disparos e atendimento em escala.

📲 Capacidade de *250 disparos diários*, utilizando a estrutura oficial do WhatsApp. Uma excelente opção para iniciar operações, validar campanhas e estruturar seu canal de comunicação antes de avançar para limites maiores.

✅ *250 Disparos WhatsApp por Dia*  
🔥 *API Oficial do WhatsApp*  
🏆 *BM Verificada*  
📱 *Número do Facebook*  
⚠️ *Sem Template Aprovado*  
⭐ *Qualidade Alta*

💡 Ideal para empresas, operações de atendimento, comunicação e campanhas que precisam de uma estrutura verificada com capacidade inicial de 250 disparos.',14700,19700,0,true,true,'{"top": 4, "list": ["📲 250 Disparos Diários", "🔥 API Oficial do WhatsApp", "🏆 BM Verificada", "📱 Número do Facebook", "⚠️ Sem Template Aprovado", "⭐ Qualidade Alta", "🚀 Estrutura pronta para operação", "📦 Acompanha Instagram e página"]}'::jsonb,ARRAY['https://franco-glow-rocket.lovable.app/__l5e/assets-v1/9a4369f0-1525-4232-a4a9-89743d892b2f/f370d263-bm-api250-verificada.png','https://franco-glow-rocket.lovable.app/__l5e/assets-v1/707893ee-9414-4e22-9129-3d59e126b7d4/4cb4c5f7-bm-api250-limite.png']::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (214,'facebook',(select id from public.product_categories where slug='facebook'),'BM','🔥 BM Antiga • 3 Contas de Anúncios + Instagram e Página','🚀 BM com mais de dois meses de criação para sua estrutura de anúncios, com Instagram e página inclusos no mesmo pacote.

📦 O que acompanha:
✅ BM com mais de dois meses de criação.
✅ Instagram incluso.
✅ Página inclusa.
✅ Possibilidade de criar 3 contas de anúncios, com limite diário de R$ 300,00.

💰 De R$ 49,00 por R$ 39,90.',3990,4900,0,true,true,'{"list": ["📦 Acompanha Instagram e página", "✅ Mais de dois meses de criação", "📢 Possibilidade de criar 3 contas de anúncios", "💰 Limite diário de R$ 300,00"]}'::jsonb,ARRAY['https://franco-glow-rocket.lovable.app/__l5e/assets-v1/c0a3ed73-dcc0-49ce-b1eb-1bf77cf54920/2a1ee2b6-produto-214.jpg']::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (216,'facebook',(select id from public.product_categories where slug='facebook'),'FACEBOOK','🇧🇷🔥 BM VERIFICADA DROP ADS | PREMIUM 🔥🇺🇸','💎 Estrutura Premium | Alta Qualidade | Alto Potencial de Escala

🚀 Potencialize suas campanhas com uma estrutura profissional, verificada e preparada para operações de tráfego pago!

🏆 DIFERENCIAIS DA BM:

✅ BM Verificada por CNPJ 🇧🇷
✅ 3 Contas de Anúncios (C-A) Iniciais
🔥 Possibilidade de desbloquear até 5 a 10 C-A
📅 Ano de Criação: 2025 a 2026
💰 Isenta da taxa de 12,5% da Meta, conforme elegibilidade da operação
🌎 Multimoedas: Permite criar C-A em diferentes moedas
💳 Limite Inicial na Extensão: R$ 500,00 a R$ 1.300,00
📈 Potencial de Escala: Limites com possibilidade de aumento progressivo até ilimitado, conforme uso e análise da plataforma
🛡️ Estrutura Verificada: Ideal para quem busca uma operação mais profissional e organizada
⚡ Alta Capacidade de Expansão: Perfeita para anunciantes que desejam ampliar suas operações!',14700,19700,0,true,true,'{"top": 2, "list": ["🏆 CNPJ Verificado", "📆 Criação entre 2025 e 2026", "📊 Libera Inicialmente 3 Contas de Anúncio", "🚀 Possibilidade de Expansão para 5 ou 10 CAs", "🌍 Criação de CAs em Diferentes Moedas", "💰 Limite de Extensão entre R$ 500 e R$ 1.300", "📈 Potencial de Evolução de Limite Conforme Uso", "✅ Isenção Informada da Taxa Adicional de 12,5% da Meta", "⭐ Estrutura Premium", "🔥 Indicada para Operações de Escala", "📦 Acompanha Instagram e página"]}'::jsonb,ARRAY['https://franco-glow-rocket.lovable.app/__l5e/assets-v1/56e87bd6-4311-4b09-b6c7-9a1b26601396/028b308d-produto-216.jpg']::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (222,'facebook-perfil',(select id from public.product_categories where slug='facebook-perfil'),'Facebook','🏅 Perfil Facebook Real Confirmado • Antigo + Aquecido','🔥 *Perfil Facebook Real, Antigo e Confirmado*, já aquecido e preparado para uso.

Uma opção premium para quem busca um perfil com *histórico real e maior maturidade*, evitando começar sua estrutura do zero.

✅ Perfil Real  
🏅 Perfil Antigo e Confirmado  
🔥 Já Aquecido  
🚀 Ideal para compor novas estruturas  
⚡ Ativo pronto para entrega

Uma escolha para quem prioriza *qualidade, histórico e estrutura já preparada* para sua operação.',14790,19700,0,true,true,'{"list": ["🏅 Perfil Real e Confirmado", "📆 Perfil Antigo", "🔥 Já Aquecido", "✅ Estrutura com histórico", "🚀 Ideal para novas operações", "⚡ Pronto para entrega"]}'::jsonb,ARRAY['https://franco-glow-rocket.lovable.app/__l5e/assets-v1/005f7e60-98c7-4381-adc4-b662c93d7b23/a3569205-produto-222.jpg']::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (223,'google',(select id from public.product_categories where slug='google'),'GOOGLE ADS','🏆 CONTA GOOGLE ADS VERIFICADA 🏆','🚀 Anuncie com uma conta Google Ads já verificada! 🇧🇷🔥

✅ Conta Google Ads Verificada 🇧🇷
✅ Acompanha Gmail Antigo 📧
✅ Pronta para configurar suas campanhas 🚀
✅ Ideal para gestores de tráfego e anunciantes 📈

🔥 Garanta já a sua e comece a anunciar!',11990,NULL,0,true,true,'{"list": ["🏆 Conta Google Ads Verificada", "📧 Acompanha Gmail Antigo", "🌐 Proxy IPv4 Incluso", "🔒 Protocolo SOCKS5", "🇧🇷 Estrutura Google Ads", "⚡ Pacote Completo", "🚀 Ideal para novas operações"]}'::jsonb,ARRAY['https://franco-glow-rocket.lovable.app/__l5e/assets-v1/1b3cbc06-edcd-4ad0-8daa-5099cf3fe761/35353c43-produto-223.jpg']::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (228,'facebook-perfil',(select id from public.product_categories where slug='facebook-perfil'),'BM','🏅 Perfil Antigo Aquecido • E-mail de Criação + 2FA','🏅 Perfil antigo com mais de 1 ano de criação, já aquecido, com acesso ao e-mail de criação e autenticação de dois fatores ativada.

📧 Inclui acesso ao e-mail utilizado na criação do perfil, permitindo gerenciar as informações de acesso. Os dados do perfil podem ser alterados para personalizar sua configuração.

✅ Mais de 1 Ano de Criação
🔥 Perfil Já Aquecido
📧 Acesso ao E-mail de Criação
🔐 Autenticação de Dois Fatores Ativada
⚙️ Dados do Perfil Alteráveis',9990,NULL,0,true,true,'{"top": 5, "list": ["🏅 Perfil Antigo", "📅 Mais de 1 Ano de Criação", "🔥 Perfil Já Aquecido", "📧 Acesso ao E-mail de Criação", "🔐 Autenticação de Dois Fatores Ativada", "⚙️ Dados do Perfil Alteráveis"]}'::jsonb,ARRAY['https://franco-glow-rocket.lovable.app/__l5e/assets-v1/5050e9b3-48e6-4172-8ca1-81537f57378c/7a1bf0e0-produto-228.jpg']::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (275,'facebook',(select id from public.product_categories where slug='facebook'),'BM','🔥 BM 2K DISPAROS C/ PERFIL • FRANCO CONTINGÊNCIA 🔥','🚀 Mais estrutura para sua operação no WhatsApp! BM com capacidade anunciada de 2 mil disparos, acompanhada de perfil e domínio .com. Confira os detalhes e prepare seu próximo passo! 💼📲',79700,NULL,0,true,true,'{"list": ["📲 Capacidade anunciada de 2 mil disparos no WhatsApp", "🔢 Número do Facebook", "👤 Acompanha perfil", "🌐 Domínio com extensão .com", "🟢 Qualidade alta", "📄 Sem template aprovado na entrega"], "partnership": "sociedade"}'::jsonb,ARRAY['https://franco-glow-rocket.lovable.app/__l5e/assets-v1/7c9616b0-adeb-437b-bacd-19372ef59a42/85bf9548-produto-275.jpg']::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (276,'facebook',(select id from public.product_categories where slug='facebook'),'BM','🇺🇸 BM DÓLAR DROP NO LIMITE • FRANCO CONTINGÊNCIA','💵 Anuncie em dólar e dê mais estrutura à sua operação! BM criada em 2025, verificada com documentação de empresa brasileira e com 3 contas de anúncios liberadas. 🚀

🚀 Uma estrutura para acompanhar o crescimento da sua operação! Com o uso e os pagamentos, a BM pode receber novas liberações de contas e aumentos de limite.',14700,19700,0,true,true,'{"top": 3, "list": ["📅 Ano de criação: 2025", "💲 Contas de anúncios em dólar", "🏢 Verificada com documentação de empresa BR", "🔑 3 contas de anúncios liberadas", "📈 Libera 5 contas conforme o uso", "💳 Limite aumenta assim que o cartão é adicionado", "📊 Limite exibido na extensão: US$ 100 a US$ 500", "📦 Acompanha Instagram e página"], "details": {"faqs": [], "spend": "", "verified": true, "dispatches": "", "highlights": [], "verifications": ""}, "partnership": "sociedade"}'::jsonb,ARRAY['https://franco-glow-rocket.lovable.app/__l5e/assets-v1/88d48e92-b1d2-40d5-bf9b-c57ad876988c/4a7e3dbf-produto-276.jpg']::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (277,'facebook',(select id from public.product_categories where slug='facebook'),'BM','🔥BM 2K DISPAROS C/ 2 LINK - FRANCOCONTINGENCIA🔥','🚀 Mais alcance para sua operação! BM com capacidade informada de 2 mil disparos no WhatsApp, número do Facebook e 2 links de administrador para gerenciar seus acessos. 📲🔗

💎 Qualidade alta informada. Produto sem template aprovado.',59700,59700,0,true,true,'{"top": 1, "list": ["🚀 2 mil disparos WhatsApp para ampliar seu alcance!", "📱 Inclui número do Facebook para sua operação!", "🔗 2 links Admin para gerenciar seus acessos!", "📋 Sem template aprovado. Confira antes de comprar!", "💎 Qualidade alta informada. Destaque para sua operação!"], "partnership": "sociedade"}'::jsonb,ARRAY['https://franco-glow-rocket.lovable.app/__l5e/assets-v1/d67b9b5c-453a-4aea-badf-06a905cab371/6094fa50-bm-api250-verificada-2.png','https://franco-glow-rocket.lovable.app/__l5e/assets-v1/c5e67337-69d3-4ac8-b157-878a04b57141/26bd7256-bm-api2k-limite.png','https://franco-glow-rocket.lovable.app/__l5e/assets-v1/8b29c8e3-b894-44fd-a346-eba60cff1d51/e85d725e-bm-2k-disparos.png']::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (280,'ferramentas-automacao',(select id from public.product_categories where slug='ferramentas-automacao'),'Automação','🤖 AUTOMAÇÃO VERIFICAR BMS - 500 POR DIA 🚀','🤖 AUTOMAÇÃO DE BMS META | FRANCO
🚀 Tecnologia para a sua operação digital: automação inteligente para gerenciar e verificar Business Managers da Meta.

✅ Processos de verificação automatizados
✅ Estruturas para WhatsApp API, 250 e 2K disparos
✅ Várias BMS gerenciadas ao mesmo tempo
✅ Ferramentas para operações de Ads

⚙️ PRODUÇÃO
✅ Verifica quantas BMS o seu dispositivo aguentar, simultaneamente
✅ Escale de 200 a 500 BMS por dia
✅ Funciona 24 horas, com suporte especializado
✅ Uma licença, quantos dispositivos você quiser

📱 SMS VIRTUAL INTEGRADO
🔢 Número virtual brasileiro gerado automaticamente (qualquer DDD)
✅ Código de verificação da Meta direto no bot
⏱️ Aviso quando a sessão SMS está perto de expirar

📄 PDF COMPROVANTE CNPJ
🏢 Comprovante de CNPJ em PDF no padrão da Receita Federal
📞 Telefone do SMS já formatado no PDF
📎 PDF anexado e enviado na verificação da BM, sem você fazer nada

🌐 SITE + DOMÍNIO
🖥️ Site profissional gerado para cada BM
🔗 Domínios .com e .br

🗂️ POOL DE CNPJS INTELIGENTE
📋 Importa listas por estado, atividade e porte
🔍 Valida cada CNPJ na Receita Federal antes de usar
♻️ Controla quais CNPJs já foram usados
📊 Mostra quantos CNPJs e contas restam

🧩 VERIFICAÇÃO COMPLETA DA BM
👤 Preenche os dados da empresa na Meta
📄 Gera e anexa o comprovante
🌐 Cadastra o site nos dados da empresa
📲 Usa o número SMS virtual em tudo
✅ Envia para verificação

🛠️ FERRAMENTAS MANUAIS INCLUÍDAS
📄 Gerador de PDFs · 🌐 Criador de sites e domínios · 🗂️ Lista e filtro de CNPJs · 🔑 Contas e proxies · 📊 Dashboard em tempo real

🔧 INFRAESTRUTURA
🌐 Proxy fixo e rotativo
🧠 Captcha resolvido automaticamente (CapSolver)
🖥️ Integração com AdsPower
💡 Erro temporário não descarta a conta

🛡️ GARANTIA
Acesso ao nosso Network, suporte humanizado exclusivo e atualizações semanais. Licença válida por 1 ano.

✅ Entrega: você recebe a sua licença (código de ativação) após a confirmação do pagamento. Chame no atendimento pelo WhatsApp com o código do pedido.

⚠️ Não há reembolso após o envio da licença.
💬 Dúvidas? Fale com o suporte Franco!',1499700,1999700,0,true,true,'{"tag": "Automação", "list": ["🤖 Verifica até 500 BMS por dia", "📱 SMS virtual para os processos", "🏢 Gestão de CNPJs", "🌐 Sites e domínios", "🧩 Integração com AdsPower", "📊 Painel de controle (dashboard)", "🔑 Licença de 1 ano em múltiplos dispositivos", "💬 Suporte especializado e comunidade"]}'::jsonb,ARRAY['https://franco-glow-rocket.lovable.app/__l5e/assets-v1/edd367b1-9d64-43be-a121-de2b4fd86be0/133ee973-franco-automacao-bms.png']::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (284,'facebook',(select id from public.product_categories where slug='facebook'),'BM','⚡ BMS 250 DISPARO API OFICIAL • PACOTE 100 UNIDADES ⚡','📦 Pacote com 100 BMS 250 Disparos com a API Oficial do WhatsApp por apenas R$ 4.997 — sai a R$ 49,97 por BM. ⚡ OFERTA RELÂMPAGO

🚀 BMS verificadas prontas para disparos com a API Oficial do WhatsApp, com domínio .com e estrutura preparada para operar em escala.

✅ BM Verificada
🌐 Domínio .com
📊 Libera 3 contas de anúncio
💵 Limite Meta inicial de US$ 150
🔓 Não trava limite
📲 250 disparos com a API Oficial do WhatsApp

💰 De R$ 14.700 por R$ 4.997: economia de R$ 9.703 no pacote.',499700,1470000,0,true,true,'{"tag": "Oferta Relâmpago", "list": ["📦 Pacote com 100 BMS", "📲 250 Disparos • API Oficial", "🏆 BM Verificada", "🌐 Domínio .com", "📊 Libera 3 contas de anúncio", "💵 Limite Meta inicial US$ 150", "🔓 Não trava limite"]}'::jsonb,ARRAY['https://franco-glow-rocket.lovable.app/__l5e/assets-v1/92405686-6099-44ee-98cc-faec981a685c/de039233-franco-bms250-home.png','https://franco-glow-rocket.lovable.app/__l5e/assets-v1/0005e494-3c07-4a1c-a763-5a56396b8aa7/733fa000-franco-bms250-horizontal.png']::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (285,'facebook',(select id from public.product_categories where slug='facebook'),'BM','⚡ BMS VERIFICADAS DROP ADS • PACOTE 100 UNIDADES ⚡','📦 Pacote com 100 BMS Verificadas Drop Ads por apenas R$ 4.997 — sai a R$ 49,97 por BM. ⚡ OFERTA RELÂMPAGO

🚀 BMS verificadas prontas para rodar anúncios, com domínio .com e estrutura preparada para escalar.

✅ BM Verificada
🌐 Domínio .com
📊 Libera 3 contas de anúncio e +2 após o uso
💵 Limite Meta inicial de US$ 150
♾️ Não trava limite: vira ilimitada

💰 De R$ 14.700 por R$ 4.997: economia de R$ 9.703 no pacote.',499700,1470000,0,true,true,'{"tag": "Oferta Relâmpago", "list": ["📦 Pacote com 100 BMS", "🏆 BM Verificada", "🌐 Domínio .com", "📊 Libera 3 contas de anúncio", "➕ +2 contas após o uso", "💵 Limite Meta inicial US$ 150", "♾️ Não trava limite: vira ilimitada"]}'::jsonb,ARRAY[]::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (286,'ferramentas-automacao',(select id from public.product_categories where slug='ferramentas-automacao'),'WhatsApp','🚀 DISPARO ILIMITADO • R$ 0,25 POR MENSAGEM 🚀','📲 Disparo para rifas legalizadas por apenas R$ 0,25 por mensagem — você paga só pela mensagem entregue.

🏗️ Estrutura própria: não repassamos disparos para outras pessoas dispararem.
📊 Relatório das mensagens entregues.
🔗 Disparo com botão e link (não fazemos fluxo).
⭐ Referências nesse mercado para garantir a qualidade dos envios.

📦 Pedido mínimo: 20 mil disparos.
💬 Pedido feito pelo WhatsApp do atendimento.',25,NULL,0,true,true,'{"tag": "Disparo", "list": ["📲 R$ 0,25 por mensagem entregue", "📦 Pedido mínimo 20 mil", "🏗️ Estrutura própria", "📊 Relatório de entregues", "🔗 Botão com link", "🎟️ Rifas legalizadas"]}'::jsonb,ARRAY[]::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
insert into public.products (id,category,category_id,platform,name,description,price_cents,compare_at_cents,stock,active,visible,attributes,gallery) values (288,'ferramentas-automacao',(select id from public.product_categories where slug='ferramentas-automacao'),'WhatsApp','🔥 BM ILIMITADA • DISPAROS API OFICIAL DO FACEBOOK 🔥','BM ilimitada de disparos pela API Oficial do Facebook: não tem limite para disparar. Se você tiver estrutura para disparar 10 milhões de mensagens, ela aguenta. Permite adicionar números ilimitados e criar abas ilimitadas. BM forte, verificada, no melhor tier disponível, com mais de 1 ano de criação e já rodando disparos. Os dados específicos (quantidade de templates e volume de disparos) são passados no privado pelo atendimento para quem tiver interesse real em fechar.',69700000,NULL,0,true,true,'{"tag": "Disparo", "list": ["♾️ Disparos ilimitados — sem limite de envio", "📲 API Oficial do Facebook", "📞 Números ilimitados para adicionar", "🗂️ Abas ilimitadas", "🏆 Verificada • Tier alto (o melhor)", "📅 Mais de 1 ano de criação", "🚀 Já rodando disparos", "🔒 Dados completos no privado pelo WhatsApp"]}'::jsonb,ARRAY[]::text[]) on conflict (id) do update set category=excluded.category, category_id=excluded.category_id, platform=excluded.platform, name=excluded.name, description=excluded.description, price_cents=excluded.price_cents, compare_at_cents=excluded.compare_at_cents, active=excluded.active, visible=true, attributes=excluded.attributes, gallery=excluded.gallery;
select setval('public.products_id_seq', greatest((select max(id) from public.products), (select last_value from public.products_id_seq)));
delete from public.home_hero_banners where image_url is null and updated_by is null and id in ('c077bddb-0e23-4ed6-a323-24c4f9e5aebc','e6b7e9bd-6e7f-46a6-af6c-8145ac5e00e7','e0b88d6f-b8bb-4fb9-91fd-3967842a310a','0bfd8b9a-e797-4a04-ad3f-5b653c0c51c1');
insert into public.home_hero_banners (id,eyebrow,title,body,cta_label,category_slug,sort_order,active,image_url) values ('494fb1d3-5606-4c07-8bb8-3cebf6818e7b','Meta Ads','Estruturas prontas para escalar','Perfis, BMs e páginas selecionados para diferentes operações.','Conferir ativos','facebook',1,true,'/__l5e/assets-v1/8b7d1499-9f97-4b94-9478-e403413df344/banner_01_meta_ads_wide.png') on conflict (id) do update set eyebrow=excluded.eyebrow,title=excluded.title,body=excluded.body,category_slug=excluded.category_slug,sort_order=excluded.sort_order,active=true,image_url=excluded.image_url;
insert into public.home_hero_banners (id,eyebrow,title,body,cta_label,category_slug,sort_order,active,image_url) values ('c42f54c5-b275-409b-b7a0-393c2e03ba7f','Google Ads','Contas com e sem histórico','Escolha a opção ideal e confira a disponibilidade em tempo real.','Conferir ativos','google',2,true,'/__l5e/assets-v1/4de8da2c-954f-4ff6-85e6-725f369ba200/banner_03_google_tiktok_wide.png') on conflict (id) do update set eyebrow=excluded.eyebrow,title=excluded.title,body=excluded.body,category_slug=excluded.category_slug,sort_order=excluded.sort_order,active=true,image_url=excluded.image_url;
insert into public.home_hero_banners (id,eyebrow,title,body,cta_label,category_slug,sort_order,active,image_url) values ('97b007a8-caf1-45dd-b58a-8b6a4ac63190','Área do Cliente','Compre e receba em poucos minutos','Processo seguro, entrega automática e suporte em horário comercial.','Conferir ativos','',3,true,'/__l5e/assets-v1/54fb9172-d1ef-4216-961c-7c43285eebb6/banner_04_area_cliente_wide.png') on conflict (id) do update set eyebrow=excluded.eyebrow,title=excluded.title,body=excluded.body,category_slug=excluded.category_slug,sort_order=excluded.sort_order,active=true,image_url=excluded.image_url;
insert into public.home_hero_banners (id,eyebrow,title,body,cta_label,category_slug,sort_order,active,image_url) values ('9fedeebf-f698-4f5f-b0de-056d1bd7ed01','Infraestrutura','Proxies e e-mails','A base que sua operação precisa, reunida em um só lugar.','Conferir ativos','proxy',4,true,'/__l5e/assets-v1/c22e1f52-9fb4-44fe-85f4-0f18383b39bb/banner_02_proxies_wide.png') on conflict (id) do update set eyebrow=excluded.eyebrow,title=excluded.title,body=excluded.body,category_slug=excluded.category_slug,sort_order=excluded.sort_order,active=true,image_url=excluded.image_url;
update public.section_visibility set visible=true, sort_order=110 where key='link.youtube';
update public.section_visibility set visible=true, sort_order=120 where key='link.instagram';
update public.section_visibility set visible=true, sort_order=130 where key='link.comunidade';
update public.section_visibility set visible=true, sort_order=200 where key='dashboard.favoritos';
update public.section_visibility set visible=true, sort_order=210 where key='dashboard.carteira';
update public.section_visibility set visible=true, sort_order=230 where key='dashboard.indique-e-ganhe';
update public.section_visibility set visible=false, sort_order=40 where key='sms';
update public.section_visibility set visible=false, sort_order=60 where key='conteudos-gratuitos';
update public.section_visibility set visible=false, sort_order=70 where key='mentorias';
update public.section_visibility set visible=false, sort_order=80 where key='ferramentas';
update public.section_visibility set visible=false, sort_order=260 where key='dashboard.fornecedor';
update public.section_visibility set visible=false, sort_order=250 where key='dashboard.premiacoes';
update public.section_visibility set visible=false, sort_order=240 where key='dashboard.cashback';
update public.section_visibility set visible=false, sort_order=220 where key='dashboard.beneficios';
update public.section_visibility set visible=false, sort_order=100 where key='venda-conosco';
update public.section_visibility set visible=true, sort_order=215 where key='dashboard.proxy';
update public.section_visibility set visible=false, sort_order=45 where key='email-temporario';
update public.section_visibility set visible=true, sort_order=40 where key='proxy';
update public.section_visibility set visible=true, sort_order=50 where key='bms-notion';
update public.section_visibility set visible=true, sort_order=10 where key='loja';
update public.section_visibility set visible=true, sort_order=20 where key='mais-vendidos';
update public.section_visibility set visible=true, sort_order=60 where key='parcerias';
update public.section_visibility set visible=true, sort_order=30 where key='bms-com-gastos';
update public.site_settings set value='"https://antique-appeal-c7b.notion.site/ebd//3e9dc30a318d80e4b05cf6d696fce0b7?v=358dc30a318d83378c5e08b7dcaf145e"'::jsonb where key='bms.notion_embed';
update public.site_settings set value='"https://antique-appeal-c7b.notion.site/ebd//3e9dc30a318d80e4b05cf6d696fce0b7?v=358dc30a318d83378c5e08b7dcaf145e"'::jsonb where key='bms.notion_public';
insert into public.proxy_purposes (code,label,description,active,sort_order) values ('web-scraping','Web Scraping','',true,55) on conflict (code) do nothing;
insert into public.proxy_plans (id,code,public_name,short_description,description,protocols,locations,min_quantity,max_quantity,cycle_days,price_cents,currency,default_devices,device_options,protocol_options,replacement_policy,active,featured,sort_order,is_qa,supplier_slug,product_kind,options,quantity_step,quick_quantities,allowed_purposes,recommended_purpose) values ('268aa299-25cb-4f0b-b797-864ab2935327','ipv4','Proxy IPv4','Proxy IPv4 dedicado, HTTP e SOCKS5, compatível com qualquer sistema (sem IPv6).','Proxy IPv4 dedicado para contingência em Facebook Ads, Google Ads e outras plataformas. HTTP e SOCKS5.',ARRAY['HTTP','SOCKS5']::text[],ARRAY['Brasil','Estados Unidos','Inglaterra','Portugal']::text[],1,50,30,1990,'BRL',2,'[{"devices": 2, "price_delta_cents": 0}]'::jsonb,'[{"protocol": "HTTP", "price_delta_cents": 0}, {"protocol": "SOCKS5", "price_delta_cents": 0}]'::jsonb,'',true,false,10,false,'proxy-ipv4','datacenter','{"bandwidth": [{"mbps": 150, "price_delta_cents": 0}], "traffic": [], "countries": [], "periods": [], "operators": [], "rotations": [], "target_sections": [], "location_codes": [{"id": "br", "label": "Brasil"}, {"id": "us", "label": "Estados Unidos"}, {"id": "gb", "label": "Inglaterra"}, {"id": "pt", "label": "Portugal"}], "supplier_info": {"features": ["IPs dedicados", "Troca de IP grátis incluída", "Compatível com qualquer sistema (sem IPv6)"], "specs": [{"id": "Pool de IPs", "label": "Gigante"}, {"id": "Latência", "label": "25 ms"}, {"id": "Uptime", "label": "99,9%"}], "coverage": null, "free_rotations": 1, "duration_days": 30, "custom_gb": null, "supplier_slug": "proxy-ipv4"}}'::jsonb,1,ARRAY[1,5,10,25,50]::integer[],ARRAY[]::text[],'whatsapp') on conflict (id) do update set public_name=excluded.public_name, short_description=excluded.short_description, description=excluded.description, protocols=excluded.protocols, locations=excluded.locations, price_cents=excluded.price_cents, options=excluded.options, device_options=excluded.device_options, protocol_options=excluded.protocol_options;
insert into public.proxy_plans (id,code,public_name,short_description,description,protocols,locations,min_quantity,max_quantity,cycle_days,price_cents,currency,default_devices,device_options,protocol_options,replacement_policy,active,featured,sort_order,is_qa,supplier_slug,product_kind,options,quantity_step,quick_quantities,allowed_purposes,recommended_purpose) values ('29a0370e-9a3e-463d-b572-34384ea419bb','ipv6','Proxy IPv6','IPv6 dedicado com pool em larga escala, ideal para contingência em anúncios.','Pool de IPv6 em larga escala usado para contingência em Facebook Ads, Google Ads e outras plataformas. HTTP e SOCKS5.',ARRAY['HTTP','SOCKS5']::text[],ARRAY['Brasil','Estados Unidos','Inglaterra','Portugal']::text[],1,50,30,1390,'BRL',2,'[{"devices": 2, "price_delta_cents": 0}]'::jsonb,'[{"protocol": "HTTP", "price_delta_cents": 0}, {"protocol": "SOCKS5", "price_delta_cents": 200}]'::jsonb,'',true,false,20,false,'proxy-ipv6','datacenter','{"bandwidth": [{"mbps": 150, "price_delta_cents": 0}], "traffic": [], "countries": [], "periods": [], "operators": [], "rotations": [], "target_sections": [], "location_codes": [{"id": "br", "label": "Brasil"}, {"id": "us", "label": "Estados Unidos"}, {"id": "gb", "label": "Inglaterra"}, {"id": "pt", "label": "Portugal"}], "supplier_info": {"features": ["IPv6 dedicado com pool em larga escala", "Ideal para contingência em Facebook Ads e Google Ads", "Até 500 conexões simultâneas"], "specs": [{"id": "Pool", "label": "Bilhões de IPs"}, {"id": "Protocolo", "label": "HTTP / SOCKS5"}, {"id": "Uptime", "label": "99,9%"}], "coverage": null, "free_rotations": 1, "duration_days": 30, "custom_gb": null, "supplier_slug": "proxy-ipv6"}}'::jsonb,1,ARRAY[1,5,10,25,50]::integer[],ARRAY[]::text[],'facebook-ads') on conflict (id) do update set public_name=excluded.public_name, short_description=excluded.short_description, description=excluded.description, protocols=excluded.protocols, locations=excluded.locations, price_cents=excluded.price_cents, options=excluded.options, device_options=excluded.device_options, protocol_options=excluded.protocol_options;
insert into public.proxy_plans (id,code,public_name,short_description,description,protocols,locations,min_quantity,max_quantity,cycle_days,price_cents,currency,default_devices,device_options,protocol_options,replacement_policy,active,featured,sort_order,is_qa,supplier_slug,product_kind,options,quantity_step,quick_quantities,allowed_purposes,recommended_purpose) values ('b4a31005-d518-47b8-9a67-d06fb2440b0b','isp','Proxy ISP','IP estático dedicado, só seu, com HTTP e SOCKS5.','IP estático dedicado: reputação residencial com banda de datacenter, sem rotação — o mesmo IP confiável sempre. HTTP e SOCKS5.',ARRAY['HTTP + SOCKS5']::text[],ARRAY[]::text[],1,50,30,NULL,'BRL',1,'[]'::jsonb,'[]'::jsonb,'',true,false,30,false,'proxy-isp','isp','{"bandwidth": [], "traffic": [], "countries": [{"id": "3282428", "label": "Brasil"}, {"id": "3346861", "label": "Áustria"}, {"id": "3282610", "label": "Canadá"}, {"id": "8035988", "label": "República Tcheca"}, {"id": "3283069", "label": "França"}, {"id": "3346950", "label": "Alemanha"}, {"id": "4361460", "label": "Hong Kong"}, {"id": "4018673", "label": "Índia"}, {"id": "6233675", "label": "Israel"}, {"id": "4200941", "label": "Itália"}, {"id": "3347226", "label": "Japão"}, {"id": "3468483", "label": "Coreia do Sul"}, {"id": "3347315", "label": "Letônia"}, {"id": "3282699", "label": "Holanda"}, {"id": "3282789", "label": "Polônia"}, {"id": "3347046", "label": "Romênia"}, {"id": "3468194", "label": "Singapura"}, {"id": "3282518", "label": "Espanha"}, {"id": "3468292", "label": "Taiwan"}, {"id": "3651532", "label": "Tailândia"}, {"id": "3468434", "label": "Turquia"}, {"id": "3282980", "label": "Ucrânia"}, {"id": "3282338", "label": "Reino Unido"}, {"id": "3282888", "label": "Estados Unidos"}], "periods": [{"id": "30d", "label": "30 dias", "days": 30, "price_cents": 2490}], "operators": [], "rotations": [], "target_sections": [], "location_codes": [], "supplier_info": {"features": ["IP estático dedicado, só seu", "Reputação residencial com banda de datacenter", "Sem rotação: o mesmo IP confiável sempre HTTP e SOCKS5"], "specs": [], "coverage": null, "free_rotations": null, "duration_days": 30, "custom_gb": null, "supplier_slug": "proxy-isp"}}'::jsonb,1,ARRAY[1,5,10,25,50]::integer[],ARRAY[]::text[],NULL) on conflict (id) do update set public_name=excluded.public_name, short_description=excluded.short_description, description=excluded.description, protocols=excluded.protocols, locations=excluded.locations, price_cents=excluded.price_cents, options=excluded.options, device_options=excluded.device_options, protocol_options=excluded.protocol_options;
insert into public.proxy_plans (id,code,public_name,short_description,description,protocols,locations,min_quantity,max_quantity,cycle_days,price_cents,currency,default_devices,device_options,protocol_options,replacement_policy,active,featured,sort_order,is_qa,supplier_slug,product_kind,options,quantity_step,quick_quantities,allowed_purposes,recommended_purpose) values ('01f3ad7f-76c2-4d4b-b16b-ebe75690e311','residencial','Proxy Residencial','Pague só pelo tráfego que usar. Pacotes de 1 a 100 GB.','Proxy residencial com cobrança por tráfego: escolha o pacote de GB e pague só o que usar. Sessão rotativa e sticky. HTTP e SOCKS5.',ARRAY['HTTP','SOCKS5']::text[],ARRAY[]::text[],1,1,30,NULL,'BRL',1,'[]'::jsonb,'[]'::jsonb,'',true,false,40,false,'proxy-residencial','residential','{"bandwidth": [], "traffic": [{"gb": 1, "price_cents": 1490}, {"gb": 5, "price_cents": 5990}, {"gb": 20, "price_cents": 25990}, {"gb": 100, "price_cents": 119700}], "countries": [], "periods": [], "operators": [], "rotations": [], "target_sections": [], "location_codes": [], "supplier_info": {"features": ["Escolha país, cidade e provedor (ISP) na sua conta", "Sessão rotativa e sticky (até 6h), as duas inclusas", "Cobrança por GB: pague só o que usar", "HTTP e SOCKS5 com autenticação"], "specs": [], "coverage": "108+", "free_rotations": null, "duration_days": 30, "custom_gb": null, "supplier_slug": "proxy-residencial"}}'::jsonb,1,ARRAY[1,5,10,25,50]::integer[],ARRAY[]::text[],NULL) on conflict (id) do update set public_name=excluded.public_name, short_description=excluded.short_description, description=excluded.description, protocols=excluded.protocols, locations=excluded.locations, price_cents=excluded.price_cents, options=excluded.options, device_options=excluded.device_options, protocol_options=excluded.protocol_options;