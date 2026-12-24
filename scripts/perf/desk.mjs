// The desktop, for filming the real screen (Windows): how long the keyboard and mouse have
// been idle, which program's window is in front, and bringing a window to the front.
// One PowerShell process is kept running and asked by line, so a question costs nothing
// that could disturb a measurement.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = String.raw`
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Desk {
  [StructLayout(LayoutKind.Sequential)] public struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int cmd);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  public static uint IdleMs() { var i = new LASTINPUTINFO(); i.cbSize = (uint)Marshal.SizeOf(i); GetLastInputInfo(ref i); return (uint)Environment.TickCount - i.dwTime; }
  public static uint FrontPid() { uint p; GetWindowThreadProcessId(GetForegroundWindow(), out p); return p; }
  // (Windows lets a program take the front only after input of its own: a tap of a key that does nothing.)
  public static bool Front(IntPtr h) { keybd_event(0x87, 0, 0, UIntPtr.Zero); keybd_event(0x87, 0, 2, UIntPtr.Zero); if (IsIconic(h)) ShowWindow(h, 9); return SetForegroundWindow(h); }
}
"@
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $part = $line.Split(' ')
  if ($part[0] -eq 'q') { [Console]::Out.WriteLine(("{0} {1} {2}" -f [Desk]::IdleMs(), [Desk]::FrontPid(), [Desk]::GetForegroundWindow())) }
  elseif ($part[0] -eq 'f') {
    $h = (Get-Process -Id ([int]$part[1]) -ErrorAction SilentlyContinue).MainWindowHandle
    if ($h -and $h -ne 0) { [Console]::Out.WriteLine([Desk]::Front($h)) } else { [Console]::Out.WriteLine('False') }
  }
  elseif ($part[0] -eq 'h') { [Console]::Out.WriteLine([Desk]::Front([IntPtr][long]$part[1])) }
}
`;

export function desk() {
  const file = join(mkdtempSync(join(tmpdir(), 'desk-')), 'desk.ps1');
  writeFileSync(file, SCRIPT);
  const child = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file], { stdio: ['pipe', 'pipe', 'ignore'] });
  let buffer = '';
  const waiting = [];
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    for (;;) {
      const at = buffer.indexOf('\n');
      if (at < 0) break;
      const line = buffer.slice(0, at).trim();
      buffer = buffer.slice(at + 1);
      if (line) waiting.shift()?.(line);
    }
  });
  const ask = (line) => new Promise((done) => { waiting.push(done); child.stdin.write(`${line}\n`); });
  return {
    /** { idleMs, frontPid, frontWindow }: the time since the last key or mouse input, and the window in front. */
    async look() { const [idleMs, frontPid, frontWindow] = (await ask('q')).split(' '); return { idleMs: Number(idleMs), frontPid: Number(frontPid), frontWindow }; },
    /** Brings the main window of the process `pid` to the front. */
    async front(pid) { return (await ask(`f ${pid}`)) === 'True'; },
    /** Brings back a window that look() reported. */
    async restore(window) { return (await ask(`h ${window}`)) === 'True'; },
    close() { child.stdin.end(); },
  };
}
