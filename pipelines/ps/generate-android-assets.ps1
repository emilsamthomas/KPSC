param(
  [string]$ResDir = "apps/android/android/app/src/main/res"
)

Add-Type -AssemblyName System.Drawing

function New-RoundedPath {
  param([float]$X, [float]$Y, [float]$W, [float]$H, [float]$R)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $R * 2
  $path.AddArc($X, $Y, $d, $d, 180, 90)
  $path.AddArc($X + $W - $d, $Y, $d, $d, 270, 90)
  $path.AddArc($X + $W - $d, $Y + $H - $d, $d, $d, 0, 90)
  $path.AddArc($X, $Y + $H - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function Write-KpscLauncherBitmap {
  param(
    [string]$Path,
    [int]$Size,
    [string]$Shape # "square" | "round" | "foreground"
  )

  $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

  $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Rectangle(0, 0, $Size, $Size)),
    [System.Drawing.Color]::FromArgb(6, 78, 59),
    [System.Drawing.Color]::FromArgb(15, 118, 110),
    45.0
  )

  if ($Shape -eq "foreground") {
    $g.Clear([System.Drawing.Color]::Transparent)
  } elseif ($Shape -eq "round") {
    $g.Clear([System.Drawing.Color]::Transparent)
    $pad = [float]($Size * 0.04)
    $g.FillEllipse($bgBrush, $pad, $pad, [float]($Size - 2 * $pad), [float]($Size - 2 * $pad))
  } else {
    $g.Clear([System.Drawing.Color]::Transparent)
    $pad = [float]($Size * 0.04)
    $inner = [float]($Size - 2 * $pad)
    $p = New-RoundedPath -X $pad -Y $pad -W $inner -H $inner -R ([float]($Size * 0.2))
    $g.FillPath($bgBrush, $p)
    $p.Dispose()
  }

  $scale = if ($Shape -eq "foreground") { 0.62 } else { 0.92 }
  $goldBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 158, 11))
  $barW = [float]($Size * 0.56 * $scale)
  $barH = [float][Math]::Max(2.0, $Size * 0.04 * $scale)
  $barX = [float](($Size - $barW) / 2.0)
  $barY = [float]($Size * 0.29)
  $g.FillRectangle($goldBrush, $barX, $barY, $barW, $barH)

  $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
  $mintBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(167, 243, 208))
  $titleFont = New-Object System.Drawing.Font("Segoe UI", ([float]($Size * 0.23 * $scale)), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $subFont = New-Object System.Drawing.Font("Segoe UI", ([float]($Size * 0.11 * $scale)), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)

  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $sf.LineAlignment = [System.Drawing.StringAlignment]::Center

  $rectMain = New-Object System.Drawing.RectangleF(0, ([float]($Size * 0.30)), $Size, ([float]($Size * 0.30)))
  $rectSub = New-Object System.Drawing.RectangleF(0, ([float]($Size * 0.57)), $Size, ([float]($Size * 0.17)))
  $g.DrawString("KPSC", $titleFont, $whiteBrush, $rectMain, $sf)
  $g.DrawString("STUDY", $subFont, $mintBrush, $rectSub, $sf)

  $sf.Dispose()
  $titleFont.Dispose()
  $subFont.Dispose()
  $goldBrush.Dispose()
  $whiteBrush.Dispose()
  $mintBrush.Dispose()
  $bgBrush.Dispose()

  $dir = [System.IO.Path]::GetDirectoryName($Path)
  if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
}

