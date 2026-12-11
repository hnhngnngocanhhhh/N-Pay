# Local Windows dialog for linking the Gmail sender.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$form = [System.Windows.Forms.Form]::new()
$form.Text = 'N-Pay | Kết nối Gmail'
$form.ClientSize = [System.Drawing.Size]::new(460, 210)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.Font = [System.Drawing.Font]::new('Segoe UI', 10)
function Add-Label($content, $top) {
    $label = [System.Windows.Forms.Label]::new()
    $label.Text = $content
    $label.SetBounds(16, $top, 430, 25)
    $form.Controls.Add($label)
}
Add-Label 'Địa chỉ Gmail gửi mã đăng ký' 15
$address = [System.Windows.Forms.TextBox]::new()
$address.SetBounds(16, 42, 425, 26)
$form.Controls.Add($address)
Add-Label 'Mật khẩu ứng dụng 16 ký tự do Google cấp cho N-Pay' 83
$password = [System.Windows.Forms.TextBox]::new()
$password.UseSystemPasswordChar = $true
$password.SetBounds(16, 110, 425, 26)
$form.Controls.Add($password)
$save = [System.Windows.Forms.Button]::new()
$save.Text = 'Xác thực và lưu trên máy'
$save.SetBounds(200, 160, 241, 34)
$save.DialogResult = 'OK'
$form.Controls.Add($save)
$form.AcceptButton = $save
$helper = Join-Path $PSScriptRoot 'save-gmail.mjs'
try {
    while ($form.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
        $fields = @{ user = $address.Text; password = $password.Text }
        $password.Clear()
        $result = $fields | ConvertTo-Json -Compress | node $helper 2>&1
        $fields.Clear()
        if ($LASTEXITCODE -eq 0) {
            Write-Output 'Gmail SMTP verified; configuration saved.'
            break
        }
        [void][System.Windows.Forms.MessageBox]::Show(
            ($result -join [Environment]::NewLine), 'N-Pay | Kiểm tra Gmail',
            [System.Windows.Forms.MessageBoxButtons]::OK,
            [System.Windows.Forms.MessageBoxIcon]::Warning)
    }
} finally {
    $form.Dispose()
}
