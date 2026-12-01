import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

/** Entradas em cada hora (0 a 23). A hora de maior movimento fica em limão, como no app. */
export function GraficoPorHora({ porHora, pico }: { porHora: number[]; pico: number | null }) {
  const dados = porHora.map((qtd, hora) => ({ hora, qtd }))
  return (
    <div className="grafico">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dados} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
          <XAxis
            dataKey="hora"
            tickFormatter={(h: number) => `${h}h`}
            interval={2}
            tick={{ fontSize: 12, fill: 'var(--texto-sec)' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--texto-sec)' }} axisLine={false} tickLine={false} />
          <Tooltip
            cursor={{ fill: 'var(--cinza)' }}
            contentStyle={{ background: 'var(--cartao)', border: '1px solid var(--contorno)', borderRadius: 10, color: 'var(--texto)' }}
            labelFormatter={(h) => `Das ${h}h às ${Number(h) + 1}h`}
            formatter={(v) => [`${v}`, 'Entradas']}
          />
          <Bar dataKey="qtd" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {dados.map((d) => (
              <Cell key={d.hora} fill={d.hora === pico ? 'var(--limao)' : 'var(--barra)'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
