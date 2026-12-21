insert into public.section_visibility(key,label,group_name,route,description,visible,sort_order,updated_by)
values('bms-notion','BMs (Notion)','Site público','/bms-notion','Menu, rodapé e prévia na Home — estoque do Notion',true,19,'c4dc5b22-715a-4114-bdcd-cee364c7b66f')
on conflict (key) do nothing;
update public.section_visibility set visible=false, updated_by='c4dc5b22-715a-4114-bdcd-cee364c7b66f', updated_at=now() where key='bms-com-gastos';
insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,before_data,after_data,reason)
values('c4dc5b22-715a-4114-bdcd-cee364c7b66f','section_visibility.update','section_visibility','bms-com-gastos','{"visible":true}','{"visible":false}','Pedido do proprietário: BMs com Gastos oculta em desenvolvimento; divulgação via página BMS Notion');