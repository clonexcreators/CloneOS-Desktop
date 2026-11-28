$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine
try {
  $words = [System.Speech.Recognition.Choices]::new([string[]]@('try the guide','connect wallet','straight on','give me a wave','take the shot','save portrait','retake','explore modules','wardrobe','portrait studio','same shot again','enter live stage','back','next clone','previous clone','choose clone','compare portraits','creator studio','companion','broadcast','open clean stage','connect to ollama','find local checkpoints','render from portrait','apply piece','modules'))
  $grammar = New-Object System.Speech.Recognition.Grammar ([System.Speech.Recognition.GrammarBuilder]::new($words))
  $engine.LoadGrammar($grammar)
  $engine.SetInputToDefaultAudioDevice()
  $result = $engine.Recognize([TimeSpan]::FromSeconds(7))
  if ($null -ne $result -and $result.Confidence -ge 0.65) { $result.Text }
} finally { $engine.Dispose() }
