$ErrorActionPreference = "Stop"

function Copy-FileIfChanged {
    param(
        [Parameter(Mandatory = $true)][string]$Source,
        [Parameter(Mandatory = $true)][string]$Destination,
        [switch]$AllowLockedIfExists
    )

    if (-not (Test-Path $Source)) {
        throw "Source file not found: $Source"
    }

    if (Test-Path $Destination) {
        $srcHash = (Get-FileHash -Path $Source -Algorithm SHA256).Hash
        $dstHash = (Get-FileHash -Path $Destination -Algorithm SHA256).Hash
        if ($srcHash -eq $dstHash) {
            Write-Host "      Already up to date: $(Split-Path -Leaf $Destination)" -ForegroundColor Green
            return
        }
    }

    try {
        Copy-Item -Path $Source -Destination $Destination -Force
        Write-Host "      Installed: $(Split-Path -Leaf $Destination)" -ForegroundColor Green
    } catch {
        if ($AllowLockedIfExists -and (Test-Path $Destination)) {
            Write-Host "      [!] Kept existing $(Split-Path -Leaf $Destination) (currently in use)." -ForegroundColor Yellow
        } else {
            throw
        }
    }
}

function Find-CscCompiler {
    $candidates = @(
        (Join-Path $env:SystemRoot "Microsoft.NET\Framework64\v4.0.30319\csc.exe"),
        (Join-Path $env:SystemRoot "Microsoft.NET\Framework\v4.0.30319\csc.exe")
    )
    foreach ($c in $candidates) {
        if (Test-Path $c) {
            return $c
        }
    }
    return $null
}

$failed = $false

