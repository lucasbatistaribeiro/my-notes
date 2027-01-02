/** As janelas de uma base: filtros, ordem e colunas. */
import { type ReactNode, useId, useRef, useState } from 'react'
import { parseMoment } from '../timeline/dates'
import { Dialog } from '../ui/Dialog'
import { IconButton } from '../ui/IconButton'
import { CloseIcon, PlusIcon } from '../ui/icons'
import { Hint, Problem } from '../ui/messages'
import { NewProperty, PropertyIcon } from '../ui/PropertyInput'
import { type PropertyType, TYPES } from '../vault/properties'
import type { Sort } from './base-doc'
import { formatNumber, fromPercent, MAX_DECIMALS, NUMBER_STYLES, type NumberFormat, type NumberStyle, PLAIN, toPercent } from './number-format'
import { type Condition, type Filter, type Group, type Join, type Kind, needsValue, type Operator, OPERATORS, read, readCondition, writeCondition } from './filters'

export interface Column {
  id: string
  label: string
  type: PropertyType
}
interface Known {
  columns: Column[]
  kindOf(id: string): Kind
  valuesOf(id: string): string[]
  /** 0.25 aparece como 25%, e é assim que se digita. */
  isPercent(id: string): boolean
  isYear(id: string): boolean
}

const JOINS: Record<Join, string> = { and: 'Todas as condições', or: 'Qualquer uma das condições', not: 'Nenhuma das condições' }

export const Choice = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange(value: T): void }) => (
  <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value as T)}>
    {options.map(([value, text]) => (
      <option key={value} value={value}>
        {text}
      </option>
    ))}
  </select>
)
const Add = ({ children, onClick }: { children: ReactNode; onClick(): void }) => (
  <button className="labeled muted" onClick={onClick}>
    <PlusIcon />
    {children}
  </button>
)
const Remove = ({ onClick }: { onClick(): void }) => (
  <IconButton label="Tirar" onClick={onClick}>
    <CloseIcon />
  </IconButton>
)
const optionsOf = (columns: Column[], id: string): [string, string][] => [
  ...columns.map(({ id, label }): [string, string] => [id, label]),
  ...(columns.some((column) => column.id === id) ? [] : [[id, id.slice(id.indexOf('.') + 1)] as [string, string]])
]

interface Row {
  key: number
  /** O que vai para o arquivo. null enquanto falta o valor. */
  item: Filter | null
  /** null: só dá para mudar como texto. */
  condition: Condition | null
}
let keys = 0

function toRow(item: Filter, { kindOf }: Known): Row {
  const condition = typeof item === 'string' ? readCondition(item) : null
  return { key: keys++, item, condition: condition && OPERATORS[kindOf(condition.id)][condition.op] ? condition : null }
}

/** Aceita 4000 a.C. e guarda o número. Enquanto não dá para entender, a condição fica incompleta. */
function YearField({ value, onChange }: { value: string; onChange(value: string): void }) {
  const [text, setText] = useState(value === '' ? '' : formatNumber(Number(value), { style: 'year', decimals: null }))
  return (
    <input
      aria-label="Valor"
      placeholder="Como 4000 a.C."
      spellCheck={false}
      value={text}
      onChange={({ target }) => {
        setText(target.value)
        onChange(String(parseMoment(target.value)?.year ?? ''))
      }}
    />
  )
}

