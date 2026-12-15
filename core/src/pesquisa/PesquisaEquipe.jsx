import Responder from '../components/FormularioEquipe/Responder'
import { chamar, pedir } from './api'

/* ============================================================
   O formulario da EQUIPE aberto pelo link (atualizacao 75): o mesmo
   /core/pesquisa/<token> do formulario do cliente, com as perguntas que
   alguem montou em Avaliacoes > Formularios.
   ============================================================ */

/* veio de dentro do site (o sino)? Entao ha para onde voltar */
const doSite = () => document.referrer.startsWith(`${window.location.origin}/core/app`)

function Recado({ dados, titulo, texto }) {
  return (
    <div className="fq fq--claro" style={{ '--fq-cor': dados.cor }}>
      <header className="fq__capa">
        <h1>{dados.titulo}</h1>
      </header>
      <div className="fq__fim">
        <strong>{titulo}</strong>
        <p>{texto}</p>
      </div>
    </div>
  )
}

export default function PesquisaEquipe({ token, dados }) {
  const enviarArquivo = async (pergunta, arquivo) => {
    const { arquivo: novo } = await pedir(`${encodeURIComponent(token)}/arquivo?pergunta=${encodeURIComponent(pergunta)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Nome-Arquivo': encodeURIComponent(arquivo.name) },
      body: arquivo,
    })
    return novo
  }
  const tirarArquivo = (id) =>
    pedir(`${encodeURIComponent(token)}/arquivo/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {})

  return (
    <main className="pq pq--equipe">
      <div className="pq__equipe">
        <img className="pq__logo" src="/assets/LogoLWN.png" alt="LWN Team Análise" />
        {dados.encerrado ? (
          <Recado dados={dados} titulo="Formulário encerrado" texto="Ele não está mais recebendo respostas." />
        ) : dados.respondido ? (
          <Recado dados={dados} titulo="Você já respondeu" texto="Este link vale para uma resposta só. Para responder de novo, peça outro link. Obrigado pela participação!" />
        ) : (
          <Responder
            formulario={dados}
            rascunho={`formulario:${token}`}
            aoEnviar={(respostas, segundos) => chamar(token, { respostas, segundos })}
            enviarArquivo={enviarArquivo}
            tirarArquivo={tirarArquivo}
          />
        )}
        {doSite() && (
          <a className="pq__site" href="/core/app">
            Voltar ao Atmosfera
          </a>
        )}
      </div>
    </main>
  )
}