try {
    $scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
    $extSource  = Join-Path $scriptRoot "com.cameracut.ai2026"
    $appSource  = Join-Path $scriptRoot "CameraCutAI_App"
    $jsxSource  = Join-Path $scriptRoot "Scripts"

    $cepSystemDir = "C:\Program Files (x86)\Common Files\Adobe\CEP\extensions"
    $cepTarget    = Join-Path $cepSystemDir "com.cameracut.ai2026"
    $cep64Dup     = "C:\Program Files\Common Files\Adobe\CEP\extensions\com.cameracut.ai2026"
    $cepUserDup   = Join-Path $env:APPDATA "Adobe\CEP\extensions\com.cameracut.ai2026"
    $appTarget    = "C:\Program Files\CameraCutAI"

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host "  CameraCut AI for Adobe Illustrator Installer (2019-2026+)" -ForegroundColor Cyan
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host ""

    if (-not (Test-Path (Join-Path $extSource "CSXS\manifest.xml"))) {
        throw "Extension folder not found at '$extSource'. Please extract the full ZIP archive to a normal folder before running the installer."
    }

    # 1. Check or install optional CameraCutAI desktop backend
    Write-Host "[1/4] Checking CameraCutAI desktop software at $appTarget ..." -ForegroundColor White
    $hasBundledApp = (Test-Path (Join-Path $appSource "CameraCutAI.exe")) -and (Test-Path (Join-Path $appSource "CameraCutMch.exe"))

    if ($hasBundledApp) {
        foreach ($procName in @("CameraCutAI", "CameraCutMch")) {
            $running = Get-Process -Name $procName -ErrorAction SilentlyContinue
            if ($running) {
                Write-Host "      [!] $procName.exe is running. Stopping it to update..." -ForegroundColor Yellow
                $running | Stop-Process -Force -ErrorAction SilentlyContinue
                for ($i = 0; $i -lt 15; $i++) {
                    if (-not (Get-Process -Name $procName -ErrorAction SilentlyContinue)) {
                        break
                    }
                    Start-Sleep -Milliseconds 200
                }
            }
        }

        New-Item -ItemType Directory -Force -Path $appTarget | Out-Null
        Copy-FileIfChanged -Source (Join-Path $appSource "CameraCutAI.exe")  -Destination (Join-Path $appTarget "CameraCutAI.exe")  -AllowLockedIfExists
        Copy-FileIfChanged -Source (Join-Path $appSource "CameraCutMch.exe") -Destination (Join-Path $appTarget "CameraCutMch.exe") -AllowLockedIfExists

        $cfgSource = Join-Path $appSource "CameraCut.cfg"
        $cfgTarget = Join-Path $appTarget "CameraCut.cfg"
        $cfgUpper  = Join-Path $appTarget "CameraCut.CFG"
        if ((Test-Path $cfgSource) -and -not (Test-Path $cfgTarget) -and -not (Test-Path $cfgUpper)) {
            Copy-Item -Path $cfgSource -Destination $cfgTarget -Force
            Write-Host "      Installed default CameraCut.cfg" -ForegroundColor Green
        } elseif ((Test-Path $cfgTarget) -or (Test-Path $cfgUpper)) {
            Write-Host "      Kept existing CameraCut.cfg settings" -ForegroundColor Green
        }
    } elseif (Test-Path (Join-Path $appTarget "CameraCutAI.exe")) {
        Write-Host "      Found existing CameraCutAI installation at $appTarget" -ForegroundColor Green
    } else {
        Write-Host "      [!] CameraCutAI.exe was not found at $appTarget" -ForegroundColor Yellow
        Write-Host "          Install the official CameraCutAI software from your cutter vendor into $appTarget." -ForegroundColor Yellow
        Write-Host "          Continuing with Adobe Illustrator plugin installation..." -ForegroundColor Yellow
    }

    # 2. Install CEP extension & compile native bridge if needed
    Write-Host "[2/4] Installing Adobe Illustrator CEP extension to $cepTarget ..." -ForegroundColor White
    New-Item -ItemType Directory -Force -Path $cepSystemDir | Out-Null
    if (Test-Path $cepTarget) {
        Remove-Item -Path $cepTarget -Recurse -Force
    }
    Copy-Item -Path $extSource -Destination $cepTarget -Recurse -Force

    if (-not (Test-Path (Join-Path $cepTarget "CSXS\manifest.xml"))) {
        throw "Failed to copy CEP extension files to $cepTarget."
    }

    $bridgeExe = Join-Path $cepTarget "bin\CameraCutBridge.exe"
    $bridgeCs  = Join-Path $cepTarget "bin\CameraCutBridge.cs"
    if (-not (Test-Path $bridgeExe)) {
        if (-not (Test-Path $bridgeCs)) {
            throw "CameraCutBridge.cs not found at $bridgeCs."
        }
        $csc = Find-CscCompiler
        if (-not $csc) {
            throw "Could not find .NET Framework 4.x csc.exe to build CameraCutBridge.exe."
        }
        Write-Host "      Building CameraCutBridge.exe from source..." -ForegroundColor White
        $cscOut = & $csc /nologo /optimize+ /target:winexe /platform:anycpu "/out:$bridgeExe" $bridgeCs 2>&1
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path $bridgeExe)) {
            throw "Failed to compile CameraCutBridge.exe:`n$($cscOut -join "`n")"
        }
        Write-Host "      Built CameraCutBridge.exe" -ForegroundColor Green
    }

    # Remove duplicates so Illustrator doesn't see duplicate bundle IDs
    foreach ($dup in @($cepUserDup, $cep64Dup)) {
        if (Test-Path $dup) {
            Remove-Item -Path $dup -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
    Write-Host "      Installed com.cameracut.ai2026 extension" -ForegroundColor Green

    # 3. Enable CEP PlayerDebugMode for CSXS 9 through 14 (Illustrator 2019 through 2026+)
    Write-Host "[3/4] Enabling Adobe CEP PlayerDebugMode (CSXS.9 - CSXS.14) ..." -ForegroundColor White
    foreach ($ver in 9..14) {
        $regPath = "HKCU:\Software\Adobe\CSXS.$ver"
        if (-not (Test-Path $regPath)) {
            New-Item -Path $regPath -Force | Out-Null
        }
        New-ItemProperty -Path $regPath -Name "PlayerDebugMode" -Value "1" -PropertyType String -Force | Out-Null
    }
    Write-Host "      Enabled PlayerDebugMode = 1" -ForegroundColor Green

    # 4. Detect installed Adobe Illustrator folders and install optional File > Scripts shortcuts
    Write-Host "[4/4] Installing optional File > Scripts shortcuts ..." -ForegroundColor White
    $aiDirs = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::OrdinalIgnoreCase)

    if (Test-Path "C:\Program Files\Adobe") {
        Get-ChildItem "C:\Program Files\Adobe" -Directory -Filter "Adobe Illustrator*" -ErrorAction SilentlyContinue | ForEach-Object {
            [void]$aiDirs.Add($_.FullName)
        }
    }

    $appPath = (Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\Illustrator.exe" -ErrorAction SilentlyContinue).Path
    if ($appPath) {
        $rootCandidate = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $appPath))
        if (Test-Path (Join-Path $rootCandidate "Presets")) {
            [void]$aiDirs.Add($rootCandidate)
        }
    }

    Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*", "HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*" -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -like "*Adobe Illustrator*" -and $_.InstallLocation } |
        ForEach-Object {
            if (Test-Path (Join-Path $_.InstallLocation "Presets")) {
                [void]$aiDirs.Add($_.InstallLocation)
            }
        }

    # Also check top-level Adobe folders on all fixed drives (e.g., D:\Adobe)
    Get-PSDrive -PSProvider FileSystem | ForEach-Object {
        Get-ChildItem -Path $_.Root -Directory -Filter "Adobe Illustrator*" -Depth 2 -ErrorAction SilentlyContinue | ForEach-Object {
            if (Test-Path (Join-Path $_.FullName "Presets")) {
                [void]$aiDirs.Add($_.FullName)
            }
        }
    }

    $installedScriptsCount = 0
    foreach ($aiDir in $aiDirs) {
        $presetsDir = Join-Path $aiDir "Presets"
        $localeDirs = Get-ChildItem -Path $presetsDir -Directory -ErrorAction SilentlyContinue
        foreach ($loc in $localeDirs) {
            $scriptsDir = Join-Path $loc.FullName "Scripts"
            if (Test-Path $scriptsDir) {
                Copy-Item -Path (Join-Path $jsxSource "*.jsx") -Destination $scriptsDir -Force
                Write-Host "      Added File > Scripts shortcuts in: $scriptsDir" -ForegroundColor Green
                $installedScriptsCount++
            }
        }
    }

    if ($installedScriptsCount -eq 0) {
        Write-Host "      (No Illustrator Scripts folder auto-detected; the Window > Extensions > CameraCut AI panel is already installed globally for Illustrator!)" -ForegroundColor Yellow
    }

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Green
    Write-Host "  Installation Complete!" -ForegroundColor Green
    Write-Host "============================================================" -ForegroundColor Green
    Write-Host ""
    Write-Host "How to use in Adobe Illustrator:" -ForegroundColor Cyan
    Write-Host "  1. Restart Adobe Illustrator." -ForegroundColor White
    Write-Host "  2. Open:  Window > Extensions > CameraCut AI" -ForegroundColor White
    Write-Host "     (Or use: File > Scripts > CameraCut - Add Mark / Send to Plotter)" -ForegroundColor White
    Write-Host "  3. Select your artwork, click 'Add Mark', then select artwork + mark" -ForegroundColor White
    Write-Host "     and click 'Send to Plotter'." -ForegroundColor White
    Write-Host ""
} catch {
    $failed = $true
    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Red
    Write-Host "  Installation Failed!" -ForegroundColor Red
    Write-Host "============================================================" -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
    Write-Host ""
} finally {
    Read-Host "Press Enter to close"
    if ($failed) {
        exit 1
    }
}
