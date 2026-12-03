$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!$Offline) {
 $env:LOCAL_SERVAL='false'
 $gateway=[uri]'https://ai-gateway.kilo.ai'
 $proxy=[Net.WebRequest]::DefaultWebProxy.GetProxy($gateway)
 if (!$env:KILO_HTTPS_PROXY -and $proxy -ne $gateway) { $env:KILO_HTTPS_PROXY=$proxy.AbsoluteUri }
 node --env-file-if-exists=.env server/main.js
 exit $LASTEXITCODE
}
$runtime = Join-Path $PSScriptRoot '../../work'
if (!(Test-Path "$runtime/llama/llama-server.exe") -or !(Test-Path "$runtime/qwen.gguf")) { throw 'See README.md for local model setup.' }
if (!(Test-NetConnection 127.0.0.1 -Port 4318 -InformationLevel Quiet -WarningAction SilentlyContinue)){
 Start-Process -FilePath "$runtime/llama/llama-server.exe" -WorkingDirectory $runtime -ArgumentList @('-m','qwen.gguf','--host','127.0.0.1','--port','4318','--ctx-size','8192','--parallel','1','--alias','pride-local','--threads','4') -WindowStyle Hidden
}
$visionDir=if ($env:PRIDE_VISION_DIR) { $env:PRIDE_VISION_DIR } else { 'D:\PrideGPT-models' }
if (Test-Path "$visionDir/mmproj-SmolVLM-256M-Instruct-Q8_0.gguf") {
 if (!(Test-NetConnection 127.0.0.1 -Port 4319 -InformationLevel Quiet -WarningAction SilentlyContinue)){
  Start-Process -FilePath "$runtime/llama/llama-server.exe" -WorkingDirectory $visionDir -ArgumentList @('-m','SmolVLM-256M-Instruct-Q8_0.gguf','--mmproj','mmproj-SmolVLM-256M-Instruct-Q8_0.gguf','--host','127.0.0.1','--port','4319','--ctx-size','4096','--parallel','1','--alias','pride-vision','--threads','4') -WindowStyle Hidden
 }
 $env:VISION_BASE_URL='http://127.0.0.1:4319/v1'
 $env:VISION_MODEL='pride-vision'
 $env:VISION_FREE_ONLY='true'
}
$env:LOCAL_SERVAL='true'
node --env-file-if-exists=.env server/main.js