function ConditionFields({ condition, known, onChange }: { condition: Condition; known: Known; onChange(condition: Condition): void }) {
  const list = useId()
  const { id, op, value } = condition
  const kind = known.kindOf(id)
  // Uma data com hora não cabe no campo de data.
  const percent = kind === 'number' && known.isPercent(id) && value !== '' && Number.isFinite(Number(value))
  const type = kind === 'number' ? 'number' : kind === 'date' && /^(\d{4}-\d{2}-\d{2})?$/.test(value) ? 'date' : 'text'
  return (
    <>
      <Choice
        label="Propriedade"
        value={id}
        options={optionsOf(known.columns, id)}
        onChange={(next) => {
          const same = known.kindOf(next) === kind
          onChange({ id: next, op: same ? op : (Object.keys(OPERATORS[known.kindOf(next)])[0] as Operator), value: same ? value : '' })
        }}
      />
      <Choice label="Condição" value={op} options={Object.entries(OPERATORS[kind]) as [Operator, string][]} onChange={(op) => onChange({ ...condition, op })} />
      {needsValue(op) && (
        <>
          {kind === 'number' && known.isYear(id) ? (
            <YearField key={id} value={value} onChange={(value) => onChange({ ...condition, value })} />
          ) : (
          <input
            aria-label="Valor"
            type={type}
            step="any"
            list={type === 'text' ? list : undefined}
            placeholder="Valor"
            // Como número, "1," e "1,0" não são reescritos enquanto se digita.
            value={percent ? toPercent(Number(value)) : value}
            onChange={({ target: { value } }) => onChange({ ...condition, value: kind === 'number' && known.isPercent(id) && value !== '' ? String(fromPercent(Number(value))) : value })}
          />
          )}
          {kind === 'number' && known.isPercent(id) && <span>%</span>}
          {type === 'text' && (
            <datalist id={list}>
              {known.valuesOf(id).map((text) => (
                <option key={text} value={text} />
              ))}
            </datalist>
          )}
        </>
      )}
    </>
  )
}

/** As linhas são desta janela. Só as completas vão para o arquivo. */
function GroupEditor({ group, known, onChange }: { group: Group; known: Known; onChange(group: Group): void }) {
  const [join, setJoin] = useState(group.join)
  const [rows, setRows] = useState(() => group.items.map((item) => toRow(item, known)))
  const change = (rows: Row[], next = join) => {
    setRows(rows)
    setJoin(next)
    onChange({ join: next, items: rows.flatMap(({ item }) => (item === null ? [] : [item])) })
  }
  const put = (row: Row) => change(rows.map((old) => (old.key === row.key ? row : old)))
  return (
    <div className="base-rules">
      {/* Com "nenhuma", uma condição só já vale ao contrário. */}
      {(rows.length > 1 || (rows.length > 0 && join === 'not')) && <Choice label="Como juntar" value={join} options={Object.entries(JOINS) as [Join, string][]} onChange={(next) => change(rows, next)} />}
      {rows.map((row) => {
        const { item, condition } = row
        const error = !condition && typeof item === 'string' ? read(item) : null
        return (
          <div key={row.key} className="base-rule">
            {condition ? (
              <ConditionFields
                condition={condition}
                known={known}
                onChange={(next) => put({ ...row, condition: next, item: needsValue(next.op) && !next.value.trim() ? null : writeCondition(next, known.kindOf(next.id)) })}
              />
            ) : item !== null && typeof item !== 'string' ? (
              <span className="muted">
                Um grupo com {item.items.length} {item.items.length === 1 ? 'condição' : 'condições'}, que só pode ser mudado no arquivo
              </span>
            ) : (
              <input className="base-code" aria-label="Expressão" spellCheck={false} value={item ?? ''} onChange={(event) => put({ ...row, item: event.target.value })} />
            )}
            <Remove onClick={() => change(rows.filter((old) => old !== row))} />
            {error instanceof Error && <Problem>{error.message}.</Problem>}
          </div>
        )
      })}
      <Add
        onClick={() => {
          const id = (known.columns.find(({ id }) => id.startsWith('note.')) ?? known.columns[0]).id
          const op = Object.keys(OPERATORS[known.kindOf(id)])[0] as Operator
          const condition = { id, op, value: '' }
          change([...rows, { key: keys++, condition, item: needsValue(op) ? null : writeCondition(condition, known.kindOf(id)) }])
        }}
      >
        Adicionar condição
      </Add>
    </div>
  )
}

interface FilterProps extends Known {
  /** Os filtros desta visualização. */
  own: Group
  /** Os que valem para todas as visualizações da base, sem contar a origem. */
  shared: Group
  onOwn(group: Group): void
  /** before: o que esta janela tinha escrito antes. */
  onShared(group: Group, before: Group): void
  under: string
  onClose(): void
}

