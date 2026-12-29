import { type ReactNode, useEffect, useState } from 'react'
import { ProgressBar } from '../ui/ProgressBar'
import { platform, type Theme, type UpdateState, type VaultsHome } from '../platform'
import { DEFAULTS, FONTS, SPELLING, THEMES, type VaultSettings, WIDTHS } from '../vault/vault-settings'
import { PageDialog } from '../ui/Dialog'
import { BackIcon, CloudIcon, CommandIcon, EditIcon, FolderIcon, InfoIcon, QuickIcon, SunIcon, VaultIcon } from '../ui/icons'
import { Problem } from '../ui/messages'
import { CheckSetting, ChoiceSetting, Setting } from '../ui/Setting'
import { useSetting } from '../ui/settings'
import { plain, vaultName } from '../vault/names'
import { OrganizeAttachments } from './OrganizeAttachments'
import { OpenVaultCloud, RemoteVaults, type SyncInfo } from './CloudSettings'
import { ServerSetting } from './ServerSetting'
import { SHORTCUTS } from './shortcuts'
import { messageOf } from './use-workspace'

const RELEASES = 'https://github.com/lucasbatistaribeiro/my-notes/releases'

function updateText(update: UpdateState) {
  switch (update.step) {
    case 'off':
      return 'Só o app instalado se atualiza.'
    case 'checking':
      return 'Procurando…'
    case 'current':
      return 'Esta é a versão mais nova.'
    case 'downloading':
      return `Baixando a versão ${update.version}: ${update.percent}%`
    case 'ready':
      return `A versão ${update.version} está pronta. Ela entra quando o app fechar.`
    case 'error':
      return `Não deu para atualizar. ${update.message}`
    default:
      return ''
  }
}

const order = new Intl.Collator('pt-BR', { numeric: true })

const labels = <T extends string>(options: Record<T, { label: string }>) =>
  Object.fromEntries(Object.entries<{ label: string }>(options).map(([key, { label }]) => [key, label])) as Record<T, string>

interface Item {
  /** O que a busca procura, além do nome da seção. */
  text: string
  view: ReactNode
}
interface Section {
  id: string
  label: string
  icon: ReactNode
  /** Onde estas opções valem. */
  hint?: string
  groups: { title?: string; items: Item[] }[]
}

interface Props {
  vault: string
  folders: string[]
  settings: VaultSettings
  coversHidden: boolean
  update: UpdateState
  /** null: o cofre aberto é só deste computador. */
  sync: SyncInfo | null
  /** null: nenhuma cópia de conflito no cofre. */
  conflicts: ReactNode
  onInstall(): void
  onSettings(settings: VaultSettings): void
  /** Grava o que falta nas notas abertas. Falha se algo não puder ser gravado. */
  onSave(): Promise<void>
  onCoversHidden(hidden: boolean, onError: (error: unknown) => void): void
  onVaults(): void
  /** A pasta dos cofres mudou. */
  onHome(home: VaultsHome): void
  onLook(): void
  onClose(): void
}

