/* A rolagem suave (Lenis) da vitrine: a regua cria e destroi a instancia;
   quem precisa rolar ate um ponto pergunta aqui se ela esta ativa, para o
   movimento sair com a mesma suavidade. */

let instancia = null;

export function registrarRolagemSuave(lenis) {
  instancia = lenis;
}

export function obterRolagemSuave() {
  return instancia;
}

/* rola ate um elemento: pelo Lenis quando ativo (respeita o
   scroll-padding do topo), senao pelo navegador */
export function rolarAteElemento(el) {
  if (!el) return;
  if (instancia) instancia.scrollTo(el);
  else el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* vai ao topo na hora (pagina nova): pelo Lenis tambem, senao uma rolagem
   suave que estava em andamento puxaria a pagina de volta */
export function irAoTopo() {
  if (instancia) instancia.scrollTo(0, { immediate: true, force: true });
  window.scrollTo({ top: 0, behavior: 'instant' });
}
