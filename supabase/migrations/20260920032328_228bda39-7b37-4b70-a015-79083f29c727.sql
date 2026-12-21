
ALTER TABLE public.profiles ALTER COLUMN referral_code SET DEFAULT upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));

INSERT INTO public.faq_entries (question, answer, category, sort_order) VALUES
 ('Como acompanho meu pedido?','Acesse Meus pedidos no painel da sua conta. Cada pedido mostra o status de pagamento, processamento e entrega em tempo real.','Pedidos',1),
 ('Como funciona a Carteira Franco?','A carteira separa saldo real (recargas confirmadas) de crédito promocional. O saldo só é liberado após a confirmação oficial do pagamento.','Carteira',2),
 ('Como falo com o atendimento?','Abra um atendimento em Mensagens e suporte. Você acompanha as respostas dentro do próprio painel.','Atendimento',3),
 ('Meus dados estão seguros?','Sim. Utilizamos autenticação segura, registro de atividades e verificação de sessões. Você pode revisar tudo em Segurança.','Conta',4)
ON CONFLICT DO NOTHING;
