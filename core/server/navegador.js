const NAVEGADORES = [['Edg/', 'Edge'], ['OPR/', 'Opera'], ['Firefox/', 'Firefox'], ['Chrome/', 'Chrome'], ['Safari/', 'Safari']]
const SISTEMAS = [['Android', 'Android'], ['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Windows', 'Windows'], ['Mac OS', 'Mac'], ['Linux', 'Linux']]

/** "Chrome no Windows", do user agent do pedido; null quando nao da para saber. A ordem das listas importa. */
export function navegadorDe(req) {
  const agente = String(req.headers['user-agent'] ?? '')
  const achar = (lista) => lista.find(([marca]) => agente.includes(marca))?.[1]
  return [achar(NAVEGADORES), achar(SISTEMAS)].filter(Boolean).join(' no ') || null
}
