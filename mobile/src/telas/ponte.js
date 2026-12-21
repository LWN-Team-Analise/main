/* O que o app acrescenta ao site aberto dentro dele. Este texto roda na PAGINA,
   antes de tudo; o que ele manda chega em Site.jsx (aoReceber).

   So liga no endereco do proprio Atmosfera: num video do YouTube dentro de um
   treinamento, por exemplo, nada disto existe. */
import { SITE } from '../config'

export const PONTE = `(function () {
  if (location.origin !== ${JSON.stringify(new URL(SITE).origin)} || window.__atmosferaApp) return;
  window.__atmosferaApp = true;
  var principal = window.top === window;
  var mandar = function (m) { try { window.ReactNativeWebView.postMessage(JSON.stringify(m)); } catch (e) {} };

  /* ---- os arquivos que a pagina monta e manda baixar ---- */
  var guardados = new Map();
  var criar = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function (coisa) {
    var url = criar(coisa);
    if (coisa instanceof Blob) {
      guardados.set(url, coisa);
      if (guardados.size > 12) guardados.delete(guardados.keys().next().value);
    }
    return url;
  };
  function ler(blob, nome) {
    var leitor = new FileReader();
    leitor.onload = function () { mandar({ tipo: 'arquivo', nome: nome, dado: leitor.result }); };
    leitor.readAsDataURL(blob);
  }
  /* devolve true quando o app cuidou do link */
  function cuidar(a) {
    if (!a || !a.href) return false;
    var href = a.href;
    var nome = a.getAttribute('download') || '';
    if (a.hasAttribute('download')) {
      if (href.indexOf('data:') === 0) { mandar({ tipo: 'arquivo', nome: nome, dado: href }); return true; }
      if (guardados.has(href)) { ler(guardados.get(href), nome); return true; }
    }
    if (href.indexOf('blob:') === 0 && guardados.has(href)) { ler(guardados.get(href), nome || 'documento'); return true; }
    if (a.target === '_blank' || a.hasAttribute('download')) {
      if (href.indexOf(location.origin + '/api/') === 0) { mandar({ tipo: 'baixar', caminho: href.slice(location.origin.length) }); return true; }
      if (/^https?:/.test(href) && href.indexOf(location.origin + '/core') !== 0) { mandar({ tipo: 'abrir', url: href }); return true; }
    }
    return false;
  }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (a && cuidar(a)) e.preventDefault();
  }, true);
  /* o link criado so para baixar nao esta na pagina: o clique dele nao passa pelo document */
  var clicar = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.isConnected && cuidar(this)) return;
    return clicar.call(this);
  };

  /* ---- a camera: na primeira foto o app pede a permissao, e so depois abre a
     escolha do arquivo. Sem a permissao o Android nem oferece a camera ---- */
  var segurar = function (campo) {
    if (campo.tagName !== 'INPUT' || campo.type !== 'file') return false;
    try {
      if (!window.top.__perguntarCamera) return false;
      window.top.__perguntarCamera = false;
      window.top.__campoDaFoto = campo;
    } catch (e) { return false; }
    mandar({ tipo: 'camera' });
    return true;
  };
  document.addEventListener('click', function (e) {
    if (e.target && e.target.tagName && segurar(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  var campoClicar = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (!this.isConnected && segurar(this)) return;
    return campoClicar.call(this);
  };

  window.print = function () { mandar({ tipo: 'imprimir' }); };

  /* ---- as janelas novas: a do Outlook tem uma tela propria no app ---- */
  var janela = null;
  window.__outlook = function (resposta) {
    if (!janela) return;
    if (resposta) window.postMessage(Object.assign({ origem: 'outlook' }, resposta), location.origin);
    var esta = janela;
    janela = null;
    /* fechada so depois do recado: a pagina olha o "closed" a cada 600 ms */
    setTimeout(function () { esta.closed = true; }, resposta ? 1500 : 0);
  };
  window.open = function (url, nome) {
    var destino = String(url || '');
    if (nome === 'outlook-lwn') {
      janela = { closed: false, close: function () { this.closed = true; mandar({ tipo: 'fechar-outlook' }); }, focus: function () {} };
      mandar({ tipo: 'outlook', url: destino });
      return janela;
    }
    var a = document.createElement('a');
    a.href = destino;
    a.target = '_blank';
    if (!cuidar(a) && destino) location.assign(a.href);
    return null;
  };

  if (!principal) return;

  /* ---- por onde a pessoa anda, e o tema que ela escolheu ---- */
  var rota = function () { mandar({ tipo: 'rota', caminho: location.pathname }); };
  ['pushState', 'replaceState'].forEach(function (qual) {
    var antes = history[qual];
    history[qual] = function () { var r = antes.apply(this, arguments); rota(); return r; };
  });
  window.addEventListener('popstate', rota);
  var tema = function () { mandar({ tipo: 'tema', escuro: document.documentElement.getAttribute('data-theme') === 'dark' }); };
  document.addEventListener('DOMContentLoaded', function () {
    rota();
    tema();
    new MutationObserver(tema).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  });

  /* ---- entrou, saiu, ou mudou alguma coisa ---- */
  var buscar = window.fetch.bind(window);
  window.fetch = function (alvo, opcoes) {
    var url = '';
    try { url = new URL(typeof alvo === 'string' ? alvo : alvo.url || String(alvo), location.href).pathname; } catch (e) {}
    var metodo = String((opcoes && opcoes.method) || (alvo && alvo.method) || 'GET').toUpperCase();
    return buscar(alvo, opcoes).then(function (r) {
      if (r.ok && metodo !== 'GET') {
        if (url === '/api/auth/sair') mandar({ tipo: 'saiu' });
        else if (/^\\/api\\/auth\\/(login|outlook\\/entrar|migrar|redefinir)$/.test(url)) mandar({ tipo: 'entrou' });
        else if (url.indexOf('/api/dados/') === 0) mandar({ tipo: 'gravou' });
      }
      return r;
    });
  };

  /* o botao de voltar do aparelho: fecha o que estiver aberto por cima (o Esc do
     teclado, que o site ja entende) e so depois volta de tela */
  var abertos = function () { return document.querySelectorAll('.modal, [role="dialog"], [role="menu"], [role="listbox"], .menutudo.is-aberto, [aria-expanded="true"]').length; };
  window.__voltar = function () {
    var antes = abertos();
    if (!antes) { mandar({ tipo: 'voltar' }); return; }
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    setTimeout(function () {
      /* o pop-up que pede confirmacao antes de fechar continua na frente: fica.
         O resto, que nao conhece o Esc, nao pode prender a pessoa na tela */
      if (abertos() < antes || document.querySelector('.modal')) return;
      mandar({ tipo: 'voltar' });
    }, 350);
  };
})();
true;`
