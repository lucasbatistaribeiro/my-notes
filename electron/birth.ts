/** Muda a data de criação de arquivos e pastas. O Node só sabe lê-la, e o PowerShell vem com o Windows. */
import { spawn } from 'node:child_process'
import { join } from 'node:path'

const SCRIPT =
  "$start = [DateTime]::new(1970, 1, 1, 0, 0, 0, [DateTimeKind]::Utc); while ($null -ne ($line = [Console]::In.ReadLine())) { try { $time, $path = $line.Split(' '); [IO.Directory]::SetCreationTimeUtc([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($path)), $start.AddMilliseconds([double]$time)) } catch {} }"

/** Recebe caminhos completos. Se não der, os arquivos ficam com a data que têm: ela não vale um erro. */
export function setBirths(times: Iterable<readonly [string, number]>): Promise<void> {
  return new Promise((done) => {
    const shell = spawn(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
      windowsHide: true,
      stdio: ['pipe', 'ignore', 'ignore'],
      timeout: 60_000
    })
    shell.on('error', () => done())
    shell.on('close', () => done())
    shell.stdin.on('error', () => {})
    shell.stdin.end([...times].map(([path, born]) => `${Math.round(born)} ${Buffer.from(path).toString('base64')}\n`).join(''))
  })
}
