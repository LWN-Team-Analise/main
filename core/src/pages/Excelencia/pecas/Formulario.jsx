import { useState } from 'react'
import Button from '@/components/Button/Button'
import Modal from '@/components/Modal/Modal'
import { CampoArea, CampoDinheiro, CampoPastilhas, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { CampoData, CampoHora } from '@/components/CampoData/CampoData'
import { Erro, emOpcoes, useEnvio, usePessoas } from '@/components/Quadro/Quadro'
import { useDados } from '@/context/DadosContext'
import { MODULO_POR_ID, situacoesPossiveis } from '@/domain/registrosExcelencia'
import { useOpcoesDeObra } from '@/pages/Insumos/obras'
import { criarRegistro, mudarRegistro } from '@/services/excelenciaService'
import { hojeISO } from '@/utils/formato'
import { CampoLista, CampoPessoas } from './Listas'
import { useSetores } from './valores'

/* ============================================================
   O formulario de um registro, desenhado pela definicao da tela
   (domain/registrosExcelencia.js).
   ============================================================ */

const comVazio = (rotulo, opcoes) => [{ valor: '', rotulo }, ...opcoes]

export const anosPossiveis = () => {
  const ano = Number(hojeISO().slice(0, 4))
  return [ano - 2, ano - 1, ano, ano + 1, ano + 2].map((a) => ({ valor: String(a), rotulo: String(a) }))
}

/** O dia (ou a hora) que pode ficar em branco: escolhido, da para tirar. */
export function ComTirar({ obrigatorio, valor, aoTirar, rotulo = 'Tirar a data', children }) {
  return (
    <>
      {children}
      {!obrigatorio && valor && (
        <button type="button" className="dlink exc-tirar" onClick={aoTirar}>
          {rotulo}
        </button>
      )}
    </>
  )
}

/** Um campo da tela. `aoMudar` recebe o valor novo. */
export function Campo({ campo, valor, aoMudar, opcoes = {}, aprovam }) {
  const setores = useSetores()
  const comum = { rotulo: campo.rotulo, dica: campo.dica }
  const evento = (e) => aoMudar(e.target.value)
  switch (campo.tipo) {
    case 'area':
      return <CampoArea {...comum} value={valor ?? ''} onChange={evento} maxLength={campo.max ?? 2000} linhas={campo.linhas ?? 3} />
    case 'link':
      return <CampoTexto {...comum} type="url" value={valor ?? ''} onChange={evento} maxLength={1000} placeholder="https://" />
    case 'data':
      return (
        <ComTirar obrigatorio={campo.obrigatorio} valor={valor} aoTirar={() => aoMudar('')}>
          <CampoData {...comum} valor={valor ?? ''} aoMudar={(v) => aoMudar(v ?? '')} vazio="Sem data" />
        </ComTirar>
      )
    case 'hora':
      return (
        <ComTirar valor={valor} aoTirar={() => aoMudar('')} rotulo="Tirar o horário">
          <CampoHora {...comum} valor={valor ?? ''} aoMudar={(v) => aoMudar(v ?? '')} />
        </ComTirar>
      )
    case 'dinheiro':
      return <CampoDinheiro {...comum} centavos={valor ?? null} aoMudar={aoMudar} />
    case 'inteiro':
      return <CampoTexto {...comum} inputMode="numeric" value={valor ?? ''} onChange={(e) => aoMudar(e.target.value.replace(/\D/g, '').slice(0, 9))} />
    case 'numero':
      return (
        <CampoTexto
          {...comum}
          inputMode="decimal"
          value={typeof valor === 'number' ? String(valor).replace('.', ',') : (valor ?? '')}
          onChange={(e) => aoMudar(e.target.value.replace(/[^\d.,-]/g, '').slice(0, 18))}
        />
      )
    case 'opcao':
      return (
        <CampoSelecao
          {...comum}
          vazio="Não informado"
          opcoes={campo.obrigatorio ? emOpcoes(campo.opcoes) : comVazio('Não informado', emOpcoes(campo.opcoes))}
          value={valor ?? ''}
          onChange={evento}
        />
      )
    case 'pastilhas':
      return (
        <CampoPastilhas
          {...comum}
          opcoes={campo.opcoes.map((o) => ({ valor: o.id, rotulo: o.rotulo }))}
          valor={valor ?? ''}
          aoMudar={(v) => aoMudar(!campo.obrigatorio && v === valor ? '' : v)}
        />
      )
    case 'setor':
      return (
        <CampoSelecao
          {...comum}
          vazio={campo.vazio ?? 'Nenhum'}
          opcoes={comVazio(campo.vazio ?? 'Nenhum', setores)}
          value={valor ?? ''}
          onChange={evento}
        />
      )
    case 'ano':
      return <CampoSelecao {...comum} opcoes={anosPossiveis()} value={valor ?? ''} onChange={evento} />
    case 'registro':
      return (
        <CampoSelecao
          {...comum}
          vazio="Nenhum"
          opcoes={comVazio('Nenhum', (opcoes[campo.modulo] ?? []).map((x) => ({ valor: x.id, rotulo: x.titulo })))}
          busca="Procurar"
          value={valor ?? ''}
          onChange={evento}
        />
      )
    case 'pessoas':
      return <CampoPessoas campo={campo} valor={valor ?? []} aoMudar={aoMudar} permitidos={aprovam} />
    case 'etapas':
    case 'marcas':
    case 'verificacao':
      return <CampoLista campo={campo} valor={valor ?? []} aoMudar={aoMudar} />
    default:
      return <CampoTexto {...comum} value={valor ?? ''} onChange={evento} maxLength={campo.max ?? 200} placeholder={campo.exemplo} />
  }
}

const LARGOS = new Set(['area', 'link', 'pessoas', 'etapas', 'marcas', 'verificacao'])
const largo = (c) => c.largo || LARGOS.has(c.tipo)
/* o que so se sabe depois (a resposta, a causa, o resultado) nao aparece ao criar */
const soDepois = (c) => c.executa && !['marcas', 'verificacao', 'link'].includes(c.tipo)

const inicialDe = (modulo) =>
  Object.fromEntries(
    modulo.campos.map((c) => [
      c.id,
      c.padrao ?? (c.hoje ? hojeISO() : c.tipo === 'ano' ? hojeISO().slice(0, 4) : ['pessoas', 'etapas', 'marcas', 'verificacao'].includes(c.tipo) ? [] : c.tipo === 'dinheiro' ? null : ''),
    ]),
  )

/**
 * `registro` para editar; sem ele, cria, com o que vier em `inicial`
 * ({ titulo, clienteId, prazo, dados, origemId... }). `aoSalvar(registro)`.
 */
export default function Formulario({ modulo: id, registro, inicial = {}, contexto = {}, aoSalvar, aoFechar }) {
  const modulo = MODULO_POR_ID[id]
  const { clientes } = useDados()
  const pessoas = usePessoas()
  const obras = useOpcoesDeObra()
  const editar = contexto.pode?.editar !== false
  const [form, setForm] = useState(() => {
    const base = registro ?? inicial
    return {
      titulo: base.titulo ?? '',
      situacao: base.situacao ?? modulo.situacoes[0].id,
      responsavelId: base.responsavelId ?? '',
      clienteId: base.clienteId ?? '',
      obraId: base.obraId ?? '',
      prazo: base.prazo ?? '',
      dados: { ...inicialDe(modulo), ...base.dados },
    }
  })
  const { enviando, erro, enviar } = useEnvio()
  const mudar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e?.target ? e.target.value : (e ?? '') }))
  const mudarDado = (campo) => (v) => setForm((f) => ({ ...f, dados: { ...f.dados, [campo]: v } }))

  const campos = modulo.campos.filter((c) => registro || !soDepois(c))
  const situacoes = registro ? situacoesPossiveis(registro) : modulo.situacoes.filter((s) => !s.auto)
  const desenhar = (c) => (
    <div key={c.id} className={largo(c) ? 'is-largo' : undefined}>
      <Campo campo={c} valor={form.dados[c.id]} aoMudar={mudarDado(c.id)} opcoes={contexto.opcoes} aprovam={contexto.aprovam} />
    </div>
  )
  /* a obra escolhida pode ja ter sido concluida: continua na lista */
  const opcoesDeObra =
    registro?.obraId && !obras.some((o) => o.valor === registro.obraId) ? [{ valor: registro.obraId, rotulo: registro.obra ?? 'Obra' }, ...obras] : obras

  const salvar = (e) => {
    e.preventDefault()
    enviar(async () => {
      const dados = Object.fromEntries(campos.map((c) => [c.id, form.dados[c.id]]))
      const corpo = { ...form, dados }
      const salvo = registro
        ? await mudarRegistro(registro, corpo)
        : await criarRegistro(id, { ...corpo, ...(inicial.origemId ? { origemId: inicial.origemId } : {}) })
      await aoSalvar(salvo)
    })
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo={registro ? `Editar ${modulo.um.toLowerCase()}` : modulo.novo} subtitulo={inicial.origem} largura={720}>
      <form className="quadro-form" noValidate onSubmit={salvar}>
        <CampoTexto
          rotulo={modulo.titulo.rotulo}
          value={form.titulo}
          onChange={mudar('titulo')}
          maxLength={modulo.titulo.max ?? 200}
          placeholder={modulo.titulo.exemplo}
        />
        <div className="exc-grade">
          {campos.filter((c) => c.tipo === 'pastilhas' && c.largo).map(desenhar)}
          {modulo.cliente && (
            <CampoSelecao
              rotulo="Cliente"
              vazio={modulo.cliente.obrigatorio ? 'Escolha o cliente' : 'Nenhum'}
              opcoes={[
                ...(modulo.cliente.obrigatorio ? [] : [{ valor: '', rotulo: 'Nenhum' }]),
                ...clientes.map((c) => ({ valor: String(c.id), rotulo: c.nome })).sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')),
              ]}
              busca="Procurar cliente"
              value={form.clienteId}
              onChange={mudar('clienteId')}
            />
          )}
          {modulo.obra && (
            <CampoSelecao rotulo="Obra" vazio="Nenhuma" opcoes={comVazio('Nenhuma', opcoesDeObra)} busca="Procurar obra" value={form.obraId} onChange={mudar('obraId')} />
          )}
          {campos.filter((c) => !largo(c)).map(desenhar)}
          {modulo.responsavel && editar && (
            <CampoSelecao
              rotulo={modulo.responsavel.rotulo}
              vazio="Ninguém ainda"
              opcoes={modulo.responsavel.obrigatorio ? pessoas : comVazio('Ninguém ainda', pessoas)}
              busca="Procurar colaborador"
              value={form.responsavelId}
              onChange={mudar('responsavelId')}
            />
          )}
          {modulo.prazo && editar && (
            <div>
              <ComTirar obrigatorio={modulo.prazo.obrigatorio} valor={form.prazo} aoTirar={() => mudar('prazo')('')}>
                <CampoData rotulo={modulo.prazo.rotulo} valor={form.prazo} aoMudar={mudar('prazo')} vazio="Sem data" />
              </ComTirar>
            </div>
          )}
          {editar && (
            <CampoSelecao rotulo="Situação" opcoes={emOpcoes(situacoes)} value={form.situacao} onChange={mudar('situacao')} disabled={situacoes.length < 2} />
          )}
          {campos.filter((c) => largo(c) && !(c.tipo === 'pastilhas')).map(desenhar)}
        </div>
        <Erro>{erro}</Erro>
        <footer className="quadro-form__rodape">
          <Button type="submit" loading={enviando} disabled={!form.titulo.trim()}>
            Salvar
          </Button>
        </footer>
      </form>
    </Modal>
  )
}
