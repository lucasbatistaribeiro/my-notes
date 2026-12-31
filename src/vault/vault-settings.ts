/** Configurações que valem para um cofre, em qualquer aparelho. Ficam em .mynotes/settings.json. */
import { nameProblem } from './names'
import type { SavedLists } from './property-lists'

export const FONTS = {
  padrao: { label: 'Padrão', css: "'Segoe UI', system-ui, sans-serif" },
  serifa: { label: 'Com serifa', css: "Georgia, 'Times New Roman', serif" },
  mono: { label: 'Monoespaçada', css: 'var(--mono)' }
}
/** Com 48px de cada lado, onde ficam o + e a alça. */
export const WIDTHS = {
  estreita: { label: 'Estreita', css: 'var(--note-narrow)' },
  normal: { label: 'Normal', css: 'var(--note-normal)' },
  larga: { label: 'Larga', css: 'var(--note-wide)' },
  total: { label: 'Toda a janela', css: 'none' }
}

export const SPELLING = {
  off: { label: 'Não verificar', languages: [] },
  pt: { label: 'Português', languages: ['pt-BR'] },
  en: { label: 'Inglês', languages: ['en-US'] },
  both: { label: 'Português e inglês', languages: ['pt-BR', 'en-US'] }
}

export const THEMES = { system: 'Igual ao Windows', light: 'Claro', dark: 'Escuro' }
export type Theme = keyof typeof THEMES

export interface VaultSettings {
  /** null, nestes dois: nada foi escolhido no cofre, e vale a última escolha deste computador. */
  theme: Theme | null
  hideCovers: boolean | null
  /** Vazio: a raiz do cofre. */
  attachmentsFolder: string
  /** Separar os anexos em subpastas por tipo. */
  organizeAttachments: boolean
  /** null: na pasta em uso. Vazio: a raiz do cofre. */
  newNotesFolder: string | null
  /** Atualizar os links ao renomear ou mover. */
  updateLinks: boolean
  font: keyof typeof FONTS
  lineWidth: keyof typeof WIDTHS
  spelling: keyof typeof SPELLING
  /** As opções que a pessoa criou para as propriedades do tipo lista. */
  propertyLists: SavedLists
}

export const DEFAULTS: VaultSettings = {
  theme: null,
  hideCovers: null,
  attachmentsFolder: 'Anexos',
  organizeAttachments: true,
  newNotesFolder: null,
  updateLinks: true,
  font: 'padrao',
  lineWidth: 'normal',
  spelling: 'off',
  propertyLists: {}
}

/** O motivo de um caminho não servir como pasta, ou null. */
export function folderProblem(path: string): string | null {
  if (!path) return null
  for (const part of path.split('/')) {
    const problem = nameProblem(part)
    if (problem) return part ? problem : 'Escreva o caminho como Pasta/Outra pasta.'
  }
  return null
}

const VALID: { [K in keyof VaultSettings]: (value: unknown) => boolean } = {
  theme: (value) => typeof value === 'string' && Object.hasOwn(THEMES, value),
  hideCovers: (value) => typeof value === 'boolean',
  attachmentsFolder: (value) => typeof value === 'string' && !folderProblem(value),
  organizeAttachments: (value) => typeof value === 'boolean',
  newNotesFolder: (value) => value === null || (typeof value === 'string' && !folderProblem(value)),
  updateLinks: (value) => typeof value === 'boolean',
  font: (value) => typeof value === 'string' && Object.hasOwn(FONTS, value),
  lineWidth: (value) => typeof value === 'string' && Object.hasOwn(WIDTHS, value),
  spelling: (value) => typeof value === 'string' && Object.hasOwn(SPELLING, value),
  propertyLists: (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Só os campos conhecidos e com valores válidos. */
export function validSettings(saved: unknown): Partial<VaultSettings> {
  if (typeof saved !== 'object' || !saved) return {}
  return Object.fromEntries(Object.entries(saved).filter(([key, value]) => Object.hasOwn(VALID, key) && VALID[key as keyof VaultSettings](value)))
}
