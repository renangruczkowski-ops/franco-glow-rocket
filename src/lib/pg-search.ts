/**
 * Termo de busca digitado por uma pessoa vira padrão de comparação, nunca
 * sintaxe de filtro. Os caracteres que reorganizam um filtro do banco
 * ( vírgula, parênteses, aspas, asterisco ) e os curingas de comparação
 * ( % e _ ) saem do termo antes de ele entrar na consulta.
 */
export function safeIlikeTerm(raw: string): string {
  return (
    raw
      .replace(/[%,_]/g, " ")
      .replace(/[(),*"']/g, "")
      .replace(/[\\]/g, "")
      // eslint-disable-next-line no-control-regex -- remove caracteres de controle de proposito
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}