export function FilterDialog({ own, shared, onOwn, onShared, under, onClose, ...known }: FilterProps) {
  // Continua na tela mesmo que a última condição seja tirada.
  const [both] = useState(shared.items.length > 0)
  const written = useRef(shared)
  return (
    <Dialog title="Filtrar" under={under} onClose={onClose}>
      <div className="base-dialog">
        {both && <h3>Só nesta visualização</h3>}
        <GroupEditor group={own} known={known} onChange={onOwn} />
        {both && (
          <>
            <h3>Em toda a base</h3>
            <GroupEditor
              group={shared}
              known={known}
              onChange={(group) => {
                onShared(group, written.current)
                written.current = group
              }}
            />
          </>
        )}
      </div>
    </Dialog>
  )
}

export function SortDialog({ sort, columns, under, onChange, onClose }: { sort: Sort[]; columns: Column[]; under: string; onChange(sort: Sort[]): void; onClose(): void }) {
  const free = columns.find(({ id }) => !sort.some((item) => item.id === id))
  return (
    <Dialog title="Ordenar" under={under} onClose={onClose}>
      <div className="base-dialog base-rules">
        {!sort.length && <Hint>As páginas estão em ordem de nome.</Hint>}
        {sort.map((item, i) => (
          <div key={item.id} className="base-rule">
            <Choice
              label={i ? 'Depois por' : 'Ordenar por'}
              value={item.id}
              options={optionsOf(columns, item.id).filter(([id]) => id === item.id || !sort.some((other) => other.id === id))}
              onChange={(id) => onChange(sort.with(i, { ...item, id }))}
            />
            <Choice
              label="Direção"
              value={item.down ? 'down' : 'up'}
              options={[
                ['up', 'Crescente'],
                ['down', 'Decrescente']
              ]}
              onChange={(way) => onChange(sort.with(i, { ...item, down: way === 'down' }))}
            />
            <Remove onClick={() => onChange(sort.toSpliced(i, 1))} />
          </div>
        ))}
        {free && <Add onClick={() => onChange([...sort, { id: free.id, down: false }])}>Adicionar ordem</Add>}
      </div>
    </Dialog>
  )
}

interface ShowProps {
  shown: string[]
  /** As que esta base usa ou já usou. */
  columns: Column[]
  /** Uma tabela sem colunas não teria o que mostrar. Um card sempre tem o nome. */
  required: boolean
  onToggle(id: string, show: boolean): void
  under: string
  onClose(): void
}

/** Mostra e oculta colunas. Nenhum valor é apagado. */
export const ShowDialog = ({ shown, columns, required, onToggle, under, onClose }: ShowProps) => (
  <Dialog title="Exibir" under={under} onClose={onClose}>
    <div className="base-dialog base-shown">
      {columns.map(({ id, label, type }) => (
        <label key={id} className="base-choice">
          <input type="checkbox" checked={shown.includes(id)} disabled={required && shown.length === 1 && shown[0] === id} onChange={(event) => onToggle(id, event.target.checked)} />
          <PropertyIcon name={id.slice(id.indexOf('.') + 1)} type={type} />
          <span className="ellipsis">{label}</span>
          {id.startsWith('formula.') && <small className="muted">fórmula</small>}
        </label>
      ))}
    </div>
  </Dialog>
)

interface NewProps {
  type: PropertyType
  shown: string[]
  columns: Column[]
  onAdd(key: string, type: PropertyType, format?: NumberFormat): void
  onClose(): void
}

const DECIMALS: [string, string][] = [['', 'Automático'], ...Array.from({ length: MAX_DECIMALS + 1 }, (_, i): [string, string] => [String(i), String(i)])]