function Write-SplashBitmap {
  param([string]$Path, [int]$W, [int]$H)
  $bmp = New-Object System.Drawing.Bitmap($W, $H)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

  $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Rectangle(0, 0, $W, $H)),
    [System.Drawing.Color]::FromArgb(6, 78, 59),
    [System.Drawing.Color]::FromArgb(15, 118, 110),
    35.0
  )
  $g.FillRectangle($bgBrush, 0, 0, $W, $H)

  $minDim = [Math]::Min($W, $H)
  $badgeSize = [float]($minDim * 0.32)
  $bx = [float](($W - $badgeSize) / 2.0)
  $by = [float](($H - $badgeSize) / 2.0 - $minDim * 0.04)

  $goldBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 158, 11))
  $g.FillRectangle($goldBrush, [float]($bx + $badgeSize * 0.15), [float]($by + $badgeSize * 0.22), [float]($badgeSize * 0.70), [float][Math]::Max(3.0, $badgeSize * 0.04))

  $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
  $mintBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(209, 250, 229))
  $tFont = New-Object System.Drawing.Font("Segoe UI", ([float][Math]::Max(20.0, $minDim * 0.085)), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $sFont = New-Object System.Drawing.Font("Segoe UI", ([float][Math]::Max(12.0, $minDim * 0.036)), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)

  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
  $g.DrawString("KPSC Self-Study", $tFont, $whiteBrush, (New-Object System.Drawing.RectangleF(0, [float]($H * 0.42), $W, [float]($H * 0.12))), $sf)
  $g.DrawString("154 Past Papers  ·  72 SCERT Books  ·  Free App", $sFont, $mintBrush, (New-Object System.Drawing.RectangleF(0, [float]($H * 0.53), $W, [float]($H * 0.08))), $sf)

  $sf.Dispose(); $tFont.Dispose(); $sFont.Dispose(); $goldBrush.Dispose(); $whiteBrush.Dispose(); $mintBrush.Dispose(); $bgBrush.Dispose()
  $dir = [System.IO.Path]::GetDirectoryName($Path)
  if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

$densities = @{
  "mipmap-mdpi"    = @{ icon = 48;  fg = 108 }
  "mipmap-hdpi"    = @{ icon = 72;  fg = 162 }
  "mipmap-xhdpi"   = @{ icon = 96;  fg = 216 }
  "mipmap-xxhdpi"  = @{ icon = 144; fg = 324 }
  "mipmap-xxxhdpi" = @{ icon = 192; fg = 432 }
}

foreach ($d in $densities.Keys) {
  $spec = $densities[$d]
  $dir = Join-Path $ResDir $d
  Write-KpscLauncherBitmap -Path (Join-Path $dir "ic_launcher.png") -Size $spec.icon -Shape "square"
  Write-KpscLauncherBitmap -Path (Join-Path $dir "ic_launcher_round.png") -Size $spec.icon -Shape "round"
  Write-KpscLauncherBitmap -Path (Join-Path $dir "ic_launcher_foreground.png") -Size $spec.fg -Shape "foreground"
}

$splashes = @(
  @{ p = "drawable\splash.png"; w = 720; h = 1280 },
  @{ p = "drawable-port-mdpi\splash.png"; w = 320; h = 480 },
  @{ p = "drawable-port-hdpi\splash.png"; w = 480; h = 800 },
  @{ p = "drawable-port-xhdpi\splash.png"; w = 720; h = 1280 },
  @{ p = "drawable-port-xxhdpi\splash.png"; w = 960; h = 1600 },
  @{ p = "drawable-port-xxxhdpi\splash.png"; w = 1280; h = 1920 },
  @{ p = "drawable-land-mdpi\splash.png"; w = 480; h = 320 },
  @{ p = "drawable-land-hdpi\splash.png"; w = 800; h = 480 },
  @{ p = "drawable-land-xhdpi\splash.png"; w = 1280; h = 720 },
  @{ p = "drawable-land-xxhdpi\splash.png"; w = 1600; h = 960 },
  @{ p = "drawable-land-xxxhdpi\splash.png"; w = 1920; h = 1280 }
)

foreach ($sp in $splashes) {
  Write-SplashBitmap -Path (Join-Path $ResDir $sp.p) -W $sp.w -H $sp.h
}

Write-Output "Generated branded Android mipmaps (5 densities) and splash screens (11 buckets)."
