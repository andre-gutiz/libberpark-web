# Teste HTTP da funcao receber-eventos (W2)
#
# Como rodar (PowerShell, na pasta do projeto C:\Users\andre\LibberPark):
#   powershell -ExecutionPolicy Bypass -File scripts\testar-receber-eventos.ps1
#
# Le a URL, o serial e a chave do terminal de teste no arquivo .env.
# Pode rodar quantas vezes quiser: os eventos tem ids fixos, entao
# a partir da segunda vez ele tambem testa o reenvio (nada duplica).
# (Arquivo sem acentos de proposito: o PowerShell 5.1 le .ps1 como ANSI.)

$ErrorActionPreference = 'Stop'

$raiz = Split-Path -Parent $PSScriptRoot
$arquivoEnv = Join-Path $raiz '.env'
if (-not (Test-Path $arquivoEnv)) {
    Write-Host "Arquivo .env nao encontrado em $raiz (veja .env.example)" -ForegroundColor Red
    exit 1
}
$cfg = @{}
Get-Content $arquivoEnv | ForEach-Object {
    if ($_ -match '^\s*([A-Z_]+)\s*=\s*(.*?)\s*$') { $cfg[$matches[1]] = $matches[2] }
}
$url    = $cfg['LIBBERPARK_URL'].TrimEnd('/') + '/functions/v1/receber-eventos'
$serial = $cfg['TERMINAL_TESTE_SERIAL']
$chave  = $cfg['TERMINAL_TESTE_CHAVE']
if (-not $serial -or -not $chave) {
    Write-Host 'Preencha TERMINAL_TESTE_SERIAL e TERMINAL_TESTE_CHAVE no .env' -ForegroundColor Red
    exit 1
}

$script:falhas = 0

function Enviar($metodo, $cabecalhos, $corpo) {
    $params = @{ Uri = $url; Method = $metodo; Headers = $cabecalhos; UseBasicParsing = $true }
    if ($null -ne $corpo) {
        $params.Body = [Text.Encoding]::UTF8.GetBytes($corpo)
        $params.ContentType = 'application/json; charset=utf-8'
    }
    try {
        $r = Invoke-WebRequest @params
        return @{ Status = [int]$r.StatusCode; Json = ($r.Content | ConvertFrom-Json) }
    } catch [System.Net.WebException] {
        $resp = $_.Exception.Response
        if ($null -eq $resp) { throw }
        $texto = (New-Object IO.StreamReader($resp.GetResponseStream())).ReadToEnd()
        $json = $null
        try { $json = $texto | ConvertFrom-Json } catch {}
        return @{ Status = [int]$resp.StatusCode; Json = $json }
    }
}

function Conferir($descricao, $ok) {
    if ($ok) {
        Write-Host "[ok] $descricao" -ForegroundColor Green
    } else {
        Write-Host "[FALHOU] $descricao" -ForegroundColor Red
        $script:falhas++
    }
}

function Evento($id, $tipo, $dados) {
    return [ordered]@{
        id         = "$serial-$id"
        tipo       = $tipo
        versao     = 1
        ocorridoEm = '2026-11-29T18:00:00Z'
        terminal   = $serial
        dados      = $dados
    }
}

$auth = @{ 'X-Terminal-Serial' = $serial; 'X-Terminal-Chave' = $chave }

Write-Host "Testando $url" -ForegroundColor Cyan

# 1. Metodo errado
$r = Enviar 'GET' $auth $null
Conferir "GET recusado (status $($r.Status), esperado 405)" ($r.Status -eq 405)

# 2. Sem cabecalhos
$r = Enviar 'POST' @{} '{"eventos":[]}'
Conferir "sem serial/chave recusado (status $($r.Status), esperado 401)" ($r.Status -eq 401)

# 3. Chave errada
$r = Enviar 'POST' @{ 'X-Terminal-Serial' = $serial; 'X-Terminal-Chave' = 'chave-errada' } '{"eventos":[]}'
Conferir "chave errada recusada (status $($r.Status), esperado 401)" ($r.Status -eq 401)

# 4. JSON quebrado
$r = Enviar 'POST' $auth '{"eventos": [ isto nao e json'
Conferir "JSON invalido recusado (status $($r.Status), esperado 400)" ($r.Status -eq 400)

# 5. Lote bom: entrada, saida, entrada sem saida (fica no patio) e status
$lote = @{ eventos = @(
    (Evento 'ENTRADA-1' 'ENTRADA_REGISTRADA' ([ordered]@{
        ticket = 1; placa = 'ABC1D23'; tipoVeiculo = 'CARRO'; entradaEm = '2026-11-29T15:12:08Z' })),
    (Evento 'SAIDA-1' 'SAIDA_REGISTRADA' ([ordered]@{
        ticket = 1; placa = 'ABC1D23'; tipoVeiculo = 'CARRO'; entradaEm = '2026-11-29T15:12:08Z'
        saidaEm = '2026-11-29T18:05:10Z'; valorCentavos = 1800; forma = 'CREDITO'
        idTransacao = '000123456789'; confirmadoGerente = $false })),
    (Evento 'ENTRADA-2' 'ENTRADA_REGISTRADA' ([ordered]@{
        ticket = 2; placa = 'MOT0A12'; tipoVeiculo = 'MOTO'; entradaEm = '2026-11-29T17:40:00Z' })),
    (Evento 'STATUS-202611291800' 'TERMINAL_STATUS' ([ordered]@{
        versaoApp = 'teste-http'; ambiente = 'hml'; veiculosNoPatio = 1 }))
) } | ConvertTo-Json -Depth 6 -Compress

$r = Enviar 'POST' $auth $lote
Conferir "lote com 4 eventos aceito (status $($r.Status), aceitos $(@($r.Json.aceitos).Count), recusados $(@($r.Json.recusados).Count))" `
    ($r.Status -eq 200 -and @($r.Json.aceitos).Count -eq 4 -and @($r.Json.recusados).Count -eq 0)

# 6. Mesmo lote de novo: tudo volta como aceito
$r = Enviar 'POST' $auth $lote
Conferir "reenvio do mesmo lote volta aceito (aceitos $(@($r.Json.aceitos).Count))" `
    ($r.Status -eq 200 -and @($r.Json.aceitos).Count -eq 4)

# 7. Evento invalido: valor negativo
$ruim = @{ eventos = @(
    (Evento 'SAIDA-3' 'SAIDA_REGISTRADA' ([ordered]@{
        ticket = 3; placa = 'AAA1A11'; tipoVeiculo = 'CARRO'; entradaEm = '2026-11-29T15:00:00Z'
        saidaEm = '2026-11-29T16:00:00Z'; valorCentavos = -100; forma = 'PIX' }))
) } | ConvertTo-Json -Depth 6 -Compress
$r = Enviar 'POST' $auth $ruim
$motivo = @($r.Json.recusados)[0].motivo
Conferir "valor negativo recusado (motivo: $motivo)" `
    ($r.Status -eq 200 -and @($r.Json.recusados).Count -eq 1 -and @($r.Json.aceitos).Count -eq 0)

Write-Host ''
if ($script:falhas -eq 0) {
    Write-Host 'Todos os testes passaram.' -ForegroundColor Green
} else {
    Write-Host "$($script:falhas) teste(s) falharam." -ForegroundColor Red
    exit 1
}
