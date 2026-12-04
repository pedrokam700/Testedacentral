param([switch]$Prepare,[switch]$AsJson,[switch]$LibraryOnly)
# Derived from the original Central's ensure_ames_route.ps1 and network_watch.py
# in the qualified base. All workstation values stay outside the package.
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$TargetDigest='ad5194a78b94187546a554c5a2a388dcdf7a332441e4f10565563725368e39a6'

function Test-AmesTarget([string]$value) {
  $address=$null
  if($value -notmatch '^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$' -or
     -not [Net.IPAddress]::TryParse($value,[ref]$address) -or $address.ToString() -cne $value){return $false}
  $hash=[Security.Cryptography.SHA256]::Create()
  try {
    $digest=[BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::ASCII.GetBytes($value))).Replace('-','').ToLowerInvariant()
    return $digest -ceq $TargetDigest
  } finally {$hash.Dispose()}
}

function Resolve-AmesWlan([string[]]$lines,[string]$profile,[object[]]$adapters) {
  $current=$null
  $wlanIds=@()
  foreach($line in $lines){
    if($line -match '^\s*(?:Nome|Name)\s*:'){$current=$null;continue}
    if($line -match '^\s*GUID\s*:\s*\{?([A-Fa-f0-9-]{36})\}?\s*$'){$current=[guid]$Matches[1];continue}
    if($current -and $line -match '^\s*SSID\s*:\s*(.+?)\s*$' -and $Matches[1].Trim() -ceq $profile){$wlanIds+=$current}
  }
  $ids=@($wlanIds | Select-Object -Unique)
  if($ids.Count -ne 1){return $null}
  $matched=@($adapters | Where-Object {$_.Status -eq 'Up' -and $_.InterfaceGuid -and ([guid]$_.InterfaceGuid -eq $ids[0])})
  if($matched.Count -eq 1){return $matched[0]}
  return $null
}

function Test-CentralOriginal {
  # Both the legacy runtime and the guardian may own recovery. Fail closed
  # if Windows cannot verify them in the current interactive session.
  if(@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object {$_.LocalPort -eq 8765}).Count){return $true}
  foreach($name in @('Global\CentralAMES.OperatorGuardian.8765','Global\CentralAMES.UpdateTransaction.8765')){
    try { $mutex=[Threading.Mutex]::OpenExisting($name); $mutex.Dispose(); return $true }
    catch [Threading.WaitHandleCannotBeOpenedException] {}
  }
  $keys=@('HKCU:\Software\Microsoft\Windows\CurrentVersion\Run','HKLM:\Software\Microsoft\Windows\CurrentVersion\Run')
  foreach($key in $keys){
    if(Test-Path -LiteralPath $key){
      $entries=Get-ItemProperty -LiteralPath $key -ErrorAction Stop
      if(@($entries.PSObject.Properties | Where-Object { [string]$_.Value -match '(?i)KEEP_AGENT_RUNNING\.ps1|START_LOCAL_CANDIDATE\.ps1' }).Count){return $true}
    }
  }
  return $false
}

function Test-AmesTcp([string]$target) {
  $client=New-Object Net.Sockets.TcpClient
  try{
    $attempt=$client.BeginConnect($target,80,$null,$null)
    if(-not $attempt.AsyncWaitHandle.WaitOne(3500,$false)){return $false}
    $client.EndConnect($attempt)
    return $true
  }catch{return $false}
  finally{$client.Dispose()}
}

function Get-AmesState([string]$target){
  $prefix="$target/32"
  $active=@(Get-NetRoute -AddressFamily IPv4 -PolicyStore ActiveStore | Where-Object {$_.DestinationPrefix -eq $prefix})
  $saved=@(Get-NetRoute -AddressFamily IPv4 -PolicyStore PersistentStore | Where-Object {$_.DestinationPrefix -eq $prefix})
  $effective=@(Find-NetRoute -RemoteIPAddress $target -ErrorAction SilentlyContinue |
    Where-Object {$_.PSObject.Properties['DestinationPrefix']})
  $route=$effective | Select-Object -First 1
  $same=@($saved | Where-Object { $route -and $_.InterfaceIndex -eq $route.InterfaceIndex -and $_.NextHop -eq $route.NextHop })
  $verified=$null -ne $route -and $route.DestinationPrefix -eq $prefix -and $same.Count -eq 1
  $interface='unknown'
  if($route){
    $adapter=Get-NetAdapter -ErrorAction Stop | Where-Object { $_.ifIndex -eq $route.InterfaceIndex } | Select-Object -First 1
    if($adapter){
      $medium=([string]$adapter.NdisPhysicalMedium+' '+[string]$adapter.InterfaceDescription)
      if($medium -match '(?i)wi-?fi|wlan|wireless|802[.]?11|native80211'){$interface='wlan'}
      elseif($medium -match '(?i)802[.]?3|ethernet'){$interface='ethernet'}
    }
  }
  return @{active=$active;saved=$saved;effectiveHost=$verified;interface=$interface;reachable=(Test-AmesTcp $target)}
}

