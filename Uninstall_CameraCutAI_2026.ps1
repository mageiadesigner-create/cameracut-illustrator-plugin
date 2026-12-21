$ErrorActionPreference = "SilentlyContinue"

Write-Host ""
Write-Host "Uninstalling CameraCut AI Illustrator extension..." -ForegroundColor Cyan

$cepTargets = @(
    "C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\com.cameracut.ai2026",
    "C:\Program Files\Common Files\Adobe\CEP\extensions\com.cameracut.ai2026",
    (Join-Path $env:APPDATA "Adobe\CEP\extensions\com.cameracut.ai2026")
)

foreach ($target in $cepTargets) {
    if (Test-Path $target) {
        Remove-Item -Path $target -Recurse -Force
        Write-Host "Removed $target" -ForegroundColor Green
    }
}

# Remove File > Scripts shortcuts if present
Get-PSDrive -PSProvider FileSystem | ForEach-Object {
    Get-ChildItem -Path $_.Root -Directory -Filter "Adobe Illustrator*" -Depth 2 -ErrorAction SilentlyContinue | ForEach-Object {
        $presets = Join-Path $_.FullName "Presets"
        Get-ChildItem -Path $presets -Directory -ErrorAction SilentlyContinue | ForEach-Object {
            $sdir = Join-Path $_.FullName "Scripts"
            if (Test-Path $sdir) {
                Remove-Item -Path (Join-Path $sdir "CameraCut - *.jsx") -Force -ErrorAction SilentlyContinue
            }
        }
    }
}

Write-Host ""
Write-Host "Extension removed. (C:\Program Files\CameraCutAI was kept so your machine calibration/settings remain intact.)" -ForegroundColor Yellow
Write-Host ""
Read-Host "Press Enter to close"
