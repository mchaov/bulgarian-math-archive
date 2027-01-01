param([string] $ImagePath, [string] $Language)

# Use the installed Windows language pack. No file or text leaves this machine.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Length -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
}
function Resolve-WindowsOperation($Operation, [type] $ResultType) {
  $asTask.MakeGenericMethod($ResultType).Invoke($null, @($Operation)).GetAwaiter().GetResult()
}

$local = [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]::new($Language)
$engine = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime]::TryCreateFromLanguage($local)
if (!$engine) { throw "Install the local OCR language pack for $Language" }
$fileType = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
$file = Resolve-WindowsOperation ($fileType::GetFileFromPathAsync($ImagePath)) $fileType
$stream = Resolve-WindowsOperation ($file.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType=WindowsRuntime])
try {
  $decoderType = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
  $decoder = Resolve-WindowsOperation ($decoderType::CreateAsync($stream)) $decoderType
  $bitmap = Resolve-WindowsOperation ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime])
  $result = Resolve-WindowsOperation ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult, Windows.Media.Ocr, ContentType=WindowsRuntime])
  foreach ($line in $result.Lines) { [Console]::WriteLine($line.Text) }
} finally {
  if ($bitmap) { $bitmap.Dispose() }
  $stream.Dispose()
}
