/*
 * O aviso do novo endereco, no LWN Control.
 *
 * O Atmosfera passou a morar no NAS do escritorio, em
 * atmosfera.lwnengenharia.com.br (nas/LEIA-ME.md). O endereco antigo,
 * lwnengenharia.com.br, ainda abre a copia da Vercel, que grava no banco
 * do Neon — e o que alguem fizesse ali nao chegaria ao NAS.
 *
 * Quem abre esta tela pelo endereco antigo ve um aviso no meio da tela,
 * sem como fechar, e e levado ao mesmo ponto no endereco novo depois de
 * alguns segundos (ou na hora, pelo botao). E a mesma regra do sistema
 * (core/src/utils/novoEndereco.js), aqui em JavaScript puro porque esta
 * pagina nao passa pelo Vite. Carrega antes de tudo (almoxarife.html).
 */
(function () {
  var ANTIGOS = ['lwnengenharia.com.br', 'www.lwnengenharia.com.br'];
  if (ANTIGOS.indexOf(window.location.hostname) < 0) return;

  var destino =
    'https://atmosfera.lwnengenharia.com.br' +
    window.location.pathname +
    window.location.search +
    window.location.hash;
  var faltam = 8;

  function elemento(tag, estilo, texto) {
    var el = document.createElement(tag);
    if (estilo) el.style.cssText = estilo;
    if (texto) el.textContent = texto;
    return el;
  }

  function mostrar() {
    var veu = elemento(
      'div',
      'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;' +
        'padding:20px;background:rgba(8,18,38,.6);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);' +
        "font-family:'Inter',system-ui,-apple-system,'Segoe UI',sans-serif;",
    );
    veu.setAttribute('role', 'alertdialog');
    veu.setAttribute('aria-modal', 'true');
    veu.setAttribute('aria-label', 'O LWN Control mudou de endereço');

    var caixa = elemento(
      'div',
      'width:100%;max-width:460px;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;' +
        'gap:12px;padding:32px 28px 24px;text-align:center;border-radius:20px;background:#fff;color:#1d2a3d;' +
        'box-shadow:0 24px 60px rgba(0,0,0,.3);',
    );
    caixa.appendChild(
      elemento(
        'span',
        'padding:4px 12px;border-radius:999px;background:#e6efff;color:#1f5fd6;font-size:12px;font-weight:700;' +
          'letter-spacing:.08em;text-transform:uppercase;',
        'Novo endereço',
      ),
    );
    caixa.appendChild(
      elemento('h2', 'margin:4px 0 0;font-size:23px;line-height:1.2;color:#0f1b2d;', 'O LWN Control mudou de endereço'),
    );
    caixa.appendChild(
      elemento('p', 'margin:0;font-size:15px;line-height:1.5;', 'A partir de agora, o sistema da LWN fica em:'),
    );
    var endereco = elemento(
      'a',
      'padding:10px 16px;border-radius:12px;background:#f1f6ff;border:1px solid #c5d8fb;color:#1f5fd6;' +
        'font-size:17px;font-weight:700;text-decoration:none;overflow-wrap:anywhere;',
      'atmosfera.lwnengenharia.com.br',
    );
    endereco.href = destino;
    caixa.appendChild(endereco);
    caixa.appendChild(
      elemento(
        'p',
        'margin:0;font-size:13.5px;line-height:1.5;color:#5b6b80;',
        'Use sempre este endereço e salve nos favoritos. Na primeira vez, entre de novo com o seu login e senha.',
      ),
    );
    var botao = elemento(
      'a',
      'margin-top:6px;display:inline-flex;align-items:center;justify-content:center;width:100%;min-height:46px;' +
        'box-sizing:border-box;border-radius:999px;background:#1f5fd6;color:#fff;font-size:15px;font-weight:600;' +
        'text-decoration:none;',
      'Ir para o novo endereço',
    );
    botao.href = destino;
    caixa.appendChild(botao);
    var contagem = elemento('p', 'margin:0;font-size:13px;color:#5b6b80;');
    contagem.setAttribute('aria-live', 'polite');
    caixa.appendChild(contagem);
    veu.appendChild(caixa);

    /* o resto da tela fica parado por baixo */
    Array.prototype.forEach.call(document.body.children, function (filho) {
      filho.setAttribute('inert', '');
    });
    document.body.style.overflow = 'hidden';
    document.body.appendChild(veu);
    botao.focus();

    var escrever = function () {
      contagem.textContent = 'Levando você para lá em ' + faltam + ' s…';
    };
    escrever();
    var relogio = setInterval(function () {
      faltam -= 1;
      if (faltam <= 0) {
        clearInterval(relogio);
        window.location.replace(destino);
        return;
      }
      escrever();
    }, 1000);
  }

  if (document.body) mostrar();
  else document.addEventListener('DOMContentLoaded', mostrar);
})();
