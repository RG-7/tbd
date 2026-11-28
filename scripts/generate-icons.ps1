$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$pine = [System.Drawing.Color]::FromArgb(35, 55, 45)
$paper = [System.Drawing.Color]::FromArgb(247, 245, 237)
$sage = [System.Drawing.Color]::FromArgb(91, 121, 99)
$line = [System.Drawing.Color]::FromArgb(183, 194, 183)
$softLine = [System.Drawing.Color]::FromArgb(214, 220, 210)
$gold = [System.Drawing.Color]::FromArgb(205, 164, 96)

function Add-RoundedRectangle($Graphics, [single]$X, [single]$Y, [single]$Width, [single]$Height, [single]$Radius) {
  $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $diameter = $Radius * 2
  $path.AddArc($X, $Y, $diameter, $diameter, 180, 90)
  $path.AddArc($X + $Width - $diameter, $Y, $diameter, $diameter, 270, 90)
  $path.AddArc($X + $Width - $diameter, $Y + $Height - $diameter, $diameter, $diameter, 0, 90)
  $path.AddArc($X, $Y + $Height - $diameter, $diameter, $diameter, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-ToBeDoneIcon([int]$Size, [string]$Path, [bool]$Transparent = $false, [bool]$Compact = $false) {
  $bitmap = [System.Drawing.Bitmap]::new($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  if ($Transparent) {
    $graphics.ScaleTransform(1.0, 0.88)
    $graphics.TranslateTransform(0, [single]($Size * 0.06))
  }
  if ($Transparent) { $graphics.Clear([System.Drawing.Color]::Transparent) }
  else { $graphics.Clear($pine) }

  $scale = [single]($Size / 1024.0)
  if ($Compact) {
    $markPen = [System.Drawing.Pen]::new($paper, [single](112 * $scale))
    $markPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $markPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $markPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $graphics.DrawLines($markPen, [System.Drawing.PointF[]]@(
      [System.Drawing.PointF]::new([single](245 * $scale), [single](525 * $scale)),
      [System.Drawing.PointF]::new([single](430 * $scale), [single](700 * $scale)),
      [System.Drawing.PointF]::new([single](780 * $scale), [single](325 * $scale))
    ))
    $graphics.Dispose()
    $bitmap.Save((Join-Path $root $Path), [System.Drawing.Imaging.ImageFormat]::Png)
    $bitmap.Dispose(); $markPen.Dispose()
    return
  }
  $pageX = 225 * $scale; $pageY = 142 * $scale; $pageW = 574 * $scale; $pageH = 740 * $scale; $radius = 94 * $scale
  $shadowColor = [System.Drawing.Color]::FromArgb(45, 10, 22, 16)
  $shadowBrush = [System.Drawing.SolidBrush]::new($shadowColor)
  $shadow = Add-RoundedRectangle $graphics ($pageX + 9 * $scale) ($pageY + 15 * $scale) $pageW $pageH $radius
  $graphics.FillPath($shadowBrush, $shadow)
  $paperBrush = [System.Drawing.SolidBrush]::new($paper)
  $page = Add-RoundedRectangle $graphics $pageX $pageY $pageW $pageH $radius
  $graphics.FillPath($paperBrush, $page)

  $headerPen = [System.Drawing.Pen]::new($gold, [single](24 * $scale))
  $headerPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $headerPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $graphics.DrawLine($headerPen, [single](338 * $scale), [single](320 * $scale), [single](440 * $scale), [single](320 * $scale))

  $rowYs = @(442, 566, 690)
  $lineEnds = @(695, 663, 715)
  for ($i = 0; $i -lt $rowYs.Count; $i++) {
    $cy = [single]($rowYs[$i] * $scale)
    $cx = [single](354 * $scale)
    $diameter = [single](42 * $scale)
    if ($i -eq 1) {
      $checkBrush = [System.Drawing.SolidBrush]::new($sage)
      $graphics.FillEllipse($checkBrush, $cx - $diameter / 2, $cy - $diameter / 2, $diameter, $diameter)
      $checkPen = [System.Drawing.Pen]::new($paper, [single](7 * $scale))
      $checkPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
      $checkPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
      $checkPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
      $graphics.DrawLines($checkPen, [System.Drawing.PointF[]]@(
        [System.Drawing.PointF]::new([single]($cx - 10 * $scale), [single]($cy + 1 * $scale)),
        [System.Drawing.PointF]::new([single]($cx - 2 * $scale), [single]($cy + 9 * $scale)),
        [System.Drawing.PointF]::new([single]($cx + 12 * $scale), [single]($cy - 8 * $scale))
      ))
      $checkBrush.Dispose(); $checkPen.Dispose()
    } else {
      $circlePen = [System.Drawing.Pen]::new($line, [single](5 * $scale))
      $graphics.DrawEllipse($circlePen, $cx - $diameter / 2, $cy - $diameter / 2, $diameter, $diameter)
      $circlePen.Dispose()
    }
    $startX = [single](414 * $scale)
    $endX = [single]($lineEnds[$i] * $scale)
    $lineY = [single]($cy)
    $rowPen = [System.Drawing.Pen]::new($(if ($i -eq 1) { $sage } else { $softLine }), [single](17 * $scale))
    $rowPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $rowPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $graphics.DrawLine($rowPen, $startX, $lineY, $endX, $lineY)
    $rowPen.Dispose()
  }

  $graphics.Dispose()
  $bitmap.Save((Join-Path $root $Path), [System.Drawing.Imaging.ImageFormat]::Png)
  $bitmap.Dispose()
  $shadow.Dispose(); $page.Dispose(); $shadowBrush.Dispose(); $paperBrush.Dispose(); $headerPen.Dispose()
}

New-ToBeDoneIcon 1024 'assets/icon.png'
New-ToBeDoneIcon 1024 'assets/adaptive-icon.png' $true
New-ToBeDoneIcon 256 'assets/favicon.png' $false $true
New-ToBeDoneIcon 180 'assets/apple-touch-icon.png'
New-ToBeDoneIcon 192 'pwa/icon-192.png'
New-ToBeDoneIcon 512 'pwa/icon-512.png'
Write-Output 'Generated native, web, and PWA icons.'