/** sample: um número da coluna, para o exemplo ser de verdade. */
function FormatFields({ format, sample, onChange }: { format: NumberFormat; sample?: number; onChange(format: NumberFormat): void }) {
  const value = sample ?? (format.style === 'percent' ? 0.25 : format.style === 'year' ? -4000 : 1500)
  return (
    <div className="base-format">
      <label>
        <span>Formato</span>
        <Choice label="Formato" value={format.style} options={Object.entries(NUMBER_STYLES) as [NumberStyle, string][]} onChange={(style) => onChange({ style, decimals: style === 'year' ? null : format.decimals })} />
      </label>
      {format.style !== 'year' && (
        <label>
          <span>Casas decimais</span>
          <Choice label="Casas decimais" value={String(format.decimals ?? '')} options={DECIMALS} onChange={(text) => onChange({ ...format, decimals: text === '' ? null : Number(text) })} />
        </label>
      )}
      <p className="muted" role="status">
        Aparece como <strong>{formatNumber(value, format)}</strong>
        {format.style === 'percent' && '. Digite 25 para ter 25%'}
        {format.style === 'year' && '. Digite 4000 a.C. ou, numa data aproximada, c. 1300'}
      </p>
    </div>
  )
}

interface FormatProps {
  label: string
  format: NumberFormat
  /** Os números que a coluna tem hoje. */
  values: number[]
  /** Quantas páginas mudam se os números forem divididos por 100. null numa fórmula, que não é de nenhuma página. */
  pages: number | null
  onSave(format: NumberFormat, divide: boolean): void
  onClose(): void
}

/** Muda só como os números aparecem, a não ser que a pessoa peça a divisão. */
export function FormatDialog({ label, format: before, values, pages, onSave, onClose }: FormatProps) {
  const [format, setFormat] = useState(before)
  const [divide, setDivide] = useState(false)
  const large = values.find((value) => Math.abs(value) > 1)
  const offers = format.style === 'percent' && large !== undefined && pages !== null
  const shown = large ?? values.find((value) => value !== 0)
  return (
    <Dialog title={`Formato de ${label}`} onClose={onClose}>
      <div className="base-dialog">
        <FormatFields format={format} sample={shown === undefined ? undefined : offers && divide ? fromPercent(shown) : shown} onChange={setFormat} />
        {offers && (
          <>
            <Hint>
              Há números maiores que 1, e {formatNumber(large, PLAIN)} aparece como {formatNumber(large, { style: 'percent', decimals: null })}. Se a ideia era {formatNumber(fromPercent(large), { style: 'percent', decimals: null })}, divida por 100.
            </Hint>
            <label className="base-choice">
              <input type="checkbox" checked={divide} onChange={(event) => setDivide(event.target.checked)} />
              <span>
                Dividir por 100 os números de {pages} {pages === 1 ? 'página' : 'páginas'}
              </span>
            </label>
          </>
        )}
      </div>
      <div className="base-foot">
        <span role="status" />
        <button className="primary" onClick={() => onSave(format, offers && divide)}>
          Salvar
        </button>
      </div>
    </Dialog>
  )
}

/** A propriedade é um tipo. O nome, e o sentido dele, são de quem cria. */
export function NewPropertyDialog({ type, shown, columns, onAdd, onClose }: NewProps) {
  const [format, setFormat] = useState(PLAIN)
  const keys = (columns: Column[]) => columns.flatMap(({ id }) => (id.startsWith('note.') ? [id.slice(5)] : []))
  return (
    <Dialog title={`Nova propriedade: ${TYPES[type]}`} onClose={onClose}>
      <div className="base-dialog">
        <NewProperty
          fixed={type}
          taken={keys(columns.filter(({ id }) => shown.includes(id)))}
          names={keys(columns.filter((column) => column.type === type && !shown.includes(column.id)))}
          onAdd={(key) => {
            const kind = columns.find(({ id }) => id === `note.${key}`)?.type ?? type
            onAdd(key, kind, kind === 'number' ? format : undefined)
            onClose()
          }}
          onClose={onClose}
        />
        {type === 'number' && <FormatFields format={format} onChange={setFormat} />}
      </div>
    </Dialog>
  )
}
