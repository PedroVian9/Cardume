// Máscara de dados pessoais e segredos: usada na base de casos e no texto que o navegador devolve aos agentes.

/** Troca e-mails por <email>. Mesmo resultado de /[\w.+-]+@[\w-]+\.[\w.]+/g, em tempo linear. */
export function maskEmails(s: string): string {
  if (!s.includes('@')) return s;
  let out = '';
  let feito = 0;
  for (let at = s.indexOf('@'); at >= 0; at = s.indexOf('@', at + 1)) {
    if (at < feito) continue;
    let ini = at;
    while (ini > feito && LOCAL.test(s[ini - 1]!)) ini--;
    if (ini === at) continue;
    let d = at + 1;
    while (d < s.length && DOMINIO.test(s[d]!)) d++;
    if (d === at + 1 || s[d] !== '.') continue;
    let fim = d + 1;
    while (fim < s.length && RESTO.test(s[fim]!)) fim++;
    if (fim === d + 1) continue;
    out += s.slice(feito, ini) + '<email>';
    feito = fim;
    at = fim - 1;
  }
  return out + s.slice(feito);
}
const LOCAL = /[\w.+-]/;
const DOMINIO = /[\w-]/;
const RESTO = /[\w.]/;

/**
 * Mascara dados pessoais antes de gravar um caso ou mandar o texto para um agente:
 * usuário, CPF, CNPJ, PIS, e-mail, senhas, tokens e chaves.
 */
export function sanitize(mensagem: string): string {
  return maskEmails(mensagem
    .replace(/\[(Usu|Usuario|Usuário|User|Login)\s*:[^\]]*\]/gi, '[$1: ***]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '<cpf>')
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, '<cnpj>')
    .replace(/\b\d{3}\.?\d{5}\.?\d{2}-?\d\b/g, '<pis>'))
    .replace(/(password|passwd|senha|pwd|token|secret|api[_-]?key)\s*[=:]\s*[^;\s'"&]+/gi, '$1=***')
    .replace(/(Bearer|Basic|ApiKey)\s+[A-Za-z0-9+/=._-]{10,}/g, '$1 ***')
    .replace(/\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]+)/g, '<segredo>');
}
