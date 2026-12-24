param(
    [switch]$SkipWebBuild
)

$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location $projectRoot
try {
    $pkg = Get-Content -Raw -Path (Join-Path $projectRoot "package.json") | ConvertFrom-Json
    $version = if ($pkg.version) { $pkg.version } else { "1.0.0" }

    if (-not $SkipWebBuild) {
        Write-Host "[1/4] Building web bundle (npm run build)..."
        npm run build
        if ($LASTEXITCODE -ne 0) {
            throw "npm run build failed with exit code $LASTEXITCODE"
        }
    }

    $distDir = Join-Path $projectRoot "dist"
    if (-not (Test-Path (Join-Path $distDir "index.html"))) {
        throw "dist/index.html not found. Run npm run build first."
    }

    $outDir = Join-Path $projectRoot "releases"
    $stageDir = Join-Path $outDir "_win_tmp"
    New-Item -ItemType Directory -Force -Path $stageDir | Out-Null

    Write-Host "[2/4] Packing dist/ into embedded ZIP resource..."
    $zipPath = Join-Path $stageDir "dist.zip"
    if (Test-Path $zipPath) { Remove-Item -Force $zipPath }

    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::CreateFromDirectory(
        $distDir,
        $zipPath,
        [System.IO.Compression.CompressionLevel]::Optimal,
        $false
    )

    Write-Host "[3/4] Generating DEKRA Green Windows .ico..."
    $icoPath = Join-Path $stageDir "app.ico"
    Add-Type -AssemblyName System.Drawing
    $bmp = New-Object System.Drawing.Bitmap(256, 256)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)

    $bgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 0, 129, 67))
    $gp = New-Object System.Drawing.Drawing2D.GraphicsPath
    $r = 48
    $gp.AddArc(0, 0, $r, $r, 180, 90)
    $gp.AddArc(256 - $r, 0, $r, $r, 270, 90)
    $gp.AddArc(256 - $r, 256 - $r, $r, $r, 0, 90)
    $gp.AddArc(0, 256 - $r, $r, $r, 90, 90)
    $gp.CloseFigure()
    $g.FillPath($bgBrush, $gp)

    $whitePen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 14)
    $whitePen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $whitePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $whitePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pts = @(
        (New-Object System.Drawing.Point(64, 182)),
        (New-Object System.Drawing.Point(128, 60)),
        (New-Object System.Drawing.Point(192, 182))
    )
    $g.DrawPolygon($whitePen, $pts)
    $g.DrawLine($whitePen, 128, 112, 128, 168)

    $mintPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 167, 243, 208), 10)
    $mintPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $mintPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $g.DrawArc($mintPen, 92, 118, 72, 48, 200, 140)

    $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
    $g.FillEllipse($whiteBrush, 119, 93, 18, 18)

    $whiteBrush.Dispose()
    $mintPen.Dispose()
    $whitePen.Dispose()
    $gp.Dispose()
    $bgBrush.Dispose()
    $g.Dispose()

    $pngMs = New-Object System.IO.MemoryStream
    $bmp.Save($pngMs, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    $pngBytes = $pngMs.ToArray()
    $pngMs.Dispose()

    $icoFs = [System.IO.File]::Open($icoPath, [System.IO.FileMode]::Create)
    $bw = New-Object System.IO.BinaryWriter($icoFs)
    $bw.Write([UInt16]0)
    $bw.Write([UInt16]1)
    $bw.Write([UInt16]1)
    $bw.Write([Byte]0)
    $bw.Write([Byte]0)
    $bw.Write([Byte]0)
    $bw.Write([Byte]0)
    $bw.Write([UInt16]1)
    $bw.Write([UInt16]32)
    $bw.Write([UInt32]$pngBytes.Length)
    $bw.Write([UInt32]22)
    $bw.Write($pngBytes)
    $bw.Flush()
    $bw.Dispose()
    $icoFs.Dispose()

    Write-Host "[4/4] Compiling single-file Windows EXE via csc.exe..."
    $cscCandidates = @(
        "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe",
        "$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe"
    )
    $cscPath = $cscCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $cscPath) {
        throw "Could not find .NET Framework 4.x csc.exe on this machine."
    }

    $fwDir = Split-Path -Parent $cscPath
    $compressionDll = Join-Path $fwDir "System.IO.Compression.dll"
    if (-not (Test-Path $compressionDll)) {
        throw "System.IO.Compression.dll not found in $fwDir"
    }

    $programCs = Join-Path $projectRoot "scripts\win-launcher\Program.cs"
    $cnTitle = "EMC" + (-join ([char[]]@(0x4FBF,0x6377,0x7535,0x78C1,0x8BA1,0x7B97,0x5DE5,0x5177,0x7BB1)))
    $outExe = Join-Path $outDir ("{0}-v{1}.exe" -f $cnTitle, $version)
    if (Test-Path $outExe) { Remove-Item -Force $outExe }

    $infoPath = Join-Path $stageDir "VersionInfo.cs"
    $assemblyVersion = "$version.0"
    Set-Content -LiteralPath $infoPath -Encoding ASCII -Value @"
[assembly:System.Reflection.AssemblyVersion("$assemblyVersion")]
[assembly:System.Reflection.AssemblyFileVersion("$assemblyVersion")]
"@

    $cscArgs = @(
        "/nologo",
        "/target:winexe",
        "/optimize+",
        "/platform:anycpu",
        "/out:$outExe",
        "/resource:$zipPath,dist.zip",
        "/win32icon:$icoPath",
        "/reference:System.dll",
        "/reference:System.Drawing.dll",
        "/reference:System.Windows.Forms.dll",
        "/reference:$compressionDll",
        $programCs,
        $infoPath
    )

    & $cscPath @cscArgs
    if ($LASTEXITCODE -ne 0) {
        throw "csc.exe compilation failed with exit code $LASTEXITCODE"
    }

    Write-Host "Running --smoke-test on generated EXE..."
    & $outExe --smoke-test
    if ($LASTEXITCODE -ne 0) {
        throw "EXE smoke test failed with exit code $LASTEXITCODE"
    }

    Remove-Item -Recurse -Force $stageDir

    $fileInfo = Get-Item $outExe
    Write-Host ""
    Write-Host "Windows EXE build & smoke-test succeeded!"
    Write-Host ("  Output : {0}" -f $fileInfo.FullName)
    Write-Host ("  Size   : {0:N2} KB ({1:N0} bytes)" -f ($fileInfo.Length / 1KB), $fileInfo.Length)
}
finally {
    Pop-Location
}
