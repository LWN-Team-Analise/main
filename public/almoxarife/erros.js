/* ============================================================
   O QUE QUEBROU NO ALMOXARIFE (atualizacao 97)

   O mesmo do Atmosfera (core/src/services/errosDaTela.js), para esta pagina,
   que nao passa pelo React: o erro que ninguem esperava vai para a Saúde do
   Site. Vem logo depois da sessao, para pegar tambem o que quebrar ao abrir.
   ============================================================ */
(function () {
    var contados = {};
    var quantos = 0;
    var SEM_INTERESSE = /ResizeObserver loop|^Script error\.?$|Failed to fetch|Load failed|NetworkError|network error/i;

    function contar(erro) {
        try {
            var mensagem = String((erro && erro.message) || erro || '').trim();
            var pilha = String((erro && erro.stack) || '');
            if (!mensagem || (erro && erro.name === 'AbortError')) return;
            if (SEM_INTERESSE.test(mensagem) || /-extension:/.test(pilha)) return;
            if (contados[mensagem] || quantos >= 8) return;
            contados[mensagem] = true;
            quantos += 1;
            fetch('/api/saude/erro', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tela: 'Almoxarife',
                    mensagem: mensagem.slice(0, 500),
                    detalhe: (location.pathname + '\n' + pilha).slice(0, 6000)
                }),
                keepalive: true
            }).catch(function () { /* contar o erro nao pode virar outro */ });
        } catch (e) { /* idem */ }
    }

    window.addEventListener('error', function (e) { if (e.error) contar(e.error); });
    window.addEventListener('unhandledrejection', function (e) { contar(e.reason); });
}());
