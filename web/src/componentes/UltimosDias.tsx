import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import { reais } from '../lib/formatar'
import { diaComSemana, somarDias } from '../lib/periodo'
import type { Resumo } from '../lib/tipos'
import { Icone } from './Icone'

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/** Faturamento dos últimos 7 dias (hoje em limão), com total e média por dia. */
export function UltimosDias({ r, hoje }: { r: Resumo; hoje: string }) {
  const porDia = new Map(r.por_dia.map((d) => [d.dia, d]))
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(hoje, i - 6)).map((dia) => {
    const d = porDia.get(dia)
    const semana = SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()]
    return { dia, rotulo: dia === hoje ? 'hoje' : semana, total: d?.total_centavos ?? 0, pagamentos: d?.pagamentos ?? 0 }
  })
  const media = Math.round(r.faturamento_centavos / 7)

  return (
    <section className="cartao" aria-labelledby="t-7dias">
      <div className="secao-titulo">
        <span className="secao-icone"><Icone nome="tendencia" /></span>
        <div>
          <h2 id="t-7dias">Últimos 7 dias</h2>
          <p className="nota">Faturamento por dia, contando hoje até agora.</p>
        </div>
      </div>
      <div className="numeros-7dias">
        <div><span className="rotulo">Total</span><strong>{reais(r.faturamento_centavos)}</strong></div>
        <div><span className="rotulo">Média por dia</span><strong>{reais(media)}</strong></div>
        <div><span className="rotulo">Pagamentos</span><strong>{r.pagamentos_recebidos.toLocaleString('pt-BR')}</strong></div>
      </div>
      <div className="grafico grafico-baixo">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dias} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
            <XAxis dataKey="rotulo" tick={{ fontSize: 12, fill: 'var(--texto-sec)' }} axisLine={false} tickLine={false} />
            <Tooltip
              cursor={{ fill: 'var(--cinza)' }}
              contentStyle={{ background: 'var(--cartao)', border: '1px solid var(--contorno)', borderRadius: 10, color: 'var(--texto)' }}
              labelFormatter={(_, p) => (p?.[0]?.payload ? diaComSemana(p[0].payload.dia) : '')}
              formatter={(v, _n, p) => [`${reais(Number(v))} · ${p.payload.pagamentos} pagamentos`, 'Faturamento']}
            />
            <Bar dataKey="total" radius={[6, 6, 0, 0]} isAnimationActive={false}>
              {dias.map((d) => <Cell key={d.dia} fill={d.dia === hoje ? 'var(--limao)' : 'var(--barra)'} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}