function Resolve-AmesAction($state,[bool]$Prepare,[bool]$Original){
  if($state.reachable){return 'reachable'}
  if(-not $Prepare){return 'unreachable'}
  if($Original){return 'original-owner'}
  if($state.effectiveHost){return 'existing-route-unreachable'}
  if($state.active.Count -or $state.saved.Count){return 'route-conflict'}
  return 'prepare'
}

if($LibraryOnly){return}
function Finish-Ames([string]$code,[bool]$route=$false){
  $link='unknown'
  if($state -and $state.interface){$link=$state.interface}
  $result=[ordered]@{status=$code;persistentRoute=$route;interface=$link}
  if($AsJson){ $result | ConvertTo-Json -Compress; exit 0 }
  $messages=@{
    reachable='A-MES acessivel. A rota existente foi preservada.'
    unreachable='A-MES indisponivel no momento. Nenhuma configuracao foi alterada.'
    'not-configured'='Rota existente ou configuracao privada nao localizada. Use a preparacao somente se aprovada pela TI.'
    'invalid-config'='Configuracao privada invalida para este destino autorizado.'
    'original-owner'='A Central original coordena a rede deste posto. Use a preparacao existente da edicao original.'
    'existing-route-unreachable'='Rota persistente encontrada, mas o A-MES nao respondeu. A rota foi preservada.'
    'route-conflict'='Existe uma rota concorrente ou parcial. Confira com a TI. A rota foi preservada.'
    'other-wlan'='Outra WLAN esta conectada ou o estado WLAN nao pode ser confirmado.'
    'missing-wlan'='O perfil autorizado precisa estar salvo e conectado no Windows.'
    'admin-required'='Use Executar como administrador apenas se autorizado pela TI.'
    'wlan-reconnected'='O Windows reconectou ao perfil autorizado. A rota existente foi preservada.'
    'prepared'='Rota persistente preparada e acesso TCP confirmado.'
    'prepared-unreachable'='Rota persistente preparada. O A-MES ainda nao respondeu.'
    cancelled='Preparacao cancelada.'
    error='O Windows nao conseguiu verificar o estado da rede. Nenhum reparo automatico sera executado.'
  }
  Write-Host $messages[$code]
  if($route){Write-Host 'Rota efetiva e persistente coincidem para o destino autorizado.'}
  if($code -in @('reachable','prepared','wlan-reconnected')){exit 0}
  exit 2
}

