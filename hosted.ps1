$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:PRIDE_RELAY = 'true'
$env:LOCAL_SERVAL = 'false'
$env:HOST = '127.0.0.1'
if (!$env:PORT) { $env:PORT = '4327' }
# Match the OS network settings used by other clients on this workstation.
$gateway = [Uri]'https://ai-gateway.kilo.ai'
$systemProxy = [Net.WebRequest]::DefaultWebProxy.GetProxy($gateway)
if (!$env:KILO_HTTPS_PROXY -and $systemProxy -and $systemProxy -ne $gateway) {
  $env:KILO_HTTPS_PROXY = $systemProxy.AbsoluteUri
}
node --env-file-if-exists=.env server/main.js
