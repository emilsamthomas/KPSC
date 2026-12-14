param(
  [string]$OutPath = "apps/web/public/og-card.png"
)

Add-Type -AssemblyName System.Drawing

$width = 1200
$height = 630
$bmp = New-Object System.Drawing.Bitmap($width, $height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

# Background emerald-to-teal gradient
$bgRect = New-Object System.Drawing.Rectangle(0, 0, $width, $height)
$bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  $bgRect,
  [System.Drawing.Color]::FromArgb(6, 78, 59),
  [System.Drawing.Color]::FromArgb(15, 118, 110),
  35.0
)
$g.FillRectangle($bgBrush, $bgRect)

# Decorative circular motif
$glowBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(24, 255, 255, 255))
$g.FillEllipse($glowBrush, 860, -90, 430, 430)
$g.FillEllipse($glowBrush, 950, 320, 320, 320)

# Gold top bar
$goldBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 158, 11))
$g.FillRectangle($goldBrush, 68, 58, 1064, 8)

# Fonts (Nirmala UI supports English & Malayalam cleanly on Windows)
$tagFont = New-Object System.Drawing.Font("Segoe UI", 20, [System.Drawing.FontStyle]::Bold)
$titleFont = New-Object System.Drawing.Font("Segoe UI", 54, [System.Drawing.FontStyle]::Bold)
$mlFont = New-Object System.Drawing.Font("Nirmala UI", 26, [System.Drawing.FontStyle]::Bold)
$subFont = New-Object System.Drawing.Font("Segoe UI", 22, [System.Drawing.FontStyle]::Regular)
$pillFont = New-Object System.Drawing.Font("Segoe UI", 20, [System.Drawing.FontStyle]::Bold)
$footFont = New-Object System.Drawing.Font("Segoe UI", 22, [System.Drawing.FontStyle]::Bold)

$goldText = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(253, 230, 138))
$whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
$mintBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(209, 250, 229))
$pillBg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(242, 255, 255, 255))
$darkEmerald = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(6, 78, 59))

$g.DrawString("OPEN · BILINGUAL · SOURCE-VERIFIED KERALA PSC PLATFORM", $tagFont, $goldText, 68, 90)
$g.DrawString("KPSC Self-Study", $titleFont, $whiteBrush, 64, 138)
$g.DrawString([string]::Concat([char]0x0D15, [char]0x0D47, [char]0x0D30, [char]0x0D33, " ", [char]0x0D2A, [char]0x0D3F, ".", [char]0x0D0E, [char]0x0D38, [char]0x0D4D, ".", [char]0x0D38, [char]0x0D3F, " ", [char]0x0D38, [char]0x0D57, [char]0x0D1C, [char]0x0D28, [char]0x0D4D, [char]0x0D2F, " ", [char]0x0D2A, [char]0x0D20, [char]0x0D28, " ", [char]0x0D2A, [char]0x0D4D, [char]0x0D32, [char]0x0D3E, [char]0x0D31, [char]0x0D4D, [char]0x0D31, [char]0x0D4D, [char]0x0D2B, [char]0x0D4B, [char]0x0D02), $mlFont, $mintBrush, 68, 224)
$g.DrawString("Official Past Papers, Provisional-vs-Final Key Diffs, SCERT/NCERT Proofs & +1 / -1/3 Mocks", $subFont, $whiteBrush, 68, 286)

# 4 Stat Pills
$pills = @(
  @{ X = 68;  W = 276; Label = "150+ Past Question Papers" },
  @{ X = 362; W = 286; Label = "72 SCERT & NCERT Books" },
  @{ X = 666; W = 240; Label = "18 KPSC Exam Hubs" },
  @{ X = 924; W = 208; Label = "Free · No Login" }
)
foreach ($pl in $pills) {
  $rx = [int]$pl.X
  $rw = [int]$pl.W
  $g.FillRectangle($pillBg, $rx, 366, $rw, 58)
  $g.DrawString([string]$pl.Label, $pillFont, $darkEmerald, ($rx + 16), 380)
}

$g.FillRectangle($goldBrush, 68, 480, 1064, 3)
$g.DrawString("kpsc-self-study.web.app  ·  Created by Emil Sam Thomas", $footFont, $goldText, 68, 514)
$g.DrawString("Malayalam + English · Offline PWA · Zero Coaching Paywall", $subFont, $mintBrush, 68, 552)

$dir = [System.IO.Path]::GetDirectoryName($OutPath)
if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
$bmp.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)

$g.Dispose()
$bmp.Dispose()
Write-Output ("Generated {0} ({1} bytes)" -f $OutPath, (Get-Item $OutPath).Length)
