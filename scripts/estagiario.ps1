# Estagiario em espera. O microfone abre so no atalho Ctrl+Alt+Espaco.
param([string]$Url = 'http://127.0.0.1:4300')

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class EstagiarioHotkey {
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool UnregisterHotKey(IntPtr hWnd, int id);
    [DllImport("user32.dll")]
    public static extern int GetMessage(ref MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);
    [StructLayout(LayoutKind.Sequential)]
    public struct MSG {
        public IntPtr hwnd;
        public uint message;
        public UIntPtr wParam;
        public IntPtr lParam;
        public uint time;
        public int ptX;
        public int ptY;
    }
}
'@

function Send-Planner([hashtable]$Body) {
    $json = $Body | ConvertTo-Json -Compress -Depth 5
    $bytes = [Text.Encoding]::UTF8.GetBytes($json)
    return Invoke-RestMethod -Uri "$Url/api/planner" -Method Post -ContentType 'application/json; charset=utf-8' -Body $bytes
}

function Speak([string]$Text) {
    if (-not $Text) { return }
    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    try { $synth.Speak($Text) } finally { $synth.Dispose() }
}

function Listen-Once {
    try { Send-Planner @{ action = 'espera'; estado = 'ouvindo' } | Out-Null } catch { Write-Host "Escritorio fora do ar em $Url" }
    $engine = $null
    $texto = ''
    try {
        $culture = [Globalization.CultureInfo]::CurrentCulture
        try { $culture = [Globalization.CultureInfo]::GetCultureInfo('pt-BR') } catch {}
        try { $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($culture) }
        catch { $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine }
        $engine.SetInputToDefaultAudioDevice()
        $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
        $engine.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(1200)
        $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(8)
        $ouvido = $engine.Recognize()
        if ($ouvido) { $texto = [string]$ouvido.Text }
    } catch {
        Write-Host "Nao foi possivel abrir o microfone: $($_.Exception.Message)"
    } finally {
        if ($engine) { $engine.Dispose() }
        try { Send-Planner @{ action = 'espera'; estado = 'em-espera' } | Out-Null } catch {}
    }
    if (-not $texto) {
        Speak 'Nao ouvi. Microfone fechado.'
        return
    }
    try {
        $resposta = Send-Planner @{ action = 'ouvir'; texto = $texto }
        if ($resposta.fala) { Speak ([string]$resposta.fala) }
    } catch {
        Speak 'Nao consegui anotar a demanda.'
        Write-Host $_.Exception.Message
    }
}

if (-not [EstagiarioHotkey]::RegisterHotKey([IntPtr]::Zero, 1, 3, 0x20)) {
    Write-Host 'O atalho Ctrl+Alt+Espaco ja esta em uso.'
    exit 1
}

Write-Host "Estagiario em espera. Atalho Ctrl+Alt+Espaco. Escritorio $Url. Microfone fechado."
$msg = New-Object EstagiarioHotkey+MSG
try {
    while ([EstagiarioHotkey]::GetMessage([ref]$msg, [IntPtr]::Zero, 0, 0) -gt 0) {
        if ($msg.message -eq 0x0312) { Listen-Once }
    }
} finally {
    [EstagiarioHotkey]::UnregisterHotKey([IntPtr]::Zero, 1) | Out-Null
}
