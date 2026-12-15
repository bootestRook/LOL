$ErrorActionPreference = 'Stop'
$utf8 = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $utf8
$OutputEncoding = $utf8
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$root = (Get-Location).Path
$node = (Get-Command node.exe).Source
if ((& $node -p "process.version+'-'+process.arch") -ne 'v24.14.0-x64') {
    throw '便携包使用 Node.js 24.14.0 x64 及其附带许可'
}
$sig = Get-AuthenticodeSignature -LiteralPath $node
if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'OpenJS Foundation') {
    throw '请检查 Node.js 程序签名'
}
foreach ($model in Get-ChildItem -LiteralPath 'public/heroes' -Filter '*.glb') {
    if (!(Test-Path -LiteralPath (Join-Path 'dist/heroes' $model.Name))) { throw '请先完成 npm run build' }
}
$stage = Join-Path $root ('work\pack-' + [guid]::NewGuid().ToString('N').Substring(0,8))
$app = Join-Path $stage 'app'
$npm = Join-Path $app 'node_modules'
$licenses = Join-Path $app 'licenses'
New-Item -ItemType Directory -Path $npm,$licenses -Force | Out-Null
Copy-Item -LiteralPath $node -Destination (Join-Path $app 'node.exe')
Copy-Item -LiteralPath 'dist','shared','server' -Destination $app -Recurse
Copy-Item -LiteralPath 'node_modules/ws' -Destination $npm -Recurse
Copy-Item -LiteralPath 'work/node-license.txt' -Destination $licenses
Copy-Item -LiteralPath 'node_modules/three/LICENSE' -Destination (Join-Path $licenses 'Three.txt')
Copy-Item -LiteralPath 'node_modules/qrcode/license' -Destination (Join-Path $licenses 'QRCode.txt')
Copy-Item -LiteralPath 'node_modules/dijkstrajs/LICENSE.md' -Destination (Join-Path $licenses 'DijkstraJS.md')
Copy-Item -LiteralPath '游戏说明.txt' -Destination $stage
[IO.File]::WriteAllText((Join-Path $app 'package.json'), '{"name":"yun-que","version":"2.0.0","private":true,"type":"module"}', $utf8)
$launcher = [IO.File]::ReadAllText((Join-Path $root '启动云阙之战.cmd'), $utf8)
$launcher = $launcher.Replace('node server/index.js', 'app\node.exe app\server\index.js')
[IO.File]::WriteAllText((Join-Path $stage '启动云阙之战.cmd'),$launcher,$utf8)
New-Item -ItemType Directory -Path 'release' -Force | Out-Null
$file = Join-Path $root 'release\云阙之战-v2.0-沧律操作校准-网页局域网主机.zip'
if (Test-Path -LiteralPath $file) { throw "已存在 $file" }
[IO.Compression.ZipFile]::CreateFromDirectory($stage,$file,[IO.Compression.CompressionLevel]::Optimal,$false,$utf8)
Get-Item -LiteralPath $file | Select-Object FullName,Length
Get-FileHash -LiteralPath $file -Algorithm SHA256
