param(
  [string]$OutDir = "apps/web/public"
)

Add-Type -AssemblyName System.Drawing

function New-RoundedRectPath {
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

function Write-AppIcon {
  param(
    [string]$Path,
    [int]$Size,
    [bool]$Maskable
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

  if ($Maskable) {
    # Full bleed background; keep emblem/text well inside 76% central safe zone
    $g.FillRectangle($bgBrush, 0, 0, $Size, $Size)
    $ringMargin = [float]($Size * 0.14)
    $ringSize = [float]($Size - 2 * $ringMargin)
    $ringPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(110, 209, 250, 229), [float]($Size * 0.025))
    $ringPath = New-RoundedRectPath -X $ringMargin -Y $ringMargin -W $ringSize -H $ringSize -R ([float]($Size * 0.12))
    $g.DrawPath($ringPen, $ringPath)
    $ringPath.Dispose()
    $ringPen.Dispose()
  } else {
    $g.Clear([System.Drawing.Color]::Transparent)
    $pad = [float]($Size * 0.04)
    $inner = [float]($Size - 2 * $pad)
    $bgPath = New-RoundedRectPath -X $pad -Y $pad -W $inner -H $inner -R ([float]($Size * 0.19))
    $g.FillPath($bgBrush, $bgPath)
    $ringMargin = [float]($Size * 0.105)
    $ringSize = [float]($Size - 2 * $ringMargin)
    $ringPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(100, 209, 250, 229), [float]($Size * 0.024))
    $ringPath = New-RoundedRectPath -X $ringMargin -Y $ringMargin -W $ringSize -H $ringSize -R ([float]($Size * 0.14))
    $g.DrawPath($ringPen, $ringPath)
    $bgPath.Dispose()
    $ringPath.Dispose()
    $ringPen.Dispose()
  }

  $scale = if ($Maskable) { 0.80 } else { 1.0 }
  $goldBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 158, 11))
  $barW = [float]($Size * 0.56 * $scale)
  $barH = [float]($Size * 0.032 * $scale)
  $barX = [float](($Size - $barW) / 2.0)
  $barY = [float]($Size * 0.25)
  $g.FillRectangle($goldBrush, $barX, $barY, $barW, $barH)

  $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
  $mintBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(167, 243, 208))

  $titleFont = New-Object System.Drawing.Font("Segoe UI", ([float]($Size * 0.23 * $scale)), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $subFont = New-Object System.Drawing.Font("Segoe UI", ([float]($Size * 0.105 * $scale)), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)

  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $sf.LineAlignment = [System.Drawing.StringAlignment]::Center

  $rectMain = New-Object System.Drawing.RectangleF(0, ([float]($Size * 0.26)), $Size, ([float]($Size * 0.36)))
  $rectSub = New-Object System.Drawing.RectangleF(0, ([float]($Size * 0.57)), $Size, ([float]($Size * 0.19)))

  $g.DrawString("KPSC", $titleFont, $whiteBrush, $rectMain, $sf)
  $g.DrawString("SELF-STUDY", $subFont, $mintBrush, $rectSub, $sf)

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
  Write-Output ("Generated {0} ({1} bytes)" -f $Path, (Get-Item $Path).Length)
}

Write-AppIcon -Path (Join-Path $OutDir "icon-192.png") -Size 192 -Maskable $false
Write-AppIcon -Path (Join-Path $OutDir "icon-512.png") -Size 512 -Maskable $false
Write-AppIcon -Path (Join-Path $OutDir "icon-512-maskable.png") -Size 512 -Maskable $true