try{
  $base=Join-Path $env:LOCALAPPDATA 'Central-Trabalho-API'
  $path=Join-Path $base 'mes-rede.local.json'
  $profile=''
  $target=''
  if(Test-Path -LiteralPath $path){
    try{$config=Get-Content -Raw -LiteralPath $path | ConvertFrom-Json}
    catch{Finish-Ames 'invalid-config'}
    $target=[string]$config.ip
    $profile=[string]$config.wlanProfile
    if(-not (Test-AmesTarget $target) -or $profile -notmatch '^[A-Za-z0-9 ._-]{1,64}$'){
      Finish-Ames 'invalid-config'
    }
  }else{
    $routes=@(Get-NetRoute -AddressFamily IPv4 | Where-Object {
      $_.DestinationPrefix -like '*/32' -and (Test-AmesTarget ($_.DestinationPrefix -replace '/32$',''))
    })
    if($routes.Count){$target=$routes[0].DestinationPrefix -replace '/32$',''}
  }
  if($target){
    $state=Get-AmesState $target
    if($state.reachable){Finish-Ames 'reachable' $state.effectiveHost}
  }
  if(-not $Prepare){
    if($target){Finish-Ames 'unreachable' $state.effectiveHost}
    Finish-Ames 'not-configured'
  }
  if(Test-CentralOriginal){Finish-Ames 'original-owner'}
  if(-not (Get-Command 'netsh.exe' -ErrorAction SilentlyContinue)){Finish-Ames 'error'}
  if((Read-Host 'Se a TI autorizou a preparacao deste posto, digite PREPARAR') -cne 'PREPARAR'){Finish-Ames 'cancelled'}
  if(-not $profile){
    if(-not $target){ $target=Read-Host 'IPv4 do MES no catalogo aprovado' }
    if(-not (Test-AmesTarget $target)){Finish-Ames 'invalid-config'}
    $profile=Read-Host 'Nome do perfil Wi-Fi autorizado e salvo no Windows'
    if($profile -notmatch '^[A-Za-z0-9 ._-]{1,64}$'){Finish-Ames 'invalid-config'}
    & netsh.exe wlan show profile "name=$profile" | Out-Null
    if($LASTEXITCODE -ne 0){Finish-Ames 'missing-wlan'}
    New-Item -ItemType Directory -Path $base -Force | Out-Null
    @{ip=$target;wlanProfile=$profile} | ConvertTo-Json | Set-Content -LiteralPath $path -Encoding UTF8
  }
  if(Test-CentralOriginal){Finish-Ames 'original-owner'}
  $wlan=@(& netsh.exe wlan show interfaces)
  if($LASTEXITCODE -ne 0 -or ($wlan -join ' ') -match 'WlanQueryInterface|location|localiza'){Finish-Ames 'other-wlan'}
  $connected=@($wlan | Where-Object {$_ -match '^\s*SSID\s*:\s*\S'})
  $adapter=Resolve-AmesWlan $wlan $profile @(Get-NetAdapter)
  if(-not $adapter -and $connected.Count){Finish-Ames 'other-wlan'}
  if(-not $adapter){
    # netsh uses the pre-existing saved profile. It does not import credentials.
    & netsh.exe wlan show profile "name=$profile" | Out-Null
    if($LASTEXITCODE -ne 0){Finish-Ames 'missing-wlan'}
    if(Test-CentralOriginal){Finish-Ames 'original-owner'}
    & netsh.exe wlan connect "name=$profile" | Out-Null
    if($LASTEXITCODE -ne 0){Finish-Ames 'missing-wlan'}
    for($attempt=0;$attempt -lt 8 -and -not $adapter;$attempt++){
      Start-Sleep -Seconds 2
      $wlan=@(& netsh.exe wlan show interfaces)
      if($LASTEXITCODE -ne 0){break}
      $adapter=Resolve-AmesWlan $wlan $profile @(Get-NetAdapter)
    }
  }
  if(-not $adapter){Finish-Ames 'missing-wlan'}
  $state=Get-AmesState $target
  if($state.reachable){Finish-Ames 'wlan-reconnected' $state.effectiveHost}
  $action=Resolve-AmesAction $state $true (Test-CentralOriginal)
  if($action -ne 'prepare'){Finish-Ames $action $state.effectiveHost}
  $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
  if(-not ([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){
    Finish-Ames 'admin-required'
  }
  $configs=@(Get-NetIPConfiguration -InterfaceIndex $adapter.ifIndex | Where-Object {$_.IPv4Address})
  if($configs.Count -ne 1){Finish-Ames 'missing-wlan'}
  $gateways=@($configs[0].IPv4DefaultGateway | ForEach-Object {$_.NextHop} | Select-Object -Unique |
    Where-Object {$_ -match '^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$' -and $_ -ne '0.0.0.0'})
  if($gateways.Count -ne 1){Finish-Ames 'missing-wlan'}
  if(Test-CentralOriginal){Finish-Ames 'original-owner'}
  $check=Get-AmesState $target
  $action=Resolve-AmesAction $check $true $false
  if($action -ne 'prepare'){Finish-Ames $action $check.effectiveHost}
  & route.exe -p add $target mask 255.255.255.255 $gateways[0] metric 1 if $adapter.ifIndex | Out-Null
  if($LASTEXITCODE -ne 0){Finish-Ames 'route-conflict'}
  $state=Get-AmesState $target
  if(-not $state.effectiveHost){Finish-Ames 'route-conflict'}
  if($state.reachable){Finish-Ames 'prepared' $true}
  Finish-Ames 'prepared-unreachable' $true
}catch{Finish-Ames 'error'}
