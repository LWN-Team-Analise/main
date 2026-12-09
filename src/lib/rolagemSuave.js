/* A rolagem suave (Lenis) da home: a regua cria e destroi a instancia;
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