/** As configurações, numa página sobre o app inteiro: as seções à esquerda e as opções à direita. */
export function SettingsPage({ vault, folders, settings, coversHidden, update, sync, conflicts, onInstall, onSettings, onSave, onCoversHidden, onVaults, onHome, onLook, onClose }: Props) {
  const [theme, setTheme] = useState<Theme | null>(null)
  const [version, setVersion] = useState('')
  const [autoUpdate, setAutoUpdate] = useState<boolean | null>(null)
  const [licenses, setLicenses] = useState<string | null>(null)
  const [home, setHome] = useState<VaultsHome | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  /** Volta na última seção usada. */
  const [saved, setCurrent] = useSetting<string>('secao-configuracoes', 'sobre')
  const fail = (error: unknown) => setError(messageOf(error))
  const attempt = (task: Promise<void>) => {
    setError('')
    task.catch(fail)
  }
  useEffect(() => {
    attempt(platform.version().then(setVersion))
    attempt(platform.autoUpdate().then(setAutoUpdate))
    attempt(platform.vaultsHome().then(setHome))
    // O arquivo pode ter mudado fora do app.
    attempt(platform.vaultSettings().then(onSettings))
  }, [onSettings])
  // O tema também muda pelo botão e quando o cofre muda em outro computador.
  useEffect(() => {
    platform.theme().then(setTheme, () => {})
  }, [settings])
  const change = (changes: Partial<VaultSettings>) => attempt(platform.saveVaultSettings(changes).then(onSettings))

  // A pasta escolhida aparece mesmo se ainda não existir: ela é criada no primeiro uso.
  const folderOptions = (...extra: (string | null)[]) =>
    [...new Set([...folders, ...extra])].filter((folder): folder is string => !!folder).sort(order.compare).map((folder) => (
      <option key={folder} value={`/${folder}`}>
        {folder}
      </option>
    ))

  const homeChanged = (next: VaultsHome) => {
    setHome(next)
    onHome(next)
  }
  const name = vaultName(vault)
  const inVault = `Estas opções valem para o cofre ${name}, em qualquer computador.`
  const sections: Section[] = [
    {
      id: 'sobre',
      label: 'Sobre',
      icon: <InfoIcon />,
      groups: [
        {
          items: [
            {
              text: 'versão procurar atualização novidades',
              view: (
                <div className="setting">
                  <div>
                    Versão {version}
                    <small role="status">{updateText(update)}</small>
                    {update.step === 'downloading' && <ProgressBar label={`Baixando a versão ${update.version}`} percent={update.percent} />}
                  </div>
                  <button onClick={() => window.open(RELEASES)}>Novidades</button>
                  {update.step === 'ready' ? (
                    <button onClick={onInstall}>Reiniciar e atualizar</button>
                  ) : (
                    <button disabled={!['idle', 'current', 'error'].includes(update.step)} onClick={() => attempt(platform.checkUpdates())}>
                      Procurar atualização
                    </button>
                  )}
                </div>
              )
            },
            ...(autoUpdate === null
              ? []
              : [
                  {
                    text: 'atualizar o app sozinho automática github',
                    view: (
                      <CheckSetting
                        label="Atualizar o app sozinho"
                        hint="Procura versões novas no GitHub e instala quando o app fecha. Vale só neste computador."
                        checked={autoUpdate}
                        onChange={(next) => attempt(platform.setAutoUpdate(next).then(setAutoUpdate))}
                      />
                    )
                  }
                ]),
            {
              text: 'licenças código aberto',
              view: (
                <div className="setting">
                  <div>
                    Licenças
                    <small>Os projetos de código aberto usados no app.</small>
                  </div>
                  <button onClick={() => attempt(platform.licenses().then(setLicenses))}>Ver licenças</button>
                </div>
              )
            }
          ]
        }
      ]
    },
    {
      id: 'aparencia',
      label: 'Aparência',
      icon: <SunIcon />,
      hint: inVault,
      groups: [
        {
          items: [
            ...(theme
              ? [
                  {
                    text: 'tema claro escuro windows',
                    view: <ChoiceSetting label="Tema" value={theme} options={THEMES} onChange={(next) => attempt(platform.setTheme(next).then(setTheme))} />
                  }
                ]
              : []),
            {
              text: 'fonte das notas letra serifa',
              view: <ChoiceSetting label="Fonte das notas" value={settings.font} options={labels(FONTS)} onChange={(font) => change({ font })} />
            },
            {
              text: 'ocultar capas imagem',
              view: (
                <CheckSetting
                  label="Ocultar capas"
                  hint="Esconde a capa em todas as páginas. A Imagem do Card não muda."
                  checked={coversHidden}
                  onChange={(hidden) => {
                    setError('')
                    onCoversHidden(hidden, fail)
                  }}
                />
              )
            }
          ]
        }
      ]
    },
    {
      id: 'editor',
      label: 'Editor',
      icon: <EditIcon />,
      hint: inVault,
      groups: [
        {
          items: [
            {
              text: 'largura do texto linha estreita larga',
              view: <ChoiceSetting label="Largura do texto" value={settings.lineWidth} options={labels(WIDTHS)} onChange={(lineWidth) => change({ lineWidth })} />
            },
            {
              text: 'verificar a ortografia dicionário idioma português inglês',
              view: (
                <ChoiceSetting
                  label="Verificar a ortografia"
                  hint="O dicionário pode ser baixado da internet. Com os dois idiomas, as sugestões vêm só em inglês."
                  value={settings.spelling}
                  options={labels(SPELLING)}
                  onChange={(spelling) => change({ spelling })}
                />
              )
            }
          ]
        }
      ]
    },
    {
      id: 'arquivos',
      label: 'Arquivos e links',
      icon: <FolderIcon />,
      hint: inVault,
      groups: [
        {
          items: [
            {
              text: 'criar notas novas pasta página',
              view: (
                <Setting label="Criar notas novas">
                  {(id) => (
                    <select
                      id={id}
                      value={settings.newNotesFolder === null ? 'here' : `/${settings.newNotesFolder}`}
                      onChange={(event) => change({ newNotesFolder: event.target.value === 'here' ? null : event.target.value.slice(1) })}
                    >
                      <option value="here">Na pasta em uso</option>
                      <option value="/">Raiz do cofre</option>
                      {folderOptions(settings.newNotesFolder)}
                    </select>
                  )}
                </Setting>
              )
            },
            {
              text: 'pasta de anexos imagens',
              view: (
                <Setting label="Pasta de anexos" hint="Vale para os próximos anexos. Os que já existem ficam onde estão.">
                  {(id) => (
                    <select id={id} value={`/${settings.attachmentsFolder}`} onChange={(event) => change({ attachmentsFolder: event.target.value.slice(1) })}>
                      <option value="/">Raiz do cofre</option>
                      {folderOptions(settings.attachmentsFolder, DEFAULTS.attachmentsFolder)}
                    </select>
                  )}
                </Setting>
              )
            },
            {
              text: 'organizar anexos em subpastas tipo imagens imgs pdf epub word videos powerpoint audio',
              view: (
                <CheckSetting
                  label="Organizar anexos em subpastas"
                  hint="Separa os próximos anexos por tipo: imgs, PDF, EPUB, word, videos, powerpoint e audio. Os outros tipos ficam direto na pasta."
                  checked={settings.organizeAttachments}
                  onChange={(organizeAttachments) => change({ organizeAttachments })}
                />
              )
            },
            ...(settings.organizeAttachments
              ? [{ text: 'organizar anexos que já existem antigos', view: <OrganizeAttachments key={settings.attachmentsFolder} folder={settings.attachmentsFolder} onSave={onSave} /> }]
              : []),
            {
              text: 'atualizar links renomear mover',
              view: (
                <CheckSetting
                  label="Atualizar links"
                  hint="Ao renomear ou mover, corrige os links nas outras notas."
                  checked={settings.updateLinks}
                  onChange={(updateLinks) => change({ updateLinks })}
                />
              )
            }
          ]
        }
      ]
    },
    {
      id: 'cofre',
      label: 'Cofres',
      icon: <VaultIcon />,
      groups: [
        {
          title: 'Pasta dos cofres',
          items: [
            {
              text: 'escolher a pasta mãe dos cofres mudar my notes',
              view: (
                <div className="setting">
                  <div>
                    {home ? <span className="path">{home.path}</span> : 'Nenhuma pasta escolhida'}
                    <small>
                      {home && !home.available ? 'Essa pasta não foi encontrada.' : 'Todos os cofres ficam nela: cada pasta dentro dela é um cofre, e os novos são criados lá. Vale só neste computador.'}
                    </small>
                  </div>
                  <button onClick={() => attempt(platform.pickVaultsHome(false).then((next) => void (next && homeChanged(next))))}>{home ? 'Mudar…' : 'Escolher…'}</button>
                </div>
              )
            }
          ]
        },
        {
          title: 'Cofre aberto',
          items: [
            {
              text: `pasta do cofre abrir ${vault}`,
              view: (
                <div className="setting">
                  <div>
                    {name}
                    <small className="path">{vault}</small>
                  </div>
                  <button onClick={() => attempt(platform.showVault())}>Abrir a pasta</button>
                </div>
              )
            },
            {
              text: 'aparência do cofre cor gradiente imagem quadrado',
              view: (
                <div className="setting">
                  <div>
                    Aparência do cofre
                    <small>O quadrado dele na barra lateral.</small>
                  </div>
                  <button onClick={onLook}>Mudar</button>
                </div>
              )
            },
            {
              text: 'trocar de cofre outros recentes',
              view: (
                <div className="setting">
                  <div>
                    Outros cofres
                    <small>Abrir ou criar outro cofre, ou tirar um da lista.</small>
                  </div>
                  <button onClick={onVaults}>Trocar de cofre</button>
                </div>
              )
            }
          ]
        }
      ]
    },
    ...(platform.canSync
      ? [
          {
            id: 'sincronizacao',
            label: 'Sincronização',
            icon: <CloudIcon />,
            hint: 'Opcional. Usa um servidor seu, e o app não vem com nenhum. Vale só neste computador.',
            groups: [
              { title: 'Servidor', items: [{ text: 'servidor vps nuvem endereço usuário senha conectar testar conexão', view: <ServerSetting /> }] },
              { title: 'Cofre aberto', items: [{ text: 'cofre aberto colocar na nuvem enviar deixar de sincronizar', view: <OpenVaultCloud sync={sync} /> }] },
              ...(conflicts ? [{ title: 'Versões em conflito', items: [{ text: 'versões em conflito cópias escolher', view: conflicts }] }] : []),
              { title: 'Cofres no servidor', items: [{ text: 'cofres no servidor baixar nuvem', view: <RemoteVaults /> }] }
            ]
          }
        ]
      : []),
    {
      id: 'atalhos',
      label: 'Atalhos',
      icon: <CommandIcon />,
      groups: SHORTCUTS.map(({ title, items }) => ({
        title,
        items: items.map(([label, keys]) => ({
          text: `${label} ${keys}`,
          view: (
            <div className="setting short">
              <div>{label}</div>
              <kbd>{keys}</kbd>
            </div>
          )
        }))
      }))
    }
  ]

  const words = plain(query).split(/\s+/).filter(Boolean)
  const current = sections.find((section) => section.id === saved) ?? sections[0]
  /** Com uma busca, as opções de todas as seções que têm as palavras. */
  const shown = !words.length
    ? [current]
    : sections.flatMap((section) => {
        const groups = section.groups
          .map((group) => ({ ...group, items: group.items.filter((item) => words.every((word) => plain(`${section.label} ${group.title ?? ''} ${item.text}`).includes(word))) }))
          .filter((group) => group.items.length)
        return groups.length ? [{ ...section, groups }] : []
      })

  return (
    <PageDialog title="Configurações" onClose={onClose}>
      <nav className="settings-menu" aria-label="Seções">
        <button className="labeled settings-close" onClick={onClose}>
          <BackIcon />
          Voltar ao app
        </button>
        <div className="settings-search">
          <QuickIcon />
          <input
            placeholder="Buscar configurações"
            aria-label="Buscar configurações"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setLicenses(null)
            }}
          />
        </div>
        {sections.map((section) => (
          <button
            key={section.id}
            className="labeled"
            aria-current={(!words.length && section === current) || undefined}
            onClick={() => {
              setCurrent(section.id)
              setQuery('')
              setLicenses(null)
              setError('')
            }}
          >
            {section.icon}
            <span className="ellipsis">{section.label}</span>
          </button>
        ))}
      </nav>
      {/* Outra seção começa do alto. */}
      <section className="settings-content" key={words.length ? 'busca' : current.id} aria-label="Opções">
        <div className="settings">
          {error && <Problem>{error}</Problem>}
          {licenses !== null ? (
            <>
              <button className="labeled back" onClick={() => setLicenses(null)}>
                <BackIcon />
                Voltar
              </button>
              <h2>Licenças</h2>
              <pre className="licenses" tabIndex={0}>
                {licenses}
              </pre>
            </>
          ) : (
            shown.map((section) => (
              <div key={section.id}>
                <h2>{section.label}</h2>
                {section.hint && <p className="hint">{section.hint}</p>}
                {section.groups.map((group, index) => (
                  <div key={group.title ?? index}>
                    {group.title && <h3>{group.title}</h3>}
                    <div className="setting-group">
                      {group.items.map((item) => (
                        <div key={item.text}>{item.view}</div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))
          )}
          {!shown.length && licenses === null && <p className="hint">Nada encontrado para “{query.trim()}”.</p>}
        </div>
      </section>
    </PageDialog>
  )
}
