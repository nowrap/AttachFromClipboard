# Draws a screenshot-like image and puts it on the Windows clipboard, so the
# self test works on data that compresses like the real thing.
param(
    [string]$OutFile,
    [int]$Width = 1920,
    [int]$Height = 1080
)

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$bmp = New-Object System.Drawing.Bitmap($Width, $Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'
$g.TextRenderingHint = 'ClearTypeGridFit'

# Desktop background: diagonal gradient.
$rect = New-Object System.Drawing.Rectangle(0, 0, $Width, $Height)
$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $rect, [System.Drawing.Color]::FromArgb(28, 42, 74),
    [System.Drawing.Color]::FromArgb(120, 62, 110), 45.0)
$g.FillRectangle($brush, $rect)

# A window with a title bar, a sidebar and a text area.
$win = New-Object System.Drawing.Rectangle(160, 110, ($Width - 320), ($Height - 260))
$g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(250, 250, 252))), $win)
$title = New-Object System.Drawing.Rectangle($win.X, $win.Y, $win.Width, 44)
$g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(236, 238, 243))), $title)
$side = New-Object System.Drawing.Rectangle($win.X, ($win.Y + 44), 260, ($win.Height - 44))
$g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(244, 245, 249))), $side)

$titleFont = New-Object System.Drawing.Font("Segoe UI", 12, [System.Drawing.FontStyle]::Bold)
$bodyFont = New-Object System.Drawing.Font("Segoe UI", 10)
$dark = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(32, 34, 40))
$grey = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(110, 116, 128))
$g.DrawString("Attach from Clipboard - self test fixture", $titleFont, $dark, ($win.X + 18), ($win.Y + 11))

for ($i = 0; $i -lt 14; $i++) {
    $y = $win.Y + 70 + $i * 34
    $g.DrawString("Sidebar entry $($i + 1)", $bodyFont, $grey, ($win.X + 22), $y)
}
$lines = @(
    "Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed diam nonumy",
    "eirmod tempor invidunt ut labore et dolore magna aliquyam erat, sed diam",
    "voluptua. At vero eos et accusam et justo duo dolores et ea rebum.",
    "Stet clita kasd gubergren, no sea takimata sanctus est Lorem ipsum."
)
for ($i = 0; $i -lt 12; $i++) {
    $y = $win.Y + 80 + $i * 52
    $g.DrawString($lines[$i % $lines.Length], $bodyFont, $dark, ($win.X + 300), $y)
}

# Coloured chips and a photo-like gradient blob, so lossy encoders have work.
$colors = @([System.Drawing.Color]::Tomato, [System.Drawing.Color]::MediumSeaGreen,
            [System.Drawing.Color]::CornflowerBlue, [System.Drawing.Color]::Goldenrod)
for ($i = 0; $i -lt 4; $i++) {
    $chip = New-Object System.Drawing.Rectangle(($win.X + 300 + $i * 150), ($win.Bottom - 120), 130, 46)
    $g.FillRectangle((New-Object System.Drawing.SolidBrush($colors[$i])), $chip)
}
$blob = New-Object System.Drawing.Rectangle(($win.Right - 460), ($win.Y + 80), 400, 260)
$blobBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $blob, [System.Drawing.Color]::OrangeRed, [System.Drawing.Color]::DarkSlateBlue, 120.0)
$g.FillEllipse($blobBrush, $blob)

$g.Dispose()

if ($OutFile) {
    $bmp.Save($OutFile, [System.Drawing.Imaging.ImageFormat]::Png)
}
[System.Windows.Forms.Clipboard]::SetImage($bmp)
$bmp.Dispose()

"clipboard set: $Width x $Height"
if ($OutFile) { "png on disk: {0} bytes" -f (Get-Item $OutFile).Length }